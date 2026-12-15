import { getSeparatedCostBreakdown } from "@/lib/ai/cost-analytics";
import {
  AI_PROVIDER_CATALOG,
  getOrInitPlatformAiConfig,
  getProviderDescriptor,
  isValidAiProvider,
  isValidHttpEndpoint,
} from "@/lib/ai/providers";
import { getRecentSecurityAuditLogs, recordSecurityAudit } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { encryptSecret, maskSecretTail } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { serializePlatformAiConfig, serializeShop } from "@/lib/serializers";
import { getSubscriptionPlan } from "@/lib/subscriptions";

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const [shop, platformRow, costBreakdown, securityAuditLogs] = await Promise.all([
    prisma.shop.findUnique({ where: { id: shopId } }),
    getOrInitPlatformAiConfig(),
    getSeparatedCostBreakdown(shopId),
    getRecentSecurityAuditLogs(shopId),
  ]);

  if (!shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  return Response.json({
    catalog: AI_PROVIDER_CATALOG,
    canManagePlatform: auth.session.isPlatformAdmin,
    platformConfig: serializePlatformAiConfig(platformRow),
    shop: serializeShop(shop),
    costBreakdown,
    securityAuditLogs,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    scope?: "PLATFORM" | "TENANT";
    provider?: string;
    model?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    customEndpoint?: string;
    enabled?: boolean;
    aiConfigMode?: "PLATFORM_MANAGED" | "BYOK";
    allowFallback?: boolean;
    fallbackProvider?: string | null;
    fallbackModel?: string | null;
    aiMonthlyBudgetInr?: number;
    aiBudgetAlertPercent?: number;
    aiPauseOnBudgetLimit?: boolean;
  };

  const scope = body.scope === "PLATFORM" ? "PLATFORM" : "TENANT";

  if (scope === "PLATFORM") {
    if (!auth.session.isPlatformAdmin) {
      return Response.json(
        {
          error:
            "Only the SaaS Platform Administrator can modify global Platform AI provider settings.",
        },
        { status: 403 }
      );
    }

    const existing = await getOrInitPlatformAiConfig();
    const provider =
      body.provider !== undefined && isValidAiProvider(body.provider)
        ? body.provider
        : isValidAiProvider(existing.provider)
          ? existing.provider
          : "openai";
    const desc = getProviderDescriptor(provider);
    const model =
      body.model !== undefined
        ? body.model.trim() || desc.models[0].id
        : existing.model;

    const endpoint =
      body.customEndpoint !== undefined
        ? body.customEndpoint.trim() || null
        : existing.customEndpoint;
    if (endpoint && !isValidHttpEndpoint(endpoint)) {
      return Response.json(
        { error: "Custom API endpoint must start with http:// or https://." },
        { status: 400 }
      );
    }

    const trimmedKey = body.apiKey?.trim();
    const keyPatch = body.clearApiKey
      ? { apiKeyEnc: null, apiKeyMask: null }
      : trimmedKey
        ? {
            apiKeyEnc: encryptSecret(trimmedKey),
            apiKeyMask: maskSecretTail(trimmedKey) ?? "****",
          }
        : {};

    const updated = await prisma.platformAiConfig.update({
      where: { id: "default" },
      data: {
        provider,
        model,
        customEndpoint: endpoint,
        enabled:
          typeof body.enabled === "boolean" ? body.enabled : existing.enabled,
        allowFallback:
          typeof body.allowFallback === "boolean"
            ? body.allowFallback
            : existing.allowFallback,
        fallbackProvider:
          body.fallbackProvider !== undefined
            ? isValidAiProvider(body.fallbackProvider)
              ? body.fallbackProvider
              : null
            : existing.fallbackProvider,
        fallbackModel:
          body.fallbackModel !== undefined
            ? body.fallbackModel?.trim() || null
            : existing.fallbackModel,
        ...keyPatch,
      },
    });

    const costBreakdown = await getSeparatedCostBreakdown(
      auth.session.activeShopId
    );
    await recordSecurityAudit({
      shopId: auth.session.activeShopId,
      actorUserId: auth.session.userId,
      actorRole: auth.session.role,
      action: trimmedKey
        ? "API_KEY_ROTATED"
        : body.clearApiKey
          ? "API_KEY_CLEARED"
          : "PROVIDER_UPDATED",
      summary: `Platform AI config updated -> ${provider} / ${model} (enabled=${updated.enabled}).`,
    });
    return Response.json({
      platformConfig: serializePlatformAiConfig(updated),
      costBreakdown,
    });
  }

  // Tenant BYOK / AI Settings (strictly isolated by activeShopId)
  const shopId = auth.session.activeShopId;
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const requestedMode =
    body.aiConfigMode === "BYOK" || body.aiConfigMode === "PLATFORM_MANAGED"
      ? body.aiConfigMode
      : (shop.aiConfigMode as "PLATFORM_MANAGED" | "BYOK");

  const nextProvider =
    body.provider !== undefined && isValidAiProvider(body.provider)
      ? body.provider
      : isValidAiProvider(shop.aiProvider)
        ? shop.aiProvider
        : "openai";

  const plan = getSubscriptionPlan(shop.planTier);
  if (requestedMode === "BYOK" && !plan.byokAllowed) {
    await recordSecurityAudit({
      shopId,
      actorUserId: auth.session.userId,
      actorRole: auth.session.role,
      action: "PLAN_LIMIT_BLOCKED",
      summary: `Blocked BYOK attempt on plan ${plan.id}.`,
      status: "BLOCKED",
    });
    return Response.json(
      {
        error: `Plan "${plan.name}" does not allow BYOK. Upgrade to Pro or Enterprise first.`,
      },
      { status: 403 }
    );
  }
  if (
    body.provider !== undefined &&
    plan.allowedAiProviders.length > 0 &&
    !plan.allowedAiProviders.includes(nextProvider)
  ) {
    return Response.json(
      {
        error: `AI provider "${nextProvider}" requires an active Pro or Enterprise plan.`,
      },
      { status: 403 }
    );
  }
  const desc = getProviderDescriptor(nextProvider);
  const nextModel =
    body.model !== undefined
      ? body.model.trim() || desc.models[0].id
      : shop.aiModel;

  const endpoint =
    body.customEndpoint !== undefined
      ? body.customEndpoint.trim() || null
      : shop.aiCustomEndpoint;
  if (endpoint && !isValidHttpEndpoint(endpoint)) {
    return Response.json(
      { error: "Custom API endpoint must start with http:// or https://." },
      { status: 400 }
    );
  }

  const trimmedKey = body.apiKey?.trim();
  const keyPatch = body.clearApiKey
    ? { aiApiKeyEnc: null, aiApiKeyMask: null }
    : trimmedKey
      ? {
          aiApiKeyEnc: encryptSecret(trimmedKey),
          aiApiKeyMask: maskSecretTail(trimmedKey) ?? "****",
        }
      : {};

  const nextBudget =
    body.aiMonthlyBudgetInr !== undefined &&
    Number.isFinite(Number(body.aiMonthlyBudgetInr)) &&
    Number(body.aiMonthlyBudgetInr) >= 0
      ? Number(body.aiMonthlyBudgetInr)
      : shop.aiMonthlyBudgetInr;
  const nextAlert =
    body.aiBudgetAlertPercent !== undefined &&
    Number.isFinite(Number(body.aiBudgetAlertPercent))
      ? Math.max(10, Math.min(100, Math.round(Number(body.aiBudgetAlertPercent))))
      : shop.aiBudgetAlertPercent;

  const updatedShop = await prisma.shop.update({
    where: { id: shopId },
    data: {
      aiConfigMode:
        body.aiConfigMode === "BYOK" || body.aiConfigMode === "PLATFORM_MANAGED"
          ? body.aiConfigMode
          : shop.aiConfigMode,
      aiProvider: nextProvider,
      aiModel: nextModel,
      aiCustomEndpoint: endpoint,
      aiAllowFallback:
        typeof body.allowFallback === "boolean"
          ? body.allowFallback
          : shop.aiAllowFallback,
      aiFallbackProvider:
        body.fallbackProvider !== undefined
          ? isValidAiProvider(body.fallbackProvider)
            ? body.fallbackProvider
            : null
          : shop.aiFallbackProvider,
      aiFallbackModel:
        body.fallbackModel !== undefined
          ? body.fallbackModel?.trim() || null
          : shop.aiFallbackModel,
      aiMonthlyBudgetInr: nextBudget,
      aiBudgetAlertPercent: nextAlert,
      aiPauseOnBudgetLimit:
        typeof body.aiPauseOnBudgetLimit === "boolean"
          ? body.aiPauseOnBudgetLimit
          : shop.aiPauseOnBudgetLimit,
      ...keyPatch,
    },
  });

  const [costBreakdown, securityAuditLogs] = await Promise.all([
    getSeparatedCostBreakdown(shopId),
    (async () => {
      await recordSecurityAudit({
        shopId,
        actorUserId: auth.session.userId,
        actorRole: auth.session.role,
        action: trimmedKey
          ? "API_KEY_ROTATED"
          : body.clearApiKey
            ? "API_KEY_CLEARED"
            : body.allowFallback !== undefined && body.allowFallback !== shop.aiAllowFallback
              ? "FALLBACK_CHANGED"
              : "PROVIDER_UPDATED",
        summary: `Tenant AI settings saved (${updatedShop.aiConfigMode}: ${nextProvider}/${nextModel}).`,
      });
      return getRecentSecurityAuditLogs(shopId);
    })(),
  ]);
  return Response.json({
    shop: serializeShop(updatedShop),
    costBreakdown,
    securityAuditLogs,
  });
}
