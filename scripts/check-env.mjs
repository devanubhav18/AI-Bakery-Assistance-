import fs from "node:fs";
import path from "node:path";

/**
 * Validates environment configuration cleanly from CLI / CI without printing secrets.
 * Usage:
 *   node scripts/check-env.mjs
 *   node scripts/check-env.mjs --env-mode staging
 *   node scripts/check-env.mjs --env-mode production
 */
function loadDotEnvIfNeeded(targetEnv) {
  const envFile = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (targetEnv[key] !== undefined) continue;
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    targetEnv[key] = val;
  }
}

const args = process.argv.slice(2);
const modeIdx = args.indexOf("--env-mode");
const envCopy = { ...process.env };
loadDotEnvIfNeeded(envCopy);
if (modeIdx !== -1 && args[modeIdx + 1]) {
  envCopy.APP_ENV = args[modeIdx + 1];
}

// Inline portable validator logic matching src/lib/envValidation.ts so CLI runs zero-transpile in plain Node
const rawMode = (envCopy.APP_ENV || "development").trim().toLowerCase();
const environment =
  rawMode === "production" || rawMode === "prod"
    ? "production"
    : rawMode === "staging" || rawMode === "stage"
      ? "staging"
      : rawMode === "test"
        ? "test"
        : "development";

const errors = [];
const warnings = [];
const dbUrl = (envCopy.DATABASE_URL || "").trim();
const isPg = /^postgres(ql)?:\/\//i.test(dbUrl);
if (!dbUrl) {
  errors.push("DATABASE_URL is missing.");
} else if ((environment === "production" || environment === "staging") && !isPg) {
  errors.push(
    `APP_ENV=${environment} requires postgresql:// DATABASE_URL (found SQLite/other).`
  );
}

const authSecret = (envCopy.AUTH_SECRET || "").trim();
const weak = [
  "replace-with",
  "dev-fallback",
  "changeme",
  "example",
  "secret123",
  "password",
].some((w) => authSecret.toLowerCase().includes(w));

if (environment === "production" || environment === "staging") {
  if (authSecret.length < 32 || weak) {
    errors.push(
      "AUTH_SECRET must be >= 32 characters and not a placeholder in staging/production."
    );
  }
  const appUrl = (envCopy.APP_URL || "").trim();
  let urlOk = false;
  try {
    const u = new URL(appUrl);
    const localHost =
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1" ||
      u.hostname.endsWith(".local");
    urlOk = u.protocol === "https:" && !localHost;
  } catch {
    urlOk = false;
  }
  if (!urlOk) {
    errors.push(
      `APP_URL must be an https:// public/staging domain in ${environment}.`
    );
  }
  if ((envCopy.ALLOW_TEST_SUBSCRIPTION || "").trim().toLowerCase() === "true") {
    errors.push(`ALLOW_TEST_SUBSCRIPTION must be "false" in ${environment}.`);
  }
}

const hasUpstash = Boolean(
  envCopy.UPSTASH_REDIS_REST_URL?.trim() &&
    envCopy.UPSTASH_REDIS_REST_TOKEN?.trim()
);
const hasRedisTcp = Boolean(envCopy.REDIS_URL?.trim());
const redisBackend = hasUpstash
  ? "upstash-rest"
  : hasRedisTcp
    ? "redis-tcp"
    : "memory";

if (
  (environment === "production" || envCopy.REQUIRE_DISTRIBUTED_REDIS === "true") &&
  redisBackend === "memory" &&
  envCopy.ALLOW_MEMORY_RATE_LIMIT_FALLBACK !== "true"
) {
  errors.push(
    "Distributed Redis (REDIS_URL or UPSTASH_REDIS_REST_URL/TOKEN) is required in production."
  );
} else if (environment === "staging" && redisBackend === "memory") {
  warnings.push("Staging has no Redis configured yet (in-memory rate limits only).");
}

if (environment === "staging") {
  if ((envCopy.RAZORPAY_KEY_ID || "").trim().startsWith("rzp_live_")) {
    errors.push("Staging cannot use live rzp_live_* Razorpay keys.");
  }
  if ((envCopy.PAYMENT_SECRET_KEY || "").trim().startsWith("sk_live_")) {
    errors.push("Staging cannot use live sk_live_* Stripe keys.");
  }
}

const report = {
  environment,
  valid: errors.length === 0,
  databaseEngine: !dbUrl ? "missing" : isPg ? "postgresql" : "sqlite",
  redisBackend,
  storageProvider:
    envCopy.STORAGE_PROVIDER?.trim().toLowerCase() === "s3" ? "s3" : "local",
  errors,
  warnings,
};

console.log(JSON.stringify(report, null, 2));
if (!report.valid) process.exit(1);
