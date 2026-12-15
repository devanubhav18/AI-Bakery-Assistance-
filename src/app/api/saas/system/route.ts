import { requireApiSession } from "@/lib/auth";
import {
  createDatabaseBackup,
  listBackupDiskFiles,
  verifyBackupRestoreIsolated,
} from "@/lib/backup";
import { getIntegrationStatus } from "@/lib/env";
import { validateRuntimeEnvironment } from "@/lib/envValidation";
import { ensureLegalDocsSeeded } from "@/lib/legal";
import { recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRedisHealth } from "@/lib/rateLimit";
import { getActiveSaasGatewayStatus } from "@/lib/services/saasPayments";
import { getStorageStatus } from "@/lib/storage";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    await recordSystemEvent({
      level: "WARN",
      category: "AUTH",
      shopId: auth.session.activeShopId,
      summary: `Unauthorized Super Admin GET probe by ${auth.session.role} user ${auth.session.userId}`,
    });
    return Response.json(
      { error: "Super Admin permissions required." },
      { status: 403 }
    );
  }

  await ensureLegalDocsSeeded();

  const t0 = Date.now();
  let dbHealthy = true;
  try {
    await prisma.$queryRawUnsafe("SELECT 1");
  } catch {
    dbHealthy = false;
  }
  const dbLatencyMs = Date.now() - t0;
  const since24h = new Date(Date.now() - 24 * 3600 * 1000);

  const [
    events,
    backups,
    diskFiles,
    deletionRequests,
    legalDocs,
    waConnectedCount,
    waErrorCount,
    igConnectedCount,
    igErrorCount,
    aiFailCount,
    failedWebhooks,
    failedPayments,
    platformAiRow,
    authWarnings24h,
    webhookWarnings24h,
    activeUsers,
  ] = await Promise.all([
    prisma.systemMonitorEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    prisma.databaseBackupRecord.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    listBackupDiskFiles(),
    prisma.dataDeletionRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.legalPolicyDoc.findMany({ orderBy: { slug: "asc" } }),
    prisma.whatsAppConnection.count({ where: { connectionStatus: "CONNECTED" } }),
    prisma.whatsAppConnection.count({ where: { lastError: { not: null } } }),
    prisma.instagramConnection.count({ where: { connectionStatus: "CONNECTED" } }),
    prisma.instagramConnection.count({ where: { lastError: { not: null } } }),
    prisma.aiUsageLog.count({
      where: {
        status: "PROVIDER_ERROR",
        createdAt: { gte: since24h },
      },
    }),
    prisma.systemMonitorEvent.count({
      where: {
        category: "WEBHOOK",
        level: "ERROR",
        createdAt: { gte: since24h },
      },
    }),
    prisma.membershipTransaction.count({ where: { status: "FAILED" } }),
    prisma.platformAiConfig.findUnique({ where: { id: "default" } }),
    prisma.systemMonitorEvent.findMany({
      where: {
        category: "AUTH",
        level: "WARN",
        createdAt: { gte: since24h },
      },
      select: { summary: true },
    }),
    prisma.systemMonitorEvent.count({
      where: {
        category: "WEBHOOK",
        level: "WARN",
        createdAt: { gte: since24h },
      },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: { updatedAt: "desc" },
      take: 25,
      select: {
        id: true,
        fullName: true,
        role: true,
        shopId: true,
        isPlatformAdmin: true,
        tokenVersion: true,
        updatedAt: true,
      },
    }),
  ]);

  const failedLogins24h = authWarnings24h.filter((e) =>
    e.summary.includes("Failed login")
  ).length;
  const rateLimited24h = authWarnings24h.filter((e) =>
    e.summary.includes("rate limit")
  ).length;
  const suspiciousUploads24h = authWarnings24h.filter((e) =>
    e.summary.includes("upload") || e.summary.includes("MIME")
  ).length;
  const unauthorizedProbes24h = authWarnings24h.filter(
    (e) => e.summary.includes("Unauthorized") || e.summary.includes("cross-tenant")
  ).length;

  const envStatus = getIntegrationStatus();
  const gwStatus = getActiveSaasGatewayStatus();
  const redisHealth = await checkRedisHealth();
  const envReport = validateRuntimeEnvironment();
  const storageStatus = getStorageStatus();

  return Response.json({
    health: {
      application: "ONLINE",
      environment: envReport.environment,
      database: dbHealthy ? "CONNECTED" : "ERROR",
      databaseEngine: envReport.checks.databaseEngine,
      dbLatencyMs,
      redis: redisHealth,
      storage: storageStatus,
      configValid: envReport.valid,
      configWarnings: envReport.warnings,
      whatsapp: {
        configuredInEnv: envStatus.whatsapp.configured,
        connectedTenants: waConnectedCount,
        tenantsWithErrors: waErrorCount,
      },
      instagram: {
        configuredInEnv:
          envStatus.instagram.instagramLoginConfigured ||
          envStatus.instagram.facebookLoginConfigured,
        connectedTenants: igConnectedCount,
        tenantsWithErrors: igErrorCount,
      },
      ai: {
        configured: Boolean(platformAiRow?.apiKeyEnc || envStatus.ai.configured),
        lastTestStatus: platformAiRow?.lastTestStatus || "NOT_TESTED",
        lastTestError: platformAiRow?.lastTestError ?? undefined,
        errors24h: aiFailCount,
      },
      paymentGateway: {
        razorpayConfigured: gwStatus.razorpayConfigured,
        razorpayWebhookConfigured: gwStatus.razorpayWebhookConfigured,
        stripeConfigured: gwStatus.stripeConfigured,
        failedTransactions: failedPayments,
      },
      webhooksErrors24h: failedWebhooks,
    },
    securitySummary: {
      failedLogins24h,
      rateLimited24h,
      suspiciousUploads24h,
      unauthorizedProbes24h,
      webhookWarnings24h,
    },
    activeUsers,
    events,
    backups,
    diskFilesCount: diskFiles.length,
    deletionRequests,
    legalDocs,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    await recordSystemEvent({
      level: "WARN",
      category: "AUTH",
      shopId: auth.session.activeShopId,
      summary: `Unauthorized Super Admin POST probe by ${auth.session.role} user ${auth.session.userId}`,
    });
    return Response.json(
      { error: "Super Admin permissions required." },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    action?:
      | "CREATE_BACKUP"
      | "VERIFY_RESTORE"
      | "RESOLVE_DELETION"
      | "REVOKE_SESSIONS";
    notes?: string;
    backupId?: string;
    requestId?: string;
    userId?: string;
    resolution?: "APPROVED_DELETED" | "REJECTED";
  };

  if (body.action === "CREATE_BACKUP") {
    try {
      const rec = await createDatabaseBackup({
        triggeredByUserId: auth.session.userId,
        triggeredByName: auth.session.fullName,
        notes: body.notes,
      });
      return Response.json({ backup: rec }, { status: 201 });
    } catch (err) {
      await recordSystemEvent({
        level: "ERROR",
        category: "BACKUP",
        summary: "Manual database backup failed",
        detail: err instanceof Error ? err.message : String(err),
      });
      return Response.json(
        { error: err instanceof Error ? err.message : "Backup failed." },
        { status: 500 }
      );
    }
  }

  if (body.action === "VERIFY_RESTORE" && body.backupId) {
    try {
      const res = await verifyBackupRestoreIsolated(body.backupId);
      return Response.json(res);
    } catch (err) {
      return Response.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Isolated restore test failed.",
        },
        { status: 400 }
      );
    }
  }

  if (body.action === "RESOLVE_DELETION" && body.requestId && body.resolution) {
    const reqRow = await prisma.dataDeletionRequest.findUnique({
      where: { id: body.requestId },
    });
    if (!reqRow) {
      return Response.json(
        { error: "Deletion request not found." },
        { status: 404 }
      );
    }
    if (body.resolution === "APPROVED_DELETED") {
      if (reqRow.shopId === auth.session.activeShopId) {
        return Response.json(
          { error: "Cannot delete active Super Admin primary shop from dashboard." },
          { status: 400 }
        );
      }
      await prisma.shop.delete({ where: { id: reqRow.shopId } }).catch(() => {});
    }
    const updated = await prisma.dataDeletionRequest.update({
      where: { id: reqRow.id },
      data: {
        status: body.resolution,
        resolvedAt: new Date(),
      },
    });
    await recordSystemEvent({
      level: "INFO",
      category: "AUTH",
      shopId: reqRow.shopId,
      summary: `Deletion request ${reqRow.id} marked ${body.resolution} by ${auth.session.fullName}`,
    });
    return Response.json({ deletionRequest: updated });
  }

  if (body.action === "REVOKE_SESSIONS" && body.userId) {
    const target = await prisma.user.findUnique({ where: { id: body.userId } });
    if (!target) {
      return Response.json({ error: "User not found." }, { status: 404 });
    }
    const updated = await prisma.user.update({
      where: { id: target.id },
      data: { tokenVersion: { increment: 1 } },
      select: { id: true, fullName: true, tokenVersion: true },
    });
    await recordSystemEvent({
      level: "INFO",
      category: "AUTH",
      shopId: target.shopId,
      summary: `Super Admin ${auth.session.fullName} revoked all active sessions for user ${target.id} (token v${updated.tokenVersion})`,
    });
    return Response.json({ revoked: true, user: updated });
  }

  return Response.json({ error: "Invalid system action." }, { status: 400 });
}

export async function PATCH(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json({ error: "Super Admin required." }, { status: 403 });
  }

  const body = (await request.json()) as {
    slug?: string;
    title?: string;
    content?: string;
  };
  if (!body.slug?.trim() || !body.title?.trim() || !body.content?.trim()) {
    return Response.json(
      { error: "Legal doc slug, title, and content are required." },
      { status: 400 }
    );
  }

  const doc = await prisma.legalPolicyDoc.upsert({
    where: { slug: body.slug.trim() },
    update: {
      title: body.title.trim(),
      content: body.content.trim(),
      updatedByName: auth.session.fullName,
    },
    create: {
      slug: body.slug.trim(),
      title: body.title.trim(),
      content: body.content.trim(),
      updatedByName: auth.session.fullName,
    },
  });

  return Response.json({ doc });
}
