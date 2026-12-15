/**
 * Server-side Environment Configuration & Startup Validation (Phase 12).
 *
 * SECURITY RULE:
 * - Never import in Client Components.
 * - Never include secret values, passwords, tokens, or connection URLs in errors or reports.
 */

export type AppEnvironment = "development" | "test" | "staging" | "production";

export interface EnvValidationReport {
  environment: AppEnvironment;
  valid: boolean;
  errors: string[];
  warnings: string[];
  checks: {
    databaseEngine: "postgresql" | "sqlite" | "missing";
    redisBackend: "upstash-rest" | "redis-tcp" | "memory";
    redisRequired: boolean;
    storageProvider: "local" | "s3";
    authSecretStrong: boolean;
    appUrlHttps: boolean;
    testSubscriptionDisabled: boolean;
    backupEncryptionConfigured: boolean;
  };
}

const WEAK_SECRET_FRAGMENTS = [
  "replace-with",
  "dev-fallback",
  "changeme",
  "example",
  "secret123",
  "password",
];

export function getDatabaseEngineFromUrl(
  env: Record<string, string | undefined> = process.env
): "postgresql" | "sqlite" | "missing" {
  const dbUrl = env.DATABASE_URL?.trim() || "";
  if (!dbUrl) return "missing";
  return /^postgres(ql)?:\/\//i.test(dbUrl) ? "postgresql" : "sqlite";
}

export function isTestSubscriptionAllowedForEnv(
  env: Record<string, string | undefined> = process.env
): boolean {
  const environment = getAppEnvironment(env);
  if (environment === "production" || environment === "staging") return false;
  if (env.ALLOW_TEST_SUBSCRIPTION === "true") return true;
  if (
    env.NODE_ENV !== "production" &&
    !env.PAYMENT_SECRET_KEY?.trim() &&
    !env.RAZORPAY_KEY_SECRET?.trim()
  ) {
    return true;
  }
  return false;
}

export function getAppEnvironment(
  env: Record<string, string | undefined> = process.env
): AppEnvironment {
  const raw = env.APP_ENV?.trim().toLowerCase();
  if (raw === "production" || raw === "prod") return "production";
  if (raw === "staging" || raw === "stage") return "staging";
  if (raw === "test") return "test";
  if (raw === "development" || raw === "dev") return "development";
  if (env.NODE_ENV === "test") return "test";
  return "development";
}

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const h = parsed.hostname.toLowerCase();
    return (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "0.0.0.0" ||
      h.endsWith(".local")
    );
  } catch {
    return false;
  }
}

export function validateRuntimeEnvironment(
  env: Record<string, string | undefined> = process.env
): EnvValidationReport {
  const environment = getAppEnvironment(env);
  const errors: string[] = [];
  const warnings: string[] = [];

  const dbUrl = env.DATABASE_URL?.trim() || "";
  const databaseEngine: EnvValidationReport["checks"]["databaseEngine"] = !dbUrl
    ? "missing"
    : /^postgres(ql)?:\/\//i.test(dbUrl)
      ? "postgresql"
      : "sqlite";

  if (databaseEngine === "missing") {
    errors.push("DATABASE_URL is required.");
  } else if (
    (environment === "production" || environment === "staging") &&
    databaseEngine !== "postgresql"
  ) {
    errors.push(
      `APP_ENV=${environment} requires managed PostgreSQL (DATABASE_URL starting with postgresql://), found SQLite/file URL.`
    );
  }

  const authSecret = env.AUTH_SECRET?.trim() || "";
  const authSecretStrong =
    authSecret.length >= 32 &&
    !WEAK_SECRET_FRAGMENTS.some((frag) =>
      authSecret.toLowerCase().includes(frag)
    );

  if (!authSecret) {
    if (environment === "production" || environment === "staging") {
      errors.push("AUTH_SECRET is required and must be at least 32 characters.");
    } else {
      warnings.push("AUTH_SECRET is unset; using non-production fallback key locally.");
    }
  } else if (!authSecretStrong) {
    if (environment === "production" || environment === "staging") {
      errors.push(
        "AUTH_SECRET is too weak or uses a placeholder value (minimum 32 non-placeholder characters required)."
      );
    } else {
      warnings.push("AUTH_SECRET looks like a development placeholder; replace before staging/production.");
    }
  }

  const appUrl = env.APP_URL?.trim() || "";
  let appUrlHttps = false;
  if (!appUrl) {
    if (environment === "production" || environment === "staging") {
      errors.push("APP_URL is required (e.g. https://app.example.com).");
    } else {
      warnings.push("APP_URL is unset locally; defaulting to request origin.");
    }
  } else {
    try {
      const u = new URL(appUrl);
      appUrlHttps = u.protocol === "https:";
      if (environment === "production" && (!appUrlHttps || isLocalhostUrl(appUrl))) {
        errors.push("APP_URL in production must use https:// on a public domain (not localhost).");
      } else if (environment === "staging" && (!appUrlHttps || isLocalhostUrl(appUrl))) {
        errors.push("APP_URL in staging must use https:// on the staging domain (not localhost).");
      }
    } catch {
      errors.push("APP_URL is not a valid URL.");
    }
  }

  const testSubFlag = env.ALLOW_TEST_SUBSCRIPTION?.trim().toLowerCase() === "true";
  const testSubscriptionDisabled = !testSubFlag;
  if (
    testSubFlag &&
    (environment === "production" || environment === "staging")
  ) {
    errors.push(
      `ALLOW_TEST_SUBSCRIPTION must remain "false" in ${environment}.`
    );
  }

  const upstashUrl = env.UPSTASH_REDIS_REST_URL?.trim() || "";
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN?.trim() || "";
  const redisUrl = env.REDIS_URL?.trim() || "";
  const hasUpstash = Boolean(upstashUrl && upstashToken);
  const hasRedisTcp = Boolean(redisUrl);
  const redisBackend: EnvValidationReport["checks"]["redisBackend"] = hasUpstash
    ? "upstash-rest"
    : hasRedisTcp
      ? "redis-tcp"
      : "memory";

  if ((upstashUrl && !upstashToken) || (!upstashUrl && upstashToken)) {
    errors.push(
      "Both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be set together."
    );
  }
  if (redisUrl && !/^rediss?:\/\//i.test(redisUrl)) {
    errors.push("REDIS_URL must begin with redis:// or rediss://.");
  }

  const redisRequired =
    env.REQUIRE_DISTRIBUTED_REDIS?.trim() === "true" ||
    (environment === "production" &&
      env.ALLOW_MEMORY_RATE_LIMIT_FALLBACK?.trim() !== "true");

  if (redisRequired && redisBackend === "memory") {
    errors.push(
      "Distributed Redis (REDIS_URL or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) is required in production."
    );
  } else if (environment === "staging" && redisBackend === "memory") {
    warnings.push(
      "Staging is currently using in-memory rate limiting; configure a dedicated staging Redis instance before load testing."
    );
  }

  const rawStorage = env.STORAGE_PROVIDER?.trim().toLowerCase();
  const storageProvider: EnvValidationReport["checks"]["storageProvider"] =
    rawStorage === "s3" ? "s3" : "local";
  if (storageProvider === "s3") {
    const missingS3 = [
      "S3_BUCKET",
      "S3_REGION",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
    ].filter((k) => !env[k]?.trim());
    if (missingS3.length > 0) {
      errors.push(
        `STORAGE_PROVIDER=s3 requires: ${missingS3.join(", ")}.`
      );
    }
  } else if (environment === "production" && !env.UPLOADS_DIR?.trim()) {
    warnings.push(
      "STORAGE_PROVIDER=local without explicit persistent UPLOADS_DIR may lose uploaded product/cake images across stateless container restarts."
    );
  }

  const backupKey = env.BACKUP_ENCRYPTION_KEY?.trim() || "";
  const backupEncryptionConfigured = backupKey.length >= 32;
  if (environment === "production" && !backupEncryptionConfigured) {
    warnings.push(
      "BACKUP_ENCRYPTION_KEY (<32 chars or unset): configure at least 32 characters if exporting encrypted application backups."
    );
  }

  // Staging vs Production Payment Gateway Guardrails
  const rzKeyId = env.RAZORPAY_KEY_ID?.trim() || "";
  const rzKeySecret = env.RAZORPAY_KEY_SECRET?.trim() || "";
  const rzWebhook = env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";
  const stripeKey = env.PAYMENT_SECRET_KEY?.trim() || "";

  if ((rzKeyId && !rzKeySecret) || (!rzKeyId && rzKeySecret)) {
    errors.push("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set together.");
  }
  if (environment === "staging") {
    if (rzKeyId.startsWith("rzp_live_")) {
      errors.push(
        "Staging MUST NOT use live Razorpay credentials (rzp_live_*). Use rzp_test_* sandbox keys only."
      );
    }
    if (stripeKey.startsWith("sk_live_")) {
      errors.push(
        "Staging MUST NOT use live Stripe secret keys (sk_live_*). Use sk_test_* keys only."
      );
    }
  }
  if (environment === "production") {
    if (!rzKeyId && !stripeKey) {
      warnings.push(
        "No payment gateway credentials configured (RAZORPAY_KEY_ID/SECRET or PAYMENT_SECRET_KEY); online billing remains disabled."
      );
    }
    if (rzKeyId.startsWith("rzp_test_")) {
      warnings.push(
        "Production environment has a Razorpay test key (rzp_test_*) configured instead of rzp_live_*."
      );
    }
    if (rzKeyId && !rzWebhook) {
      errors.push(
        "RAZORPAY_WEBHOOK_SECRET is required when Razorpay is configured in production."
      );
    }
  }

  return {
    environment,
    valid: errors.length === 0,
    errors,
    warnings,
    checks: {
      databaseEngine,
      redisBackend,
      redisRequired,
      storageProvider,
      authSecretStrong,
      appUrlHttps,
      testSubscriptionDisabled,
      backupEncryptionConfigured,
    },
  };
}

let startupValidated = false;

export function assertStartupEnvironmentSafe(): EnvValidationReport {
  const report = validateRuntimeEnvironment();
  if (!startupValidated) {
    startupValidated = true;
    console.info(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: report.valid ? "INFO" : "ERROR",
        category: "ENV_STARTUP",
        environment: report.environment,
        valid: report.valid,
        checks: report.checks,
        warnings: report.warnings,
        errors: report.errors,
      })
    );
  }
  if (
    !report.valid &&
    report.environment === "production" &&
    process.env.STRICT_ENV_VALIDATION !== "false"
  ) {
    throw new Error(
      `Invalid production environment configuration: ${report.errors.join(" | ")}`
    );
  }
  return report;
}
