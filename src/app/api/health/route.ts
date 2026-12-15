import { getIntegrationStatus } from "@/lib/env";
import { validateRuntimeEnvironment } from "@/lib/envValidation";
import { createRequestId } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRedisHealth } from "@/lib/rateLimit";
import { getStorageStatus } from "@/lib/storage";

/**
 * Sanitized Application, Database & Redis Health Endpoint.
 * Never exposes credentials, tokens, hostnames, URLs, or customer PII.
 */
export async function GET(request: Request) {
  const requestId = createRequestId(request);
  const t0 = Date.now();
  let dbStatus: "CONNECTED" | "ERROR" = "CONNECTED";
  let dbError: string | undefined;

  try {
    await prisma.$queryRawUnsafe("SELECT 1");
  } catch {
    dbStatus = "ERROR";
    dbError = "Connection check failed";
  }

  const dbLatencyMs = Date.now() - t0;
  const [redisHealth, integrations] = await Promise.all([
    checkRedisHealth(),
    Promise.resolve(getIntegrationStatus()),
  ]);
  const envReport = validateRuntimeEnvironment();
  const storageStatus = getStorageStatus();

  const recentErrors = await prisma.systemMonitorEvent
    .count({
      where: {
        level: "ERROR",
        createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) },
      },
    })
    .catch(() => 0);

  const lastBackup = await prisma.databaseBackupRecord
    .findFirst({ orderBy: { createdAt: "desc" } })
    .catch(() => null);

  const redisCriticalFail =
    redisHealth.required && redisHealth.status !== "CONNECTED";
  const isHealthy = dbStatus === "CONNECTED" && !redisCriticalFail;
  const overallStatus = !isHealthy
    ? "degraded"
    : envReport.errors.length > 0
      ? "degraded"
      : "ok";

  return Response.json(
    {
      status: overallStatus,
      requestId,
      environment: envReport.environment,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: {
        status: dbStatus,
        engine: envReport.checks.databaseEngine,
        latencyMs: dbLatencyMs,
        ...(dbError ? { error: dbError } : {}),
      },
      redis: {
        status: redisHealth.status,
        provider: redisHealth.provider,
        configured: redisHealth.configured,
        required: redisHealth.required,
        latencyMs: redisHealth.latencyMs,
      },
      storage: {
        provider: storageStatus.provider,
        configured: storageStatus.configured,
      },
      configValidation: {
        valid: envReport.valid,
        errorCount: envReport.errors.length,
        warningCount: envReport.warnings.length,
      },
      integrations: {
        authConfigured: integrations.auth.configured,
        aiPlatformConfigured: integrations.ai.configured,
        whatsappConfigured: integrations.whatsapp.configured,
        instagramConfigured:
          integrations.instagram.instagramLoginConfigured ||
          integrations.instagram.facebookLoginConfigured,
        razorpayConfigured: Boolean(integrations.payments.razorpayConfigured),
        razorpayWebhookConfigured: Boolean(
          process.env.RAZORPAY_WEBHOOK_SECRET?.trim()
        ),
        whatsappWebhookVerifyConfigured: Boolean(
          process.env.WHATSAPP_VERIFY_TOKEN?.trim()
        ),
        instagramWebhookVerifyConfigured:
          integrations.instagram.webhookVerifyConfigured,
        stripeConfigured: integrations.payments.missingVars.length === 0,
      },
      monitoring: {
        errorsLast24h: recentErrors,
        lastBackupAt: lastBackup?.createdAt.toISOString() ?? null,
        lastBackupRestoreTested: lastBackup?.restoreTestStatus ?? null,
      },
    },
    {
      status: isHealthy ? 200 : 503,
      headers: {
        "x-request-id": requestId,
        "Cache-Control": "no-store",
      },
    }
  );
}
