import {
  getProviderDescriptor,
  resolveEffectiveAiConfig,
} from "@/lib/ai/providers";
import { prisma } from "@/lib/prisma";
import { getPlanAmountForCurrency, getSubscriptionPlan } from "@/lib/subscriptions";
import type {
  AiConfigMode,
  CostBreakdownView,
  WhatsAppCostSummaryView,
  WhatsAppMessagingMode,
} from "@/types/database";

const WINDOW_24H_MS = 24 * 60 * 60 * 1000;

// Conservative Meta WhatsApp India estimated per-message / conversation rates in USD
const WA_RATE_USD = {
  SERVICE_FREE_WINDOW: 0,
  SERVICE_PAID: 0.004,
  UTILITY_TEMPLATE: 0.0042,
  MARKETING_TEMPLATE: 0.0107,
  MANUAL_APP: 0,
} as const;

export type WhatsAppMessageCategory = keyof typeof WA_RATE_USD;

function getMonthStartDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
}

/**
 * Computes strictly separated 3-bucket monthly costs:
 * A) AI Provider Cost (OpenAI / Gemini / DeepSeek / Claude / Custom / Self-Hosted)
 * B) WhatsApp Messaging Cost (Meta Official Business Platform)
 * C) SaaS Infrastructure Cost (Subscription plan & hosting/DB overhead)
 */
export async function getSeparatedCostBreakdown(
  shopId: string
): Promise<CostBreakdownView> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    include: { whatsappConnection: true },
  });
  if (!shop) {
    throw new Error("Bakery tenant not found.");
  }

  const monthStart = getMonthStartDate();
  const fourteenDaysAgo = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000);
  fourteenDaysAgo.setHours(0, 0, 0, 0);

  const [aiLogs, waLogs, igLogs, effectiveAi] = await Promise.all([
    prisma.aiUsageLog.findMany({
      where: { shopId, createdAt: { gte: monthStart } },
      select: {
        totalTokens: true,
        estimatedCostUsd: true,
        estimatedCostInr: true,
        status: true,
        createdAt: true,
      },
    }),
    prisma.whatsAppUsageLog.findMany({
      where: { shopId, createdAt: { gte: monthStart } },
    }),
    prisma.instagramMessage.findMany({
      where: { shopId, createdAt: { gte: monthStart } },
      select: { direction: true, senderType: true, createdAt: true },
    }),
    resolveEffectiveAiConfig(shop),
  ]);

  let aiMonthlyUsd = 0;
  let aiMonthlyInr = 0;
  let aiMonthlyTokens = 0;
  let aiMonthlySuccessOrAttemptMsgs = 0;
  for (const l of aiLogs) {
    aiMonthlyUsd += l.estimatedCostUsd;
    aiMonthlyInr += l.estimatedCostInr;
    aiMonthlyTokens += l.totalTokens;
    if (l.status === "SUCCESS") aiMonthlySuccessOrAttemptMsgs += 1;
  }
  const aiBudgetInr = Math.max(0, shop.aiMonthlyBudgetInr ?? 1000);
  const aiAlertPct = Math.max(1, Math.min(100, shop.aiBudgetAlertPercent ?? 80));
  const aiPctUsed =
    aiBudgetInr > 0 ? Math.min(999, Math.round((aiMonthlyInr / aiBudgetInr) * 100)) : 0;

  let freeServiceUsedCount = 0;
  let additionalServiceCount = 0;
  let utilityTemplateCount = 0;
  let marketingTemplateCount = 0;
  let blockedByPolicyCount = 0;
  let waMonthlyUsd = 0;
  let waMonthlyInr = 0;

  for (const w of waLogs) {
    if (w.blockedByPolicy) {
      blockedByPolicyCount += 1;
      continue;
    }
    if (w.category === "SERVICE_FREE_WINDOW") freeServiceUsedCount += 1;
    else if (w.category === "SERVICE_PAID") additionalServiceCount += 1;
    else if (w.category === "UTILITY_TEMPLATE") utilityTemplateCount += 1;
    else if (w.category === "MARKETING_TEMPLATE") marketingTemplateCount += 1;
    waMonthlyUsd += w.estimatedCostUsd;
    waMonthlyInr += w.estimatedCostInr;
  }

  let igInboundCount = 0;
  let igOutboundCount = 0;
  let igAiReplies = 0;
  for (const im of igLogs) {
    if (im.direction === "INBOUND") igInboundCount += 1;
    else igOutboundCount += 1;
    if (im.senderType === "AI_ASSISTANT") igAiReplies += 1;
  }

  // Daily breakdown for last 7 days with activity or recent window
  const dailyMap = new Map<
    string,
    {
      date: string;
      aiRequests: number;
      tokens: number;
      aiCostInr: number;
      failedRequests: number;
      whatsappMessages: number;
      whatsappCostInr: number;
      instagramMessages: number;
    }
  >();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, {
      date: key,
      aiRequests: 0,
      tokens: 0,
      aiCostInr: 0,
      failedRequests: 0,
      whatsappMessages: 0,
      whatsappCostInr: 0,
      instagramMessages: 0,
    });
  }
  for (const l of aiLogs) {
    const key = l.createdAt.toISOString().slice(0, 10);
    const pt = dailyMap.get(key);
    if (pt) {
      pt.aiRequests += 1;
      pt.tokens += l.totalTokens;
      pt.aiCostInr = Number((pt.aiCostInr + l.estimatedCostInr).toFixed(4));
      if (l.status === "PROVIDER_ERROR") pt.failedRequests += 1;
    }
  }
  for (const w of waLogs) {
    if (w.blockedByPolicy) continue;
    const key = w.createdAt.toISOString().slice(0, 10);
    const pt = dailyMap.get(key);
    if (pt) {
      pt.whatsappMessages += 1;
      pt.whatsappCostInr = Number(
        (pt.whatsappCostInr + w.estimatedCostInr).toFixed(4)
      );
    }
  }
  for (const im of igLogs) {
    const key = im.createdAt.toISOString().slice(0, 10);
    const pt = dailyMap.get(key);
    if (pt) pt.instagramMessages += 1;
  }

  const waBudgetInr = Math.max(0, shop.waMonthlyBudgetInr ?? 1500);
  const waAlertPct = Math.max(1, Math.min(100, shop.waBudgetAlertPercent ?? 80));
  const waPctUsed =
    waBudgetInr > 0 ? Math.min(999, Math.round((waMonthlyInr / waBudgetInr) * 100)) : 0;

  const whatsappMessagingCost: WhatsAppCostSummaryView = {
    messagingMode:
      (shop.whatsappMessagingMode as WhatsAppMessagingMode) || "CLOUD_API",
    coexistenceActive: Boolean(shop.whatsappConnection?.coexistenceActive),
    monthlyMessagesSent:
      freeServiceUsedCount +
      additionalServiceCount +
      utilityTemplateCount +
      marketingTemplateCount,
    freeServiceQuotaMonthly: shop.waFreeServiceQuotaMonthly ?? 1000,
    freeServiceUsedCount,
    additionalServiceCount,
    utilityTemplateCount,
    marketingTemplateCount,
    blockedByPolicyCount,
    estimatedCostUsd: Number(waMonthlyUsd.toFixed(6)),
    estimatedCostInr: Number(waMonthlyInr.toFixed(2)),
    monthlyBudgetInr: waBudgetInr,
    budgetAlertPercent: waAlertPct,
    budgetPercentUsed: waPctUsed,
    budgetAlertTriggered: waBudgetInr > 0 && waPctUsed >= waAlertPct,
    budgetLimitReached: waBudgetInr > 0 && waMonthlyInr >= waBudgetInr,
  };

  const plan = getSubscriptionPlan(shop.planTier);
  const planFeeInr = getPlanAmountForCurrency(plan, "INR");

  return {
    isEstimateOnly: true,
    disclaimer:
      "Operational telemetry estimates in INR — not an official OpenAI, Gemini, DeepSeek, Anthropic, Meta, or tax invoice.",
    aiProviderCost: {
      monthlyInr: Number(aiMonthlyInr.toFixed(2)),
      monthlyUsd: Number(aiMonthlyUsd.toFixed(6)),
      monthlyTokensUsed: aiMonthlyTokens,
      monthlyMessagesUsed: aiMonthlySuccessOrAttemptMsgs,
      includedMonthlyTokens: plan.includedMonthlyTokens,
      includedMonthlyMessages: plan.includedMonthlyMessages,
      monthlyBudgetInr: aiBudgetInr,
      budgetAlertPercent: aiAlertPct,
      budgetPercentUsed: aiPctUsed,
      budgetAlertTriggered: aiBudgetInr > 0 && aiPctUsed >= aiAlertPct,
      budgetLimitReached: aiBudgetInr > 0 && aiMonthlyInr >= aiBudgetInr,
      paidToLabel:
        effectiveAi.configMode === "BYOK"
          ? `Direct to ${getProviderDescriptor(effectiveAi.provider).vendor} (Your BYOK Key)`
          : `Platform AI (${getProviderDescriptor(effectiveAi.provider).vendor})`,
      configMode: effectiveAi.configMode as AiConfigMode,
      activeProvider: effectiveAi.provider,
      activeModel: effectiveAi.model,
    },
    whatsappMessagingCost,
    instagramUsage: {
      connected: shop.instagramConnected,
      monthlyInboundDms: igInboundCount,
      monthlyOutboundDms: igOutboundCount,
      monthlyAiReplies: igAiReplies,
      notes:
        "Instagram Professional DM & comment messaging via official Meta APIs (AI replies billed via your chosen AI provider, zero Meta AI charges).",
    },
    saasInfrastructureCost: {
      planId: plan.id,
      planName: plan.name,
      monthlyPlanFeeInr: planFeeInr,
      estimatedHostingInfraInr:
        plan.id === "ENTERPRISE" ? 999 : plan.id === "PRO_SAAS" ? 499 : 249,
      notes:
        "Covers platform hosting, encrypted SQLite/Postgres DB, media storage, webhooks, and dashboard UI — kept strictly separate from Meta WhatsApp & external AI provider usage.",
    },
    dailyUsage: Array.from(dailyMap.values()),
  };
}

/**
 * Enforces plan-level membership quotas on the backend (Phase 5 Part 10):
 * - BYOK eligibility
 * - Allowed AI providers
 * - Monthly AI token & message caps
 */
export async function checkPlanUsageQuotas(params: {
  shopId: string;
  planTier: string;
  provider: string;
  configMode: AiConfigMode;
}): Promise<{ allowed: boolean; reason?: string }> {
  const plan = getSubscriptionPlan(params.planTier);
  if (!plan.aiAutomationIncluded) {
    return {
      allowed: false,
      reason: `Plan "${plan.name}" includes manual inbox only and does not include AI automation.`,
    };
  }
  if (params.configMode === "BYOK" && !plan.byokAllowed) {
    return {
      allowed: false,
      reason: `Plan "${plan.name}" does not include Bring Your Own AI Key (BYOK). Upgrade to Pro or Enterprise.`,
    };
  }
  if (
    plan.allowedAiProviders.length > 0 &&
    !plan.allowedAiProviders.includes(
      params.provider as (typeof plan.allowedAiProviders)[number]
    )
  ) {
    return {
      allowed: false,
      reason: `Provider "${params.provider}" is not permitted on plan "${plan.name}".`,
    };
  }

  const monthStart = getMonthStartDate();
  const [tokenAgg, msgCount] = await Promise.all([
    prisma.aiUsageLog.aggregate({
      where: { shopId: params.shopId, createdAt: { gte: monthStart } },
      _sum: { totalTokens: true },
    }),
    prisma.aiUsageLog.count({
      where: {
        shopId: params.shopId,
        status: "SUCCESS",
        createdAt: { gte: monthStart },
      },
    }),
  ]);

  const tokensUsed = tokenAgg._sum.totalTokens ?? 0;
  if (plan.includedMonthlyTokens > 0 && tokensUsed >= plan.includedMonthlyTokens) {
    return {
      allowed: false,
      reason: `Monthly plan token quota reached (${tokensUsed.toLocaleString("en-IN")} / ${plan.includedMonthlyTokens.toLocaleString("en-IN")}).`,
    };
  }
  if (plan.includedMonthlyMessages > 0 && msgCount >= plan.includedMonthlyMessages) {
    return {
      allowed: false,
      reason: `Monthly plan AI message limit reached (${msgCount} / ${plan.includedMonthlyMessages}).`,
    };
  }
  return { allowed: true };
}

export async function isAiMonthlyBudgetExceeded(shopId: string): Promise<{
  exceeded: boolean;
  monthlyInr: number;
  budgetInr: number;
}> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      aiMonthlyBudgetInr: true,
      aiPauseOnBudgetLimit: true,
    },
  });
  if (!shop || !shop.aiPauseOnBudgetLimit || shop.aiMonthlyBudgetInr <= 0) {
    return { exceeded: false, monthlyInr: 0, budgetInr: shop?.aiMonthlyBudgetInr ?? 0 };
  }
  const agg = await prisma.aiUsageLog.aggregate({
    where: { shopId, createdAt: { gte: getMonthStartDate() } },
    _sum: { estimatedCostInr: true },
  });
  const spent = agg._sum.estimatedCostInr ?? 0;
  return {
    exceeded: spent >= shop.aiMonthlyBudgetInr,
    monthlyInr: Number(spent.toFixed(2)),
    budgetInr: shop.aiMonthlyBudgetInr,
  };
}

/**
 * Evaluates tenant WhatsApp cost controls BEFORE dispatching via official Meta Cloud API:
 * 1) Blocks automated API sends if tenant is in `MANUAL_APP` ("WhatsApp Business App — Manual Mode").
 * 2) Blocks marketing/unnecessary template messages when disabled by owner.
 * 3) Enforces 24h customer-initiated service window when `waSupportWindowOnly` is active.
 * 4) Pauses outbound paid API sends when monthly WhatsApp budget limit is reached.
 */
export async function checkAndRecordWhatsAppDispatchPolicy(params: {
  shopId: string;
  conversationId?: string;
  messageType?: "FREE_FORM_REPLY" | "UTILITY_TEMPLATE" | "MARKETING_TEMPLATE";
  lastInboundAt?: Date | null;
}): Promise<{
  allowed: boolean;
  category: WhatsAppMessageCategory;
  withinServiceWindow: boolean;
  withinFreeQuota: boolean;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  blockReason?: string;
}> {
  const shop = await prisma.shop.findUnique({
    where: { id: params.shopId },
    select: {
      whatsappMessagingMode: true,
      waDisableMarketingMessages: true,
      waDisableUnnecessaryTemplates: true,
      waSupportWindowOnly: true,
      waFreeServiceQuotaMonthly: true,
      waMonthlyBudgetInr: true,
      waPauseOnBudgetLimit: true,
    },
  });

  if (!shop) {
    return {
      allowed: false,
      category: "MANUAL_APP",
      withinServiceWindow: false,
      withinFreeQuota: true,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      blockReason: "Shop not found.",
    };
  }

  const msgType = params.messageType ?? "FREE_FORM_REPLY";
  const lastInboundMs = params.lastInboundAt?.getTime() ?? null;
  const withinServiceWindow =
    lastInboundMs !== null && Date.now() - lastInboundMs <= WINDOW_24H_MS;

  if (shop.whatsappMessagingMode === "MANUAL_APP") {
    const blockReason =
      "WhatsApp is set to 'WhatsApp Business App — Manual Mode'. Automated API replies are disabled to avoid Cloud API charges.";
    await prisma.whatsAppUsageLog.create({
      data: {
        shopId: params.shopId,
        conversationId: params.conversationId ?? null,
        category: "MANUAL_APP",
        withinServiceWindow,
        withinFreeQuota: true,
        estimatedCostUsd: 0,
        estimatedCostInr: 0,
        blockedByPolicy: true,
        blockReason,
      },
    });
    return {
      allowed: false,
      category: "MANUAL_APP",
      withinServiceWindow,
      withinFreeQuota: true,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      blockReason,
    };
  }

  if (msgType === "MARKETING_TEMPLATE" && shop.waDisableMarketingMessages) {
    const blockReason =
      "Marketing WhatsApp templates are disabled in WhatsApp Cost Controls.";
    await prisma.whatsAppUsageLog.create({
      data: {
        shopId: params.shopId,
        conversationId: params.conversationId ?? null,
        category: "MARKETING_TEMPLATE",
        withinServiceWindow,
        withinFreeQuota: false,
        estimatedCostUsd: 0,
        estimatedCostInr: 0,
        blockedByPolicy: true,
        blockReason,
      },
    });
    return {
      allowed: false,
      category: "MARKETING_TEMPLATE",
      withinServiceWindow,
      withinFreeQuota: false,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      blockReason,
    };
  }

  if (msgType === "UTILITY_TEMPLATE" && shop.waDisableUnnecessaryTemplates) {
    const blockReason =
      "Optional utility templates are disabled in WhatsApp Cost Controls.";
    await prisma.whatsAppUsageLog.create({
      data: {
        shopId: params.shopId,
        conversationId: params.conversationId ?? null,
        category: "UTILITY_TEMPLATE",
        withinServiceWindow,
        withinFreeQuota: false,
        estimatedCostUsd: 0,
        estimatedCostInr: 0,
        blockedByPolicy: true,
        blockReason,
      },
    });
    return {
      allowed: false,
      category: "UTILITY_TEMPLATE",
      withinServiceWindow,
      withinFreeQuota: false,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      blockReason,
    };
  }

  if (shop.waSupportWindowOnly && msgType === "FREE_FORM_REPLY" && !withinServiceWindow) {
    const blockReason =
      "Outside the 24-hour customer service window and Support-Window-Only restriction is enabled.";
    await prisma.whatsAppUsageLog.create({
      data: {
        shopId: params.shopId,
        conversationId: params.conversationId ?? null,
        category: "UTILITY_TEMPLATE",
        withinServiceWindow: false,
        withinFreeQuota: false,
        estimatedCostUsd: 0,
        estimatedCostInr: 0,
        blockedByPolicy: true,
        blockReason,
      },
    });
    return {
      allowed: false,
      category: "UTILITY_TEMPLATE",
      withinServiceWindow: false,
      withinFreeQuota: false,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      blockReason,
    };
  }

  const monthStart = getMonthStartDate();
  const [monthlyServiceCount, monthlyAgg] = await Promise.all([
    prisma.whatsAppUsageLog.count({
      where: {
        shopId: params.shopId,
        blockedByPolicy: false,
        category: { in: ["SERVICE_FREE_WINDOW", "SERVICE_PAID"] },
        createdAt: { gte: monthStart },
      },
    }),
    prisma.whatsAppUsageLog.aggregate({
      where: {
        shopId: params.shopId,
        blockedByPolicy: false,
        createdAt: { gte: monthStart },
      },
      _sum: { estimatedCostInr: true },
    }),
  ]);

  const withinFreeQuota =
    monthlyServiceCount < Math.max(0, shop.waFreeServiceQuotaMonthly ?? 1000);
  let category: WhatsAppMessageCategory =
    msgType === "MARKETING_TEMPLATE"
      ? "MARKETING_TEMPLATE"
      : msgType === "UTILITY_TEMPLATE"
        ? "UTILITY_TEMPLATE"
        : withinServiceWindow && withinFreeQuota
          ? "SERVICE_FREE_WINDOW"
          : "SERVICE_PAID";

  if (!withinServiceWindow && msgType === "FREE_FORM_REPLY") {
    category = "UTILITY_TEMPLATE";
  }

  const usdToInr = Number(process.env.USD_TO_INR_RATE || 85);
  const estUsd = WA_RATE_USD[category];
  const estInr = Number((estUsd * usdToInr).toFixed(4));
  const currentWaSpendInr = monthlyAgg._sum.estimatedCostInr ?? 0;

  if (
    shop.waPauseOnBudgetLimit &&
    shop.waMonthlyBudgetInr > 0 &&
    estInr > 0 &&
    currentWaSpendInr + estInr > shop.waMonthlyBudgetInr
  ) {
    const blockReason = `Monthly WhatsApp messaging budget limit reached (₹${currentWaSpendInr.toFixed(2)} / ₹${shop.waMonthlyBudgetInr.toFixed(2)}).`;
    await prisma.whatsAppUsageLog.create({
      data: {
        shopId: params.shopId,
        conversationId: params.conversationId ?? null,
        category,
        withinServiceWindow,
        withinFreeQuota,
        estimatedCostUsd: 0,
        estimatedCostInr: 0,
        blockedByPolicy: true,
        blockReason,
      },
    });
    return {
      allowed: false,
      category,
      withinServiceWindow,
      withinFreeQuota,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      blockReason,
    };
  }

  return {
    allowed: true,
    category,
    withinServiceWindow,
    withinFreeQuota,
    estimatedCostUsd: estUsd,
    estimatedCostInr: estInr,
  };
}
