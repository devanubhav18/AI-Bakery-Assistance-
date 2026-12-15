import crypto from "node:crypto";

const SENSITIVE_KEY_RE =
  /pass(word)?|secret|token|api[-_]?key|auth(orization)?|cookie|sig(nature)?|cvv|card|enc$|database_url|redis_url/i;

export function createRequestId(request?: Request): string {
  const incoming = request?.headers.get("x-request-id")?.trim();
  if (incoming && /^[a-zA-Z0-9_-]{6,64}$/.test(incoming)) {
    return incoming;
  }
  return `req_${crypto.randomBytes(8).toString("hex")}`;
}

export function createErrorId(): string {
  return `err_${crypto.randomBytes(6).toString("hex")}`;
}

export function redactSensitiveObject(val: unknown, depth = 0): unknown {
  if (depth > 4) return "[TRUNCATED]";
  if (val === null || val === undefined) return val;
  if (typeof val === "string") {
    return val
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
      .replace(/(postgres(ql)?|rediss?):\/\/[^\s"']+/gi, "$1://[REDACTED_URL]")
      .replace(
        /(sk-|sk_live_|sk_test_|rzp_live_|rzp_test_|AIza|gsk_|abp_bridge_)[A-Za-z0-9_-]{6,}/g,
        "[REDACTED_KEY]"
      )
      .slice(0, 600);
  }
  if (Array.isArray(val)) {
    return val.slice(0, 20).map((v) => redactSensitiveObject(v, depth + 1));
  }
  if (typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_RE.test(k)
        ? "[REDACTED]"
        : redactSensitiveObject(v, depth + 1);
    }
    return out;
  }
  return val;
}
