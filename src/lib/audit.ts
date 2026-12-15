import { prisma } from "@/lib/prisma";
import { serializeSecurityAuditLog } from "@/lib/serializers";
import type { SecurityAuditLogView } from "@/types/database";

export async function recordSecurityAudit(params: {
  shopId: string;
  actorUserId?: string | null;
  actorRole?: string;
  action:
    | "PROVIDER_UPDATED"
    | "API_KEY_ROTATED"
    | "API_KEY_CLEARED"
    | "PROVIDER_TEST"
    | "FALLBACK_CHANGED"
    | "MEMBERSHIP_UPDATED"
    | "CUSTOM_CAKE_QUOTED"
    | "AI_PAUSED"
    | "AI_RESUMED"
    | "OWNER_TAKEOVER_REPLY"
    | "PLAN_LIMIT_BLOCKED";
  summary: string;
  status?: "OK" | "BLOCKED" | "ERROR";
}): Promise<void> {
  try {
    await prisma.securityAuditLog.create({
      data: {
        shopId: params.shopId,
        actorUserId: params.actorUserId ?? null,
        actorRole: params.actorRole || "SYSTEM",
        action: params.action,
        summary: params.summary.slice(0, 260),
        status: params.status || "OK",
      },
    });
  } catch {
    // Audit telemetry must never break primary request flow
  }
}

export async function getRecentSecurityAuditLogs(
  shopId: string,
  take = 25
): Promise<SecurityAuditLogView[]> {
  const rows = await prisma.securityAuditLog.findMany({
    where: { shopId },
    orderBy: { createdAt: "desc" },
    take,
  });
  return rows.map(serializeSecurityAuditLog);
}
