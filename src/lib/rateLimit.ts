import crypto from "node:crypto";
import net from "node:net";
import tls from "node:tls";

/**
 * Sliding-window rate limiter supporting:
 * 1. Upstash Redis REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`)
 * 2. Standard Redis TCP/TLS (`REDIS_URL=redis://...` or `rediss://...`)
 * 3. Safe automatic fallback to process-local in-memory sliding window when Redis
 *    is unconfigured (local dev) or temporarily unreachable (never disables limits).
 */

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();
let lastRedisWarnAt = 0;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  retryAfterSec: number;
  degraded?: boolean;
  backend?:
    | "upstash-rest"
    | "redis-tcp"
    | "memory"
    | "memory-fallback"
    | "redis-unavailable";
}

export interface RedisHealthStatus {
  configured: boolean;
  required: boolean;
  provider: "upstash-rest" | "redis-tcp" | "memory";
  status: "CONNECTED" | "UNCONFIGURED" | "ERROR";
  latencyMs: number | null;
  detail?: string;
}

function getRateLimitAppEnv(): "development" | "test" | "staging" | "production" {
  const raw = process.env.APP_ENV?.trim().toLowerCase();
  if (raw === "production" || raw === "prod") return "production";
  if (raw === "staging" || raw === "stage") return "staging";
  if (raw === "test" || process.env.NODE_ENV === "test") return "test";
  return "development";
}

export function isStrictDistributedRedisRequired(): boolean {
  if (process.env.REQUIRE_DISTRIBUTED_REDIS?.trim() === "true") return true;
  return (
    getRateLimitAppEnv() === "production" &&
    process.env.ALLOW_MEMORY_RATE_LIMIT_FALLBACK?.trim() !== "true"
  );
}

// Atomic Lua sliding-window sorted set script shared by Upstash REST & TCP Redis
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local maxReq = tonumber(ARGV[3])
local member = ARGV[4]
local windowStart = now - window

redis.call('ZREMRANGEBYSCORE', key, '-inf', windowStart)
local count = redis.call('ZCARD', key)

if count >= maxReq then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestScore = tonumber(oldest[2]) or now
  local retryMs = math.max(1000, oldestScore + window - now)
  return { 0, 0, math.ceil(retryMs / 1000) }
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window + 1000)
return { 1, math.max(0, maxReq - (count + 1)), 0 }
`;

export function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    return fwd.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

function buildResult(
  allowed: boolean,
  remaining: number,
  retryAfterSeconds: number,
  backend: RateLimitResult["backend"]
): RateLimitResult {
  return {
    allowed,
    remaining,
    retryAfterSeconds,
    retryAfterSec: retryAfterSeconds,
    backend,
  };
}

export function checkRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): RateLimitResult {
  const now = Date.now();
  const windowStart = now - params.windowMs;
  const existing = buckets.get(params.key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((ts) => ts > windowStart);

  if (recent.length >= params.maxRequests) {
    buckets.set(params.key, { timestamps: recent });
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + params.windowMs - now) / 1000)
    );
    return buildResult(false, 0, retryAfterSeconds, "memory");
  }

  recent.push(now);
  buckets.set(params.key, { timestamps: recent });

  if (buckets.size > 5000) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.every((ts) => ts <= windowStart)) {
        buckets.delete(k);
      }
    }
  }

  return buildResult(
    true,
    Math.max(0, params.maxRequests - recent.length),
    0,
    "memory"
  );
}

function encodeRespArray(args: string[]): Buffer {
  const parts: string[] = [`*${args.length}\r\n`];
  for (const arg of args) {
    const byteLen = Buffer.byteLength(arg, "utf8");
    parts.push(`$${byteLen}\r\n${arg}\r\n`);
  }
  return Buffer.from(parts.join(""), "utf8");
}

function parseRespValues(buf: string): unknown[] {
  const results: unknown[] = [];
  let pos = 0;

  function readLine(): string {
    const idx = buf.indexOf("\r\n", pos);
    if (idx === -1) throw new Error("Incomplete RESP frame");
    const line = buf.slice(pos, idx);
    pos = idx + 2;
    return line;
  }

  function parseOne(): unknown {
    const prefix = buf[pos++];
    if (prefix === "+" || prefix === "-") {
      const line = readLine();
      if (prefix === "-") throw new Error(`Redis error: ${line}`);
      return line;
    }
    if (prefix === ":") {
      return Number.parseInt(readLine(), 10);
    }
    if (prefix === "$") {
      const len = Number.parseInt(readLine(), 10);
      if (len === -1) return null;
      const val = buf.slice(pos, pos + len);
      pos += len + 2;
      return val;
    }
    if (prefix === "*") {
      const count = Number.parseInt(readLine(), 10);
      if (count === -1) return null;
      const arr: unknown[] = [];
      for (let i = 0; i < count; i++) arr.push(parseOne());
      return arr;
    }
    throw new Error(`Unexpected RESP prefix: ${prefix}`);
  }

  while (pos < buf.length) {
    results.push(parseOne());
  }
  return results;
}

function buildTcpRedisCommandBuffers(
  redisUrl: string,
  cmdArgs: string[]
): {
  host: string;
  port: number;
  useTls: boolean;
  expectedResponses: number;
  payload: Buffer;
} {
  const u = new URL(redisUrl);
  const useTls = u.protocol === "rediss:";
  const host = u.hostname;
  const port = Number(u.port || (useTls ? 6380 : 6379));
  const password = decodeURIComponent(u.password || "");
  const username = decodeURIComponent(u.username || "");
  const dbPath = u.pathname.replace(/^\//, "");
  const dbIndex = dbPath ? Number.parseInt(dbPath, 10) : 0;

  const commands: Buffer[] = [];
  if (password) {
    commands.push(
      username
        ? encodeRespArray(["AUTH", username, password])
        : encodeRespArray(["AUTH", password])
    );
  }
  if (Number.isFinite(dbIndex) && dbIndex > 0) {
    commands.push(encodeRespArray(["SELECT", String(dbIndex)]));
  }
  commands.push(encodeRespArray(cmdArgs));

  return {
    host,
    port,
    useTls,
    expectedResponses: commands.length,
    payload: Buffer.concat(commands),
  };
}

async function runRedisTcpCommand(
  redisUrl: string,
  cmdArgs: string[],
  timeoutMs = 1500
): Promise<unknown> {
  const { host, port, useTls, expectedResponses, payload } =
    buildTcpRedisCommandBuffers(redisUrl, cmdArgs);

  return new Promise((resolve, reject) => {
    const socket = useTls
      ? tls.connect({ host, port, servername: host })
      : net.createConnection({ host, port });

    let raw = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error("Redis connection timed out"));
      }
    }, timeoutMs);

    const finish = (err?: Error, val?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) reject(err);
      else resolve(val);
    };

    socket.on("connect", () => {
      if (!useTls) socket.write(payload);
    });
    socket.on("secureConnect", () => {
      if (useTls) socket.write(payload);
    });
    socket.on("data", (chunk) => {
      raw += chunk.toString("utf8");
      try {
        const vals = parseRespValues(raw);
        if (vals.length >= expectedResponses) {
          finish(undefined, vals[vals.length - 1]);
        }
      } catch (e) {
        if (e instanceof Error && e.message === "Incomplete RESP frame") {
          return;
        }
        finish(e instanceof Error ? e : new Error("Redis protocol parse error"));
      }
    });
    socket.on("error", (err) => finish(err));
  });
}

async function runRedisTcpEval(
  redisUrl: string,
  redisKey: string,
  now: number,
  windowMs: number,
  maxRequests: number,
  member: string
): Promise<[number, number, number]> {
  const last = await runRedisTcpCommand(redisUrl, [
    "EVAL",
    SLIDING_WINDOW_LUA,
    "1",
    redisKey,
    String(now),
    String(windowMs),
    String(maxRequests),
    member,
  ]);
  if (!Array.isArray(last) || last.length < 3) {
    throw new Error("Unexpected Redis EVAL response shape");
  }
  return [Number(last[0]), Number(last[1]), Number(last[2])];
}

async function runUpstashRestEval(
  restUrl: string,
  restToken: string,
  redisKey: string,
  now: number,
  windowMs: number,
  maxRequests: number,
  member: string
): Promise<[number, number, number]> {
  const endpoint = `${restUrl.replace(/\/+$/, "")}`;
  const res = await fetch(endpoint, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(1500),
    headers: {
      Authorization: `Bearer ${restToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      "EVAL",
      SLIDING_WINDOW_LUA,
      "1",
      redisKey,
      String(now),
      String(windowMs),
      String(maxRequests),
      member,
    ]),
  });

  if (!res.ok) {
    throw new Error(`Upstash Redis HTTP ${res.status}`);
  }
  const data = (await res.json()) as { result?: unknown; error?: string };
  if (data.error || !Array.isArray(data.result) || data.result.length < 3) {
    throw new Error(data.error || "Unexpected Upstash Redis result");
  }
  return [
    Number(data.result[0]),
    Number(data.result[1]),
    Number(data.result[2]),
  ];
}

function sanitizeRedisErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : "Redis connection failed";
  return msg
    .replace(/rediss?:\/\/[^\s"']+/gi, "[REDACTED_REDIS_URL]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .slice(0, 160);
}

function warnRedisOncePerMinute(msg: string, strictMode = false) {
  const now = Date.now();
  if (now - lastRedisWarnAt > 60_000) {
    lastRedisWarnAt = now;
    if (strictMode) {
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: "ERROR",
          category: "REDIS_RATE_LIMIT",
          summary: `Strict Redis rate limiting unavailable (${msg}); failing closed.`,
        })
      );
    } else {
      console.warn(`[RateLimit] ${msg}; using local sliding-window fallback.`);
    }
  }
}

/**
 * Probes configured Redis backend with PING (no secrets exposed in return value).
 */
export async function checkRedisHealth(): Promise<RedisHealthStatus> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const redisUrl = process.env.REDIS_URL?.trim();
  const required = isStrictDistributedRedisRequired();

  if (!upstashUrl || !upstashToken) {
    if (!redisUrl) {
      return {
        configured: false,
        required,
        provider: "memory",
        status: "UNCONFIGURED",
        latencyMs: null,
        detail: required
          ? "Distributed Redis required in production but unconfigured."
          : "Using local sliding-window memory backend.",
      };
    }
  }

  const provider: RedisHealthStatus["provider"] =
    upstashUrl && upstashToken ? "upstash-rest" : "redis-tcp";
  const t0 = Date.now();

  try {
    if (provider === "upstash-rest") {
      const res = await fetch(`${upstashUrl!.replace(/\/+$/, "")}`, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(1500),
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["PING"]),
      });
      if (!res.ok) throw new Error(`Upstash REST HTTP ${res.status}`);
      const payload = (await res.json()) as { result?: unknown; error?: string };
      if (payload.error || payload.result !== "PONG") {
        throw new Error(payload.error || "Unexpected PING response");
      }
    } else {
      const pong = await runRedisTcpCommand(redisUrl!, ["PING"], 1500);
      if (pong !== "PONG") {
        throw new Error("Unexpected TCP PING response");
      }
    }

    return {
      configured: true,
      required,
      provider,
      status: "CONNECTED",
      latencyMs: Date.now() - t0,
    };
  } catch (err) {
    return {
      configured: true,
      required,
      provider,
      status: "ERROR",
      latencyMs: Date.now() - t0,
      detail: sanitizeRedisErrorMessage(err),
    };
  }
}

/**
 * Production-ready distributed sliding-window rate limiter.
 * - Uses Upstash REST or Redis TCP/TLS atomically via Lua script.
 * - In production (or when REQUIRE_DISTRIBUTED_REDIS=true), fails closed rather than
 *   silently falling back to per-instance in-memory counters unless explicitly permitted.
 */
export async function checkRateLimitDistributed(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): Promise<RateLimitResult> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const redisUrl = process.env.REDIS_URL?.trim();
  const strictRequired = isStrictDistributedRedisRequired();

  if ((!upstashUrl || !upstashToken) && !redisUrl) {
    if (strictRequired) {
      warnRedisOncePerMinute("Redis credentials missing", true);
      return {
        ...buildResult(false, 0, 30, "redis-unavailable"),
        degraded: true,
      };
    }
    return checkRateLimit(params);
  }

  const now = Date.now();
  const redisKey = `abp:rl:${params.key}`;
  const member = `${now}:${crypto.randomBytes(4).toString("hex")}`;

  try {
    const [allowedFlag, remaining, retrySec] =
      upstashUrl && upstashToken
        ? await runUpstashRestEval(
            upstashUrl,
            upstashToken,
            redisKey,
            now,
            params.windowMs,
            params.maxRequests,
            member
          )
        : await runRedisTcpEval(
            redisUrl!,
            redisKey,
            now,
            params.windowMs,
            params.maxRequests,
            member
          );

    const backend = upstashUrl && upstashToken ? "upstash-rest" : "redis-tcp";
    return buildResult(
      allowedFlag === 1,
      Math.max(0, remaining),
      allowedFlag === 1 ? 0 : Math.max(1, retrySec),
      backend
    );
  } catch (err) {
    const safeMsg = sanitizeRedisErrorMessage(err);
    warnRedisOncePerMinute(safeMsg, strictRequired);
    if (strictRequired) {
      return {
        ...buildResult(false, 0, 30, "redis-unavailable"),
        degraded: true,
      };
    }
    const fallback = checkRateLimit(params);
    return buildResult(
      fallback.allowed,
      fallback.remaining,
      fallback.retryAfterSeconds,
      "memory-fallback"
    );
  }
}
