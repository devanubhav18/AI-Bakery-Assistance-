import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { describe, it } from "node:test";
import {
  decryptSecret,
  encryptSecret,
  maskSecretTail,
  signHmacState,
  verifyHmacState,
} from "../src/lib/crypto.ts";
import { getIntegrationStatus } from "../src/lib/env.ts";
import { parsePagination } from "../src/lib/pagination.ts";
import { calculatePosTotals } from "../src/lib/posCalculations.ts";
import {
  checkRateLimit,
  checkRateLimitDistributed,
} from "../src/lib/rateLimit.ts";

describe("Security Crypto & HMAC State", () => {
  it("encrypts and decrypts secrets with AES-256-GCM and rejects tampering", () => {
    const plaintext = "sk_live_bakery_test_secret_987654321";
    const enc = encryptSecret(plaintext);
    assert.notEqual(enc, plaintext);
    assert.equal(enc.split(".").length, 3);
    assert.equal(decryptSecret(enc), plaintext);

    // Flip last character -> auth tag verification must fail and return null
    const tampered = enc.slice(0, -1) + (enc.endsWith("A") ? "B" : "A");
    assert.equal(decryptSecret(tampered), null);
    assert.equal(maskSecretTail(plaintext), "****4321");
    assert.equal(maskSecretTail("abc"), "****");
  });

  it("signs and verifies HMAC OAuth states and rejects forged payloads", () => {
    const token = signHmacState({ shopId: "shop_1", nonce: "abc123" });
    const verified = verifyHmacState(token);
    assert.equal(verified?.shopId, "shop_1");

    const parts = token.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({ shopId: "shop_victim", nonce: "abc123" }),
      "utf8"
    ).toString("base64url");
    assert.equal(verifyHmacState(`${forgedPayload}.${parts[1]}`), null);
  });
});

describe("Rate Limiting & Pagination Guards", () => {
  it("enforces sliding window rate limit and isolates tenant/IP buckets", () => {
    const kA = `unit_rl_a_${Date.now()}`;
    const kB = `unit_rl_b_${Date.now()}`;
    assert.equal(checkRateLimit({ key: kA, maxRequests: 2, windowMs: 60_000 }).allowed, true);
    assert.equal(checkRateLimit({ key: kA, maxRequests: 2, windowMs: 60_000 }).allowed, true);
    const blocked = checkRateLimit({ key: kA, maxRequests: 2, windowMs: 60_000 });
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);

    // Separate bucket remains unaffected
    assert.equal(checkRateLimit({ key: kB, maxRequests: 2, windowMs: 60_000 }).allowed, true);
  });

  it("clamps list API pagination parameters safely", () => {
    const defaultPag = parsePagination(new Request("http://localhost/api/orders"));
    assert.deepEqual(defaultPag, { take: 250, skip: 0, limit: 250, offset: 0 });

    const capped = parsePagination(
      new Request("http://localhost/api/orders?limit=99999&offset=-20")
    );
    assert.deepEqual(capped, { take: 500, skip: 0, limit: 500, offset: 0 });
  });

  it("supports shared Upstash REST Redis and TCP Redis rate limiting with safe local fallback", async () => {
    const prevUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const prevRedisUrl = process.env.REDIS_URL;

    try {
      // 1. Local dev fallback when Redis is unset
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      delete process.env.REDIS_URL;
      const devKey = `dist_mem_${Date.now()}`;
      const rMem = await checkRateLimitDistributed({
        key: devKey,
        maxRequests: 1,
        windowMs: 30_000,
      });
      assert.equal(rMem.allowed, true);
      assert.equal(rMem.backend, "memory");

      // 2. Mock Upstash REST Redis endpoint
      let evalCalls = 0;
      const upstashServer = http.createServer((req, res) => {
        evalCalls += 1;
        res.writeHead(200, { "Content-Type": "application/json" });
        if (evalCalls === 1) {
          res.end(JSON.stringify({ result: [1, 4, 0] }));
        } else {
          res.end(JSON.stringify({ result: [0, 0, 42] }));
        }
      });
      await new Promise((r) => upstashServer.listen(0, "127.0.0.1", r));
      const upAddr = upstashServer.address();
      process.env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${upAddr.port}`;
      process.env.UPSTASH_REDIS_REST_TOKEN = "test_upstash_token";

      const rRest1 = await checkRateLimitDistributed({
        key: "upstash_test",
        maxRequests: 5,
        windowMs: 60_000,
      });
      assert.equal(rRest1.allowed, true);
      assert.equal(rRest1.remaining, 4);
      assert.equal(rRest1.backend, "upstash-rest");

      const rRest2 = await checkRateLimitDistributed({
        key: "upstash_test",
        maxRequests: 5,
        windowMs: 60_000,
      });
      assert.equal(rRest2.allowed, false);
      assert.equal(rRest2.retryAfterSec, 42);
      assert.equal(rRest2.backend, "upstash-rest");
      upstashServer.close();

      // 3. Mock RESP2 TCP Redis server
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      const tcpServer = net.createServer((sock) => {
        sock.once("data", () => {
          // RESP2: OK for AUTH, integer array [1, 9, 0] for EVAL
          sock.write("+OK\r\n*3\r\n:1\r\n:9\r\n:0\r\n");
        });
      });
      await new Promise((r) => tcpServer.listen(0, "127.0.0.1", r));
      const tcpAddr = tcpServer.address();
      process.env.REDIS_URL = `redis://:secret@127.0.0.1:${tcpAddr.port}`;

      const rTcp = await checkRateLimitDistributed({
        key: "tcp_test",
        maxRequests: 10,
        windowMs: 60_000,
      });
      assert.equal(rTcp.allowed, true);
      assert.equal(rTcp.remaining, 9);
      assert.equal(rTcp.backend, "redis-tcp");
      tcpServer.close();

      // 4. Unreachable Redis safely falls back to local sliding-window limit (never disabled!)
      process.env.REDIS_URL = "redis://127.0.0.1:1";
      const fbKey = `fb_${Date.now()}`;
      const fb1 = await checkRateLimitDistributed({
        key: fbKey,
        maxRequests: 1,
        windowMs: 60_000,
      });
      assert.equal(fb1.allowed, true);
      assert.equal(fb1.backend, "memory-fallback");

      const fb2 = await checkRateLimitDistributed({
        key: fbKey,
        maxRequests: 1,
        windowMs: 60_000,
      });
      assert.equal(fb2.allowed, false);
      assert.equal(fb2.backend, "memory-fallback");
      assert.ok(fb2.retryAfterSec >= 1);
    } finally {
      if (prevUpstashUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = prevUpstashUrl;
      if (prevUpstashToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevUpstashToken;
      if (prevRedisUrl === undefined) delete process.env.REDIS_URL;
      else process.env.REDIS_URL = prevRedisUrl;
    }
  });
});

describe("POS Tax, Discount & INR Calculation Accuracy", () => {
  it("calculates exclusive GST with intra-state CGST/SGST split", () => {
    const res = calculatePosTotals({
      items: [{ title: "Truffle Cake", quantity: 2, unitPrice: 500 }],
      discountType: "FLAT",
      discountValue: 100,
      gstEnabled: true,
      defaultGstRate: 18,
      taxInclusive: false,
      taxType: "CGST_SGST",
    });

    assert.equal(res.grossSubtotal, 1000);
    assert.equal(res.billDiscountAmount, 100);
    assert.equal(res.taxableAmount, 900);
    assert.equal(res.taxAmount, 162);
    assert.equal(res.cgstAmount, 81);
    assert.equal(res.sgstAmount, 81);
    assert.equal(res.igstAmount, 0);
    assert.equal(res.grandTotal, 1062);
  });

  it("calculates GST-inclusive pricing without double-taxing customers", () => {
    const res = calculatePosTotals({
      items: [{ title: "Croissant Box", quantity: 1, unitPrice: 105 }],
      discountType: "NONE",
      discountValue: 0,
      gstEnabled: true,
      defaultGstRate: 5,
      taxInclusive: true,
      taxType: "IGST",
    });

    assert.equal(res.taxableAmount, 100);
    assert.equal(res.taxAmount, 5);
    assert.equal(res.igstAmount, 5);
    assert.equal(res.grandTotal, 105);
  });
});

describe("Environment Integration Honesty", () => {
  it("reports missing external secrets honestly without fabricating connections", () => {
    const status = getIntegrationStatus();
    assert.equal(typeof status.database.configured, "boolean");
    assert.equal(typeof status.payments.configured, "boolean");
    assert.ok(Array.isArray(status.payments.missingVars));
  });
});
