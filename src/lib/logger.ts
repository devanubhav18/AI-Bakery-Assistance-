import { getAppEnvironment } from "@/lib/envValidation";
import { prisma } from "@/lib/prisma";
import {
  createErrorId,
  createRequestId,
  redactSensitiveObject,
} from "@/lib/redaction";

export { createErrorId, createRequestId, redactSensitiveObject };

export async function recordSystemEvent(params: {
  level?: "INFO" | "WARN" | "ERROR";
  category: "API" | "PAYMENT" | "WEBHOOK" | "BACKUP" | "AUTH" | "AI" | "DB";
  shopId?: string;
  requestId?: string;
  errorId?: string;
  summary: string;
  detail?: unknown;
}) {
  const level = params.level || "ERROR";
  const requestId = params.requestId;
  const errorId =
    params.errorId || (level === "ERROR" ? createErrorId() : undefined);

  const enrichedDetail =
    params.detail !== undefined || requestId || errorId
      ? {
          ...(requestId ? { requestId } : {}),
          ...(errorId ? { errorId } : {}),
          ...(params.detail !== undefined &&
          typeof params.detail === "object" &&
          params.detail !== null &&
          !Array.isArray(params.detail)
            ? (params.detail as Record<string, unknown>)
            : params.detail !== undefined
              ? { value: params.detail }
              : {}),
        }
      : undefined;

  const safeDetail =
    enrichedDetail !== undefined
      ? JSON.stringify(redactSensitiveObject(enrichedDetail)).slice(0, 1000)
      : null;

  const logEntry = {
    ts: new Date().toISOString(),
    env: getAppEnvironment(),
    level,
    category: params.category,
    ...(requestId ? { requestId } : {}),
    ...(errorId ? { errorId } : {}),
    shopId: params.shopId || undefined,
    summary: String(redactSensitiveObject(params.summary)).slice(0, 300),
  };

  if (level === "ERROR") {
    console.error(JSON.stringify(logEntry));
  } else if (level === "WARN") {
    console.warn(JSON.stringify(logEntry));
  } else {
    console.info(JSON.stringify(logEntry));
  }

  try {
    return await prisma.systemMonitorEvent.create({
      data: {
        level,
        category: params.category,
        shopId: params.shopId ?? null,
        summary: logEntry.summary,
        redactedDetail: safeDetail,
      },
    });
  } catch {
    // Logging must never crash caller workflow
    return null;
  }
}
