import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { describe, it } from "node:test";
import {
  getDatabaseEngineFromUrl,
  isTestSubscriptionAllowedForEnv,
  validateRuntimeEnvironment,
} from "../src/lib/envValidation.ts";
import { redactSensitiveObject } from "../src/lib/redaction.ts";
import {
  checkRateLimitDistributed,
  checkRedisHealth,
} from "../src/lib/rateLimit.ts";
import { getStorageStatus } from "../src/lib/storage.ts";

describe("Phase 12 Environment Validation (Dev / Staging / Production)", () => {
  it("accepts local SQLite & localhost in development mode", () => {
    const res = validateRuntimeEnvironment({
      APP_ENV: "development",
      APP_URL: "http://localhost:3000",
      DATABASE_URL: "file:./dev.db",
    });
    assert.equal(res.environment, "development");
    assert.equal(res.valid, true);
    assert.equal(res.checks.databaseEngine, "sqlite");
    assert.equal(res.checks.redisBackend, "memory");
    assert.equal(res.checks.redisRequired, false);
  });

  it("enforces strict staging isolation and blocks live payment keys or SQLite", () => {
    const badStaging = validateRuntimeEnvironment({
      APP_ENV: "staging",
      APP_URL: "http://localhost:3000",
      DATABASE_URL: "file:./dev.db",
      AUTH_SECRET: "short",
      ALLOW_TEST_SUBSCRIPTION: "true",
      RAZORPAY_KEY_ID: "rzp_live_123456",
      RAZORPAY_KEY_SECRET: "secret",
    });
    assert.equal(badStaging.valid, false);
    assert.ok(badStaging.errors.some((e) => e.includes("postgresql://")));
    assert.ok(badStaging.errors.some((e) => e.includes("AUTH_SECRET")));
    assert.ok(badStaging.errors.some((e) => e.includes("ALLOW_TEST_SUBSCRIPTION")));
    assert.ok(badStaging.errors.some((e) => e.includes("rzp_live_*")));

    const goodStaging = validateRuntimeEnvironment({
      APP_ENV: "staging",
      APP_URL: "https://staging.bakerypro.in",
      DATABASE_URL: "postgresql://u:p@db.staging.internal:5432/bakery?sslmode=require",
      AUTH_SECRET: "9f38b1a74c52e0d91b74a238e90f561c72a4d89b0e12",
      ALLOW_TEST_SUBSCRIPTION: "false",
      RAZORPAY_KEY_ID: "rzp_test_stage123",
      RAZORPAY_KEY_SECRET: "rzp_test_secret_abc",
      RAZORPAY_WEBHOOK_SECRET: "whsec_stage_123456",
      REDIS_URL: "rediss://default:pass@redis.staging.internal:6379",
    });
    assert.equal(goodStaging.valid, true, JSON.stringify(goodStaging.errors));
    assert.equal(goodStaging.checks.databaseEngine, "postgresql");
    assert.equal(goodStaging.checks.redisBackend, "redis-tcp");
  });

  it("enforces strict production requirements (Postgres, Redis, HTTPS, strong secrets, S3)", () => {
    const badProd = validateRuntimeEnvironment({
      APP_ENV: "production",
      APP_URL: "http://example.com",
      DATABASE_URL: "file:./dev.db",
      AUTH_SECRET: "replace-with-32-byte-random-hex-string",
      STORAGE_PROVIDER: "s3",
    });
    assert.equal(badProd.valid, false);
    assert.equal(badProd.checks.redisRequired, true);
    assert.ok(badProd.errors.some((e) => e.includes("Distributed Redis")));
    assert.ok(badProd.errors.some((e) => e.includes("AUTH_SECRET")));
    assert.ok(badProd.errors.some((e) => e.includes("https://")));
    assert.ok(badProd.errors.some((e) => e.includes("STORAGE_PROVIDER=s3")));

    const goodProd = validateRuntimeEnvironment({
      APP_ENV: "production",
      APP_URL: "https://app.bakerypro.in",
      DATABASE_URL: "postgresql://prod:pw@pg.prod.internal:5432/bakery?sslmode=require",
      AUTH_SECRET: "c841f92a7b0e44d1583c92a76f01b4e5a98301c2d4f6",
      ALLOW_TEST_SUBSCRIPTION: "false",
      UPSTASH_REDIS_REST_URL: "https://redis.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "upstash_prod_token",
      STORAGE_PROVIDER: "s3",
      S3_BUCKET: "bakery-assets",
      S3_REGION: "ap-south-1",
      S3_ACCESS_KEY_ID: "AKIA123456",
      S3_SECRET_ACCESS_KEY: "secret_access_key_123",
      BACKUP_ENCRYPTION_KEY: "b412e99a01f23c88d77a5419e82b1c034f5a",
      RAZORPAY_KEY_ID: "rzp_live_abc123",
      RAZORPAY_KEY_SECRET: "rzp_live_secret_xyz",
      RAZORPAY_WEBHOOK_SECRET: "whsec_prod_xyz",
    });
    assert.equal(goodProd.valid, true, JSON.stringify(goodProd.errors));
    assert.equal(goodProd.errors.length, 0);
  });
});

describe("Phase 12 Redis Production Strictness & Health Probe", () => {
  it("fails closed in strict production mode when Redis is unconfigured or unreachable", async () => {
    const saved = {
      APP_ENV: process.env.APP_ENV,
      REQUIRE_DISTRIBUTED_REDIS: process.env.REQUIRE_DISTRIBUTED_REDIS,
      ALLOW_MEMORY_RATE_LIMIT_FALLBACK: process.env.ALLOW_MEMORY_RATE_LIMIT_FALLBACK,
      UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
      UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
      REDIS_URL: process.env.REDIS_URL,
    };

    try {
      process.env.APP_ENV = "production";
      delete process.env.ALLOW_MEMORY_RATE_LIMIT_FALLBACK;
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      delete process.env.REDIS_URL;

      const unconf = await checkRateLimitDistributed({
        key: "strict_prod_missing",
        maxRequests: 10,
        windowMs: 60_000,
      });
      assert.equal(unconf.allowed, false);
      assert.equal(unconf.backend, "redis-unavailable");
      assert.equal(unconf.degraded, true);

      const hUnconf = await checkRedisHealth();
      assert.equal(hUnconf.required, true);
      assert.equal(hUnconf.status, "UNCONFIGURED");

      // Unreachable Redis endpoint must also fail closed in strict production
      process.env.REDIS_URL = "redis://user:supersecretpw@127.0.0.1:1/0";
      const unreach = await checkRateLimitDistributed({
        key: "strict_prod_down",
        maxRequests: 10,
        windowMs: 60_000,
      });
      assert.equal(unreach.allowed, false);
      assert.equal(unreach.backend, "redis-unavailable");

      const hErr = await checkRedisHealth();
      assert.equal(hErr.status, "ERROR");
      assert.ok(!JSON.stringify(hErr).includes("supersecretpw"));
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("verifies healthy Upstash REST and TCP Redis PING probes without exposing secrets", async () => {
    const saved = {
      APP_ENV: process.env.APP_ENV,
      UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
      UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
      REDIS_URL: process.env.REDIS_URL,
    };

    const upstashSrv = http.createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ result: "PONG" }));
    });
    const tcpSrv = net.createServer((sock) => {
      sock.on("data", () => {
        sock.write("+OK\r\n+PONG\r\n");
      });
    });

    try {
      await new Promise((r) => upstashSrv.listen(0, "127.0.0.1", r));
      const uAddr = upstashSrv.address();
      process.env.APP_ENV = "production";
      process.env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${uAddr.port}`;
      process.env.UPSTASH_REDIS_REST_TOKEN = "secret_upstash_token_xyz";
      delete process.env.REDIS_URL;

      const uHealth = await checkRedisHealth();
      assert.equal(uHealth.status, "CONNECTED");
      assert.equal(uHealth.provider, "upstash-rest");
      assert.ok(!JSON.stringify(uHealth).includes("secret_upstash_token_xyz"));

      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      await new Promise((r) => tcpSrv.listen(0, "127.0.0.1", r));
      const tAddr = tcpSrv.address();
      process.env.REDIS_URL = `redis://:secret_tcp_pw@127.0.0.1:${tAddr.port}/0`;

      const tHealth = await checkRedisHealth();
      assert.equal(tHealth.status, "CONNECTED");
      assert.equal(tHealth.provider, "redis-tcp");
      assert.ok(!JSON.stringify(tHealth).includes("secret_tcp_pw"));
    } finally {
      upstashSrv.close();
      tcpSrv.close();
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

describe("Phase 12 Log Redaction, Membership Lock & Storage Helpers", () => {
  it("redacts connection strings, bearer headers, API keys, and sensitive keys", () => {
    const out = redactSensitiveObject({
      database_url: "postgresql://admin:TopSecret123@db.host:5432/prod",
      detail: "Failed connecting rediss://:secret@redis:6379 Bearer eyJabc123 rzp_live_987654",
      nested: { razorpaySecret: "abc", okField: "Bakery Pro" },
    });
    const flat = JSON.stringify(out);
    assert.ok(!flat.includes("TopSecret123"));
    assert.ok(!flat.includes("eyJabc123"));
    assert.ok(!flat.includes("rzp_live_987654"));
    assert.ok(flat.includes("Bakery Pro"));
  });

  it("blocks test subscription mode in both staging and production", () => {
    assert.equal(
      isTestSubscriptionAllowedForEnv({
        APP_ENV: "staging",
        ALLOW_TEST_SUBSCRIPTION: "true",
      }),
      false
    );
    assert.equal(
      isTestSubscriptionAllowedForEnv({
        APP_ENV: "production",
        ALLOW_TEST_SUBSCRIPTION: "true",
      }),
      false
    );
    assert.equal(
      isTestSubscriptionAllowedForEnv({
        APP_ENV: "development",
        ALLOW_TEST_SUBSCRIPTION: "true",
      }),
      true
    );
  });

  it("detects storage provider & database engine accurately", () => {
    assert.equal(getStorageStatus({ STORAGE_PROVIDER: "local" }).provider, "local");
    assert.equal(getStorageStatus({ STORAGE_PROVIDER: "s3" }).configured, false);
    assert.equal(
      getStorageStatus({
        STORAGE_PROVIDER: "s3",
        S3_BUCKET: "b",
        S3_REGION: "r",
        S3_ACCESS_KEY_ID: "a",
        S3_SECRET_ACCESS_KEY: "s",
      }).configured,
      true
    );
    assert.equal(
      getDatabaseEngineFromUrl({ DATABASE_URL: "postgresql://u:p@h:5432/db" }),
      "postgresql"
    );
    assert.equal(
      getDatabaseEngineFromUrl({ DATABASE_URL: "file:./dev.db" }),
      "sqlite"
    );
  });
});
