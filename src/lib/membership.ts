import type { SaasPlan as PrismaSaasPlan, Shop as PrismaShop } from "@prisma/client";
import { estimateProviderCost, isValidAiProvider } from "@/lib/ai/providers";
import { isTestSubscriptionAllowedForEnv } from "@/lib/envValidation";
import { prisma } from "@/lib/prisma";
import {
  buildTrialIdentityHashes,
  emitSaasNotification,
  ensureSaasCatalogInitialized,
  extractFeaturesAndLimitsFromPlan,
  getPlatformPolicy,
  getPlanByCodeOrId,
} from "@/lib/saasPlans";
import {
  DEFAULT_SAAS_FEATURES,
  DEFAULT_SAAS_LIMITS,
  serializeMembershipTransaction,
} from "@/lib/serializers";
import { getPlanAmountForCurrency, getSubscriptionPlan } from "@/lib/subscriptions";
import type {
  AiConfigMode,
  AiUsageSummaryView,
  MembershipEntitlementView,
  MembershipStatus,
  SaasPlanFeatures,
  SaasPlanLimits,
  SaasPlatformPolicyView,
} from "@/types/database";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
export const MEMBERSHIP_GRACE_DAYS = 3;

export function isTestSubscriptionModeAllowed(): boolean {
  return isTestSubscriptionAllowedForEnv();
}

function buildFeaturesForLegacyTier(tier?: string | null): {
  features: SaasPlanFeatures;
  limits: SaasPlanLimits;
} {
  const legacy = getSubscriptionPlan(tier);
  if (legacy.id === "STARTER") {
    return {
      features: {
        ...DEFAULT_SAAS_FEATURES,
        aiAssistant: false,
        aiProviderSelection: false,
        byokAllowed: false,
        advancedAnalytics: false,
        prioritySupport: false,
      },
      limits: {
        ...DEFAULT_SAAS_LIMITS,
        maxProducts: 100,
        maxMonthlyAiMessages: 0,
        maxMonthlyAiTokens: 0,
        maxStaffUsers: 2,
      },
    };
  }
  if (legacy.id === "ENTERPRISE") {
    return {
      features: { ...DEFAULT_SAAS_FEATURES, prioritySupport: true },
      limits: {
        maxProducts: -1,
        maxMonthlyAiMessages: 15000,
        maxMonthlyAiTokens: 5000000,
        maxWhatsAppAccounts: 5,
        maxInstagramAccounts: 5,
        maxStaffUsers: 100,
        maxMonthlyOrders: -1,
        maxStorageMb: 10240,
      },
    };
  }
  return {
    features: { ...DEFAULT_SAAS_FEATURES },
    limits: { ...DEFAULT_SAAS_LIMITS },
  };
}

export function evaluateShopAiEntitlement(
  shop: Pick<
    PrismaShop,
    | "id"
    | "planTier"
    | "activePlanCode"
    | "lockedPriceInr"
    | "membershipStatus"
    | "membershipPaidAt"
    | "membershipExpiresAt"
    | "membershipGraceEndsAt"
    | "membershipCancelledAt"
    | "trialUsed"
    | "trialStartedAt"
    | "trialExpiresAt"
    | "trialRevoked"
    | "aiEntitlementActive"
    | "aiAutomationEnabled"
    | "isActive"
  >,
  dbPlan?: PrismaSaasPlan | null,
  policy?: SaasPlatformPolicyView
): MembershipEntitlementView {
  const legacyPlan = getSubscriptionPlan(dbPlan?.tierKey || shop.planTier);
  const { features, limits } = dbPlan
    ? extractFeaturesAndLimitsFromPlan(dbPlan)
    : buildFeaturesForLegacyTier(shop.planTier);

  const graceDays = policy?.graceDays ?? MEMBERSHIP_GRACE_DAYS;
  const now = Date.now();
  const status = (shop.membershipStatus as MembershipStatus) || "PENDING_PAYMENT";
  const expiresMs =
    status === "TRIALING"
      ? shop.trialExpiresAt?.getTime() ?? shop.membershipExpiresAt?.getTime() ?? null
      : shop.membershipExpiresAt?.getTime() ?? null;
  const graceMs =
    status === "TRIALING"
      ? expiresMs // Free trials expire cleanly without automatic paid conversion or extension
      : shop.membershipGraceEndsAt?.getTime() ??
        (expiresMs !== null ? expiresMs + graceDays * DAY_MS : null);

  let effectiveStatus: MembershipStatus = status;
  if (
    (status === "ACTIVE" || status === "PAST_DUE_GRACE" || status === "TRIALING") &&
    expiresMs !== null &&
    expiresMs <= now
  ) {
    if (status !== "TRIALING" && graceMs !== null && graceMs > now) {
      effectiveStatus = "PAST_DUE_GRACE";
    } else {
      effectiveStatus = "EXPIRED";
    }
  }

  const inGracePeriod = effectiveStatus === "PAST_DUE_GRACE";
  const isTrialing = effectiveStatus === "TRIALING";
  const isPaidOrTrialValid =
    effectiveStatus === "ACTIVE" ||
    effectiveStatus === "TRIALING" ||
    effectiveStatus === "PAST_DUE_GRACE";

  const aiAllowedByGrace = !inGracePeriod || !(policy?.gracePauseAi ?? true);
  const planIncludesAi = dbPlan
    ? features.aiAssistant
    : legacyPlan.aiAutomationIncluded;

  const entitledForAi = Boolean(
    shop.isActive &&
      planIncludesAi &&
      shop.aiEntitlementActive &&
      isPaidOrTrialValid &&
      aiAllowedByGrace
  );

  const manualInboxAllowed = Boolean(
    shop.isActive &&
      (legacyPlan.manualInboxIncluded || features.whatsappIntegration || features.instagramIntegration)
  );
  const canTriggerAutoReply = Boolean(entitledForAi && shop.aiAutomationEnabled);

  let trialDaysRemaining = 0;
  let trialHoursRemaining = 0;
  if (isTrialing && expiresMs && expiresMs > now) {
    const diffMs = expiresMs - now;
    trialHoursRemaining = Math.max(0, Math.ceil(diffMs / HOUR_MS));
    trialDaysRemaining = Math.max(0, Math.ceil(diffMs / DAY_MS));
  }

  const restrictedReasons: string[] = [];
  if (effectiveStatus === "SUSPENDED") {
    restrictedReasons.push("Account subscription suspended by Super Admin.");
  } else if (effectiveStatus === "EXPIRED" || effectiveStatus === "CANCELLED") {
    restrictedReasons.push(
      "Subscription expired or cancelled. Existing data is safely preserved; renew to restore automated workflows."
    );
  } else if (inGracePeriod) {
    if (policy?.gracePauseAi ?? true) {
      restrictedReasons.push("Grace period: AI automation paused until renewal.");
    }
    if (policy?.gracePauseChannels) {
      restrictedReasons.push("Grace period: WhatsApp/Instagram channel automation paused.");
    }
    if (!(policy?.graceAllowNewOrders ?? true)) {
      restrictedReasons.push("Grace period: New storefront/order intake paused.");
    }
    if (!(policy?.graceAllowPos ?? true)) {
      restrictedReasons.push("Grace period: POS register paused.");
    }
  }

  let reason: string | undefined;
  if (!shop.isActive) {
    reason = "Bakery account is inactive.";
  } else if (effectiveStatus === "SUSPENDED") {
    reason = "Subscription is suspended by platform administrator.";
  } else if (!planIncludesAi) {
    reason = `Plan "${dbPlan?.name || legacyPlan.name}" does not include automated AI replies. Upgrade to unlock AI automation.`;
  } else if (effectiveStatus === "CANCELLED") {
    reason =
      "Membership was cancelled. Automated AI replies are stopped; renew membership to re-enable.";
  } else if (effectiveStatus === "EXPIRED") {
    reason =
      shop.trialUsed && !shop.membershipPaidAt
        ? "3-day Free Trial expired. Subscribe to a plan to restore AI & full features."
        : "Membership and grace period expired. Automated AI replies are stopped until renewal.";
  } else if (inGracePeriod && !aiAllowedByGrace) {
    reason = "Grace period active — automated AI is paused pending renewal payment.";
  } else if (
    effectiveStatus === "PENDING_PAYMENT" ||
    !shop.aiEntitlementActive
  ) {
    reason =
      "Membership payment or free trial activation is required before enabling AI automation.";
  } else if (!shop.aiAutomationEnabled) {
    reason = "Membership is active, and owner has AI Automation switched OFF.";
  }

  return {
    planId: dbPlan?.tierKey || legacyPlan.id,
    planCode: dbPlan?.code || shop.activePlanCode || legacyPlan.id,
    planName: dbPlan?.name || legacyPlan.name,
    membershipStatus: effectiveStatus,
    planEligibleForAi: planIncludesAi,
    manualInboxAllowed,
    entitledForAi,
    canTriggerAutoReply,
    inGracePeriod,
    isTrialing,
    trialEligible: !shop.trialUsed && !shop.trialRevoked,
    trialDaysRemaining,
    trialHoursRemaining,
    lockedPriceInr: shop.lockedPriceInr ?? undefined,
    features,
    limits,
    restrictedReasons,
    reason,
    paidAt: shop.membershipPaidAt?.toISOString(),
    expiresAt:
      status === "TRIALING"
        ? shop.trialExpiresAt?.toISOString() ?? shop.membershipExpiresAt?.toISOString()
        : shop.membershipExpiresAt?.toISOString(),
    graceEndsAt: shop.membershipGraceEndsAt?.toISOString(),
    cancelledAt: shop.membershipCancelledAt?.toISOString(),
    testModeAllowed: isTestSubscriptionModeAllowed(),
  };
}

/**
 * Authoritative backend check used before executing automated AI replies or gated features.
 * Automatically persists EXPIRED / PAST_DUE_GRACE transitions and dispatches expiry alerts.
 */
export async function checkBackendAiEntitlement(
  shopId: string
): Promise<MembershipEntitlementView & { shop: PrismaShop | null }> {
  await ensureSaasCatalogInitialized();
  const [shop, policy] = await Promise.all([
    prisma.shop.findUnique({ where: { id: shopId } }),
    getPlatformPolicy(),
  ]);
  if (!shop) {
    return {
      shop: null,
      planId: "STARTER",
      planName: "Starter Bakery",
      membershipStatus: "EXPIRED",
      planEligibleForAi: false,
      manualInboxAllowed: false,
      entitledForAi: false,
      canTriggerAutoReply: false,
      inGracePeriod: false,
      reason: "Shop not found.",
      testModeAllowed: isTestSubscriptionModeAllowed(),
    };
  }

  const dbPlan = shop.activePlanCode
    ? await getPlanByCodeOrId(shop.activePlanCode)
    : null;
  const evalRes = evaluateShopAiEntitlement(shop, dbPlan, policy);

  // Configurable Trial Expiring Soon reminders (e.g. 24h, 6h)
  if (
    evalRes.membershipStatus === "TRIALING" &&
    shop.trialExpiresAt &&
    evalRes.trialHoursRemaining !== undefined
  ) {
    const reminderHours = policy.trialReminderHoursCsv
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);

    for (const h of reminderHours) {
      if (evalRes.trialHoursRemaining <= h) {
        await emitSaasNotification({
          shopId: shop.id,
          eventKey: "TRIAL_EXPIRING_SOON",
          dedupeHours: Math.max(4, h - 1),
          vars: {
            expiresAt: shop.trialExpiresAt.toISOString().slice(0, 16).replace("T", " "),
            hoursLeft: String(evalRes.trialHoursRemaining),
          },
        }).catch(() => {});
        break;
      }
    }
  }

  if (
    evalRes.membershipStatus === "EXPIRED" &&
    shop.membershipStatus !== "EXPIRED"
  ) {
    const wasTrial = shop.membershipStatus === "TRIALING";
    const updated = await prisma.shop.update({
      where: { id: shop.id },
      data: {
        membershipStatus: "EXPIRED",
        aiEntitlementActive: false,
        aiAutomationEnabled: false,
      },
    });
    await emitSaasNotification({
      shopId: shop.id,
      eventKey: wasTrial ? "TRIAL_EXPIRED" : "SUBSCRIPTION_EXPIRED",
      dedupeHours: 24,
    }).catch(() => {});
    return { ...evalRes, shop: updated };
  }

  if (
    evalRes.membershipStatus === "PAST_DUE_GRACE" &&
    shop.membershipStatus === "ACTIVE"
  ) {
    const updated = await prisma.shop.update({
      where: { id: shop.id },
      data: { membershipStatus: "PAST_DUE_GRACE" },
    });
    await emitSaasNotification({
      shopId: shop.id,
      eventKey: "SUBSCRIPTION_EXPIRING_SOON",
      dedupeHours: 24,
      vars: {
        planName: evalRes.planName,
        expiresAt:
          shop.membershipExpiresAt?.toISOString().slice(0, 10) || "Soon",
      },
    }).catch(() => {});
    return { ...evalRes, shop: updated };
  }

  return { ...evalRes, shop };
}

/**
 * Authoritative backend feature & quota gate for products, staff, orders, POS, website, etc.
 * Preserves full access ONLY when plan includes feature & subscription status allows it.
 */
export async function checkBackendFeatureAccess(
  shopId: string,
  feature: keyof SaasPlanFeatures
): Promise<{
  allowed: boolean;
  reason?: string;
  upgradeRequired?: boolean;
  entitlement: MembershipEntitlementView;
}> {
  const ent = await checkBackendAiEntitlement(shopId);
  const policy = await getPlatformPolicy();
  const status = ent.membershipStatus;

  if (status === "SUSPENDED") {
    return {
      allowed: false,
      upgradeRequired: false,
      reason: "Bakery subscription is suspended. Contact platform administrator.",
      entitlement: ent,
    };
  }

  // Expired / Cancelled subscriptions restrict new operational mutations while preserving existing data & invoice viewing
  if (status === "EXPIRED" || status === "CANCELLED") {
    return {
      allowed: false,
      upgradeRequired: true,
      reason: `Subscription ${status.toLowerCase()}. Please activate a plan in Subscription to use ${feature}.`,
      entitlement: ent,
    };
  }

  if (status === "PAST_DUE_GRACE") {
    if (feature === "posBilling" && !policy.graceAllowPos) {
      return {
        allowed: false,
        upgradeRequired: true,
        reason: "Grace period policy restricts POS billing until renewal payment completes.",
        entitlement: ent,
      };
    }
    if (feature === "orderManagement" && !policy.graceAllowNewOrders) {
      return {
        allowed: false,
        upgradeRequired: true,
        reason: "Grace period policy pauses new order intake until renewal.",
        entitlement: ent,
      };
    }
    if (
      (feature === "whatsappIntegration" || feature === "instagramIntegration") &&
      policy.gracePauseChannels
    ) {
      return {
        allowed: false,
        upgradeRequired: true,
        reason: "Grace period policy pauses messaging channel sends until renewal.",
        entitlement: ent,
      };
    }
  }

  // If shop explicitly uses Phase 8 DB plan or feature map, verify inclusion
  if (ent.features && ent.features[feature] === false) {
    return {
      allowed: false,
      upgradeRequired: true,
      reason: `Current plan (${ent.planName}) does not include ${feature}. Upgrade your plan to unlock it.`,
      entitlement: ent,
    };
  }

  return { allowed: true, entitlement: ent };
}

export async function checkBackendUsageLimit(
  shopId: string,
  kind: "PRODUCTS" | "STAFF" | "ORDERS_MONTHLY"
): Promise<{
  allowed: boolean;
  current: number;
  limit: number;
  reason?: string;
}> {
  const ent = await checkBackendAiEntitlement(shopId);
  const limits = ent.limits || DEFAULT_SAAS_LIMITS;

  if (kind === "PRODUCTS") {
    const limit = limits.maxProducts;
    if (limit < 0) return { allowed: true, current: 0, limit };
    const current = await prisma.product.count({ where: { shopId } });
    if (current >= limit) {
      return {
        allowed: false,
        current,
        limit,
        reason: `Plan limit reached: maximum ${limit} products allowed on ${ent.planName}. Upgrade to add more.`,
      };
    }
    return { allowed: true, current, limit };
  }

  if (kind === "STAFF") {
    const limit = limits.maxStaffUsers;
    if (limit < 0) return { allowed: true, current: 0, limit };
    const current = await prisma.userShopMembership.count({ where: { shopId } });
    if (current >= limit) {
      return {
        allowed: false,
        current,
        limit,
        reason: `Plan limit reached: maximum ${limit} team users allowed on ${ent.planName}. Upgrade to invite more staff.`,
      };
    }
    return { allowed: true, current, limit };
  }

  const limit = limits.maxMonthlyOrders;
  if (limit < 0) return { allowed: true, current: 0, limit };
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);
  const current = await prisma.order.count({
    where: { shopId, createdAt: { gte: startOfMonth } },
  });
  if (current >= limit) {
    return {
      allowed: false,
      current,
      limit,
      reason: `Monthly order limit reached (${current}/${limit}) for ${ent.planName}. Upgrade to accept additional orders.`,
    };
  }
  return { allowed: true, current, limit };
}

export async function activateFreeTrialForShop(params: {
  shopId: string;
  userEmail?: string | null;
  actorUserId?: string;
  actorName?: string;
  bypassEligibility?: boolean;
}) {
  await ensureSaasCatalogInitialized();
  const [shop, trialPlan] = await Promise.all([
    prisma.shop.findUnique({ where: { id: params.shopId } }),
    prisma.saasPlan.findUnique({ where: { code: "FREE_TRIAL" } }),
  ]);
  if (!shop) throw new Error("Bakery tenant not found.");
  if (!trialPlan || !trialPlan.isEnabled || trialPlan.isArchived) {
    throw new Error("Free Trial plan is currently disabled by Super Admin.");
  }

  const hashes = buildTrialIdentityHashes({
    email: shop.email,
    phone: shop.phone,
    userEmail: params.userEmail,
  });

  if (!params.bypassEligibility) {
    if (shop.trialUsed || shop.trialRevoked) {
      throw new Error(
        "This bakery has already used or forfeited its 3-day Free Trial."
      );
    }
    const existingPaid = await prisma.membershipTransaction.count({
      where: { shopId: shop.id, status: "PAID", amount: { gt: 0 } },
    });
    if (existingPaid > 0) {
      throw new Error("Free Trial is available only before purchasing a paid plan.");
    }
    if (hashes.length > 0) {
      const abuseHit = await prisma.trialIdentityRecord.findFirst({
        where: { identityHash: { in: hashes } },
      });
      if (abuseHit) {
        throw new Error(
          "Free Trial already claimed under matching owner email or phone identity."
        );
      }
    }
  }

  const durationDays = Math.max(1, trialPlan.durationDays || 3);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationDays * DAY_MS);
  const { features } = extractFeaturesAndLimitsFromPlan(trialPlan);

  const res = await prisma.$transaction(async (tx) => {
    const updatedShop = await tx.shop.update({
      where: { id: shop.id },
      data: {
        planTier: trialPlan.tierKey || "PRO_SAAS",
        activePlanId: trialPlan.id,
        activePlanCode: trialPlan.code,
        lockedPriceInr: 0,
        lockedDurationDays: durationDays,
        membershipStatus: "TRIALING",
        membershipExpiresAt: expiresAt,
        membershipGraceEndsAt: expiresAt,
        membershipCancelledAt: null,
        trialUsed: true,
        trialStartedAt: now,
        trialExpiresAt: expiresAt,
        trialRevoked: false,
        autoRenewEnabled: false, // NEVER auto-convert trial to paid without consent
        aiEntitlementActive: features.aiAssistant,
      },
    });

    for (const h of hashes) {
      await tx.trialIdentityRecord.upsert({
        where: { identityHash: h },
        update: {},
        create: { identityHash: h, firstShopId: shop.id },
      });
    }

    await tx.saasSubscriptionAudit.create({
      data: {
        shopId: shop.id,
        actorUserId: params.actorUserId ?? null,
        actorName: params.actorName || "Bakery Owner",
        action: params.bypassEligibility ? "TRIAL_GRANTED" : "TRIAL_STARTED",
        reason: `${durationDays}-day free trial activated (₹0)`,
        previousValue: shop.membershipStatus,
        newValue: `TRIALING until ${expiresAt.toISOString().slice(0, 10)}`,
      },
    });

    return updatedShop;
  });

  await emitSaasNotification({
    shopId: shop.id,
    eventKey: "FREE_TRIAL_STARTED",
    vars: {
      expiresAt: expiresAt.toISOString().slice(0, 16).replace("T", " "),
    },
  }).catch(() => {});

  return res;
}

export async function activateShopMembership(params: {
  shopId: string;
  planTier: string;
  planCode?: string;
  paymentMethod: "STRIPE" | "RAZORPAY" | "TEST_MODE" | "MANUAL" | "FREE_TRIAL";
  gateway?: "RAZORPAY" | "STRIPE" | "MANUAL" | "FREE_TRIAL";
  providerReference?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewaySignature?: string;
  periodDays?: number;
  amountInrOverride?: number;
  agreedUnitPriceInr?: number;
  discountAmount?: number;
  upgradeCreditInr?: number;
  taxAmount?: number;
  couponCode?: string;
  isRenewal?: boolean;
  notes?: string;
  existingTxId?: string;
}) {
  await ensureSaasCatalogInitialized();
  const [shop, policy] = await Promise.all([
    prisma.shop.findUnique({ where: { id: params.shopId } }),
    getPlatformPolicy(),
  ]);
  if (!shop) {
    throw new Error("Bakery tenant not found.");
  }

  const dbPlan = await getPlanByCodeOrId(params.planCode || params.planTier);
  const legacyPlan = getSubscriptionPlan(dbPlan?.tierKey || params.planTier);
  const effectivePlanPrice = dbPlan
    ? dbPlan.priceInr
    : getPlanAmountForCurrency(legacyPlan, shop.currency || "INR");

  const unitPrice =
    params.agreedUnitPriceInr !== undefined
      ? params.agreedUnitPriceInr
      : effectivePlanPrice ?? getPlanAmountForCurrency(legacyPlan, shop.currency || "INR");

  const finalAmount =
    params.amountInrOverride !== undefined
      ? params.amountInrOverride
      : Math.max(0, unitPrice - (params.discountAmount ?? 0) - (params.upgradeCreditInr ?? 0));

  const now = new Date();
  const days = params.periodDays ?? dbPlan?.durationDays ?? 30;
  // On renewal while still active, stack remaining days cleanly so paid time is never lost!
  const baseStart =
    params.isRenewal &&
    shop.membershipExpiresAt &&
    shop.membershipExpiresAt.getTime() > now.getTime()
      ? shop.membershipExpiresAt
      : now;
  const expiresAt = new Date(baseStart.getTime() + days * DAY_MS);
  const graceEndsAt = new Date(
    expiresAt.getTime() + (policy.graceDays ?? MEMBERSHIP_GRACE_DAYS) * DAY_MS
  );

  const { features } = dbPlan
    ? extractFeaturesAndLimitsFromPlan(dbPlan)
    : buildFeaturesForLegacyTier(legacyPlan.id);

  const invoiceNumber = `SAAS-${now.getFullYear()}-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;

  const out = await prisma.$transaction(async (tx) => {
    const updatedShop = await tx.shop.update({
      where: { id: shop.id },
      data: {
        planTier: dbPlan?.tierKey || legacyPlan.id,
        activePlanId: dbPlan?.id ?? shop.activePlanId,
        activePlanCode: dbPlan?.code ?? shop.activePlanCode ?? legacyPlan.id,
        // Snapshot the agreed unit price cleanly on the bakery's active subscription
        lockedPriceInr: unitPrice,
        lockedDurationDays: days,
        membershipStatus: "ACTIVE",
        membershipPaidAt: now,
        membershipExpiresAt: expiresAt,
        membershipGraceEndsAt: graceEndsAt,
        membershipCancelledAt: null,
        pendingPlanCode: null,
        scheduledChangeAt: null,
        membershipPaymentRef: params.providerReference || `mem_${Date.now()}`,
        aiEntitlementActive: features.aiAssistant,
        ...(features.aiAssistant ? {} : { aiAutomationEnabled: false }),
      },
    });

    const txData = {
      shopId: shop.id,
      planTier: dbPlan?.code || legacyPlan.id,
      planId: dbPlan?.id ?? null,
      planCode: dbPlan?.code ?? legacyPlan.id,
      planNameSnapshot: dbPlan?.name || legacyPlan.name,
      durationDays: days,
      agreedUnitPrice: unitPrice,
      discountAmount: params.discountAmount ?? 0,
      upgradeCreditInr: params.upgradeCreditInr ?? 0,
      taxAmount: params.taxAmount ?? 0,
      amount: finalAmount,
      currency: shop.currency || "INR",
      status: "PAID",
      gateway: params.gateway || params.paymentMethod,
      paymentMethod: params.paymentMethod,
      providerReference:
        params.gatewayPaymentId ||
        params.providerReference ||
        `mem_${Date.now()}`,
      gatewayOrderId: params.gatewayOrderId ?? null,
      gatewayPaymentId: params.gatewayPaymentId ?? null,
      gatewaySignature: params.gatewaySignature ?? null,
      couponCode: params.couponCode ?? null,
      invoiceNumber,
      isRenewal: Boolean(params.isRenewal),
      notes: params.notes ?? null,
      periodStart: now,
      periodEnd: expiresAt,
    };

    const txRecord = params.existingTxId
      ? await tx.membershipTransaction.update({
          where: { id: params.existingTxId },
          data: txData,
        })
      : await tx.membershipTransaction.create({ data: txData });

    if (params.couponCode) {
      const coupon = await tx.saasCoupon.findUnique({
        where: { code: params.couponCode },
      });
      if (coupon) {
        await tx.saasCoupon.update({
          where: { id: coupon.id },
          data: { usedCount: { increment: 1 } },
        });
        await tx.saasCouponRedemption.create({
          data: {
            couponId: coupon.id,
            shopId: shop.id,
            transactionId: txRecord.id,
            discountInr: params.discountAmount ?? 0,
          },
        });
      }
    }

    return { shop: updatedShop, transaction: txRecord };
  });

  await emitSaasNotification({
    shopId: shop.id,
    eventKey: params.isRenewal
      ? "SUBSCRIPTION_RENEWED"
      : params.upgradeCreditInr
        ? "UPGRADE_CONFIRMED"
        : "SUBSCRIPTION_ACTIVATED",
    vars: {
      planName: dbPlan?.name || legacyPlan.name,
      expiresAt: expiresAt.toISOString().slice(0, 10),
      amount: `₹${finalAmount}`,
      credit: `₹${params.upgradeCreditInr ?? 0}`,
      invoiceNumber: out.transaction.invoiceNumber || out.transaction.id,
    },
  }).catch(() => {});

  return out;
}

export async function cancelShopMembership(shopId: string) {
  const now = new Date();
  const res = await prisma.shop.update({
    where: { id: shopId },
    data: {
      membershipStatus: "CANCELLED",
      membershipCancelledAt: now,
      autoRenewEnabled: false,
      renewalMandateStatus: "CANCELLED",
      aiEntitlementActive: false,
      aiAutomationEnabled: false,
    },
  });
  await emitSaasNotification({
    shopId,
    eventKey: "SUBSCRIPTION_CANCELLED",
  }).catch(() => {});
  return res;
}

export async function recordAiUsage(params: {
  shopId: string;
  channel: "WHATSAPP" | "INSTAGRAM" | "TEST_SANDBOX";
  configMode?: AiConfigMode;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  blockedByEntitlement?: boolean;
  status?:
    | "SUCCESS"
    | "BLOCKED_ENTITLEMENT"
    | "BLOCKED_BUDGET"
    | "BLOCKED_RATE_LIMIT"
    | "PROVIDER_ERROR";
  errorMessage?: string;
  conversationId?: string;
}) {
  const providerId = isValidAiProvider(params.provider)
    ? params.provider
    : "openai";
  const { estimatedCostUsd: costUsd, estimatedCostInr: costInr } =
    params.provider === "system"
      ? { estimatedCostUsd: 0, estimatedCostInr: 0 }
      : estimateProviderCost({
          provider: providerId,
          model: params.model,
          inputTokens: params.inputTokens,
          outputTokens: params.outputTokens,
        });

  return prisma.aiUsageLog.create({
    data: {
      shopId: params.shopId,
      channel: params.channel,
      configMode: params.configMode || "PLATFORM_MANAGED",
      model: params.model,
      provider: params.provider,
      inputTokens: Math.max(0, Math.round(params.inputTokens)),
      outputTokens: Math.max(0, Math.round(params.outputTokens)),
      totalTokens: Math.max(
        0,
        Math.round(params.inputTokens + params.outputTokens)
      ),
      estimatedCostUsd: costUsd,
      estimatedCostInr: costInr,
      blockedByEntitlement: Boolean(params.blockedByEntitlement),
      status:
        params.status ||
        (params.blockedByEntitlement ? "BLOCKED_ENTITLEMENT" : "SUCCESS"),
      errorMessage: params.errorMessage?.slice(0, 240) ?? null,
      conversationId: params.conversationId ?? null,
    },
  });
}

export async function getMembershipUsageSummary(shopId: string): Promise<{
  transactions: ReturnType<typeof serializeMembershipTransaction>[];
  usage: AiUsageSummaryView;
}> {
  const [txRows, usageRows] = await Promise.all([
    prisma.membershipTransaction.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.aiUsageLog.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
  ]);

  const byChannelMap = new Map<
    string,
    { channel: string; requests: number; tokens: number; costInr: number }
  >();
  const byProviderMap = new Map<
    string,
    { provider: string; requests: number; tokens: number; costInr: number }
  >();

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalTokens = 0;
  let estimatedCostUsd = 0;
  let estimatedCostInr = 0;
  let blockedByEntitlementCount = 0;
  let blockedByBudgetCount = 0;
  let blockedByRateLimitCount = 0;
  let providerErrorCount = 0;

  for (const row of usageRows) {
    totalInputTokens += row.inputTokens;
    totalOutputTokens += row.outputTokens;
    totalTokens += row.totalTokens;
    estimatedCostUsd += row.estimatedCostUsd;
    estimatedCostInr += row.estimatedCostInr;
    if (row.blockedByEntitlement || row.status === "BLOCKED_ENTITLEMENT") {
      blockedByEntitlementCount += 1;
    }
    if (row.status === "BLOCKED_BUDGET") blockedByBudgetCount += 1;
    if (row.status === "BLOCKED_RATE_LIMIT") blockedByRateLimitCount += 1;
    if (row.status === "PROVIDER_ERROR") providerErrorCount += 1;

    const existing = byChannelMap.get(row.channel) ?? {
      channel: row.channel,
      requests: 0,
      tokens: 0,
      costInr: 0,
    };
    existing.requests += 1;
    existing.tokens += row.totalTokens;
    existing.costInr = Number((existing.costInr + row.estimatedCostInr).toFixed(4));
    byChannelMap.set(row.channel, existing);

    if (row.provider && row.provider !== "system") {
      const pEntry = byProviderMap.get(row.provider) ?? {
        provider: row.provider,
        requests: 0,
        tokens: 0,
        costInr: 0,
      };
      pEntry.requests += 1;
      pEntry.tokens += row.totalTokens;
      pEntry.costInr = Number((pEntry.costInr + row.estimatedCostInr).toFixed(4));
      byProviderMap.set(row.provider, pEntry);
    }
  }

  return {
    transactions: txRows.map(serializeMembershipTransaction),
    usage: {
      totalRequests: usageRows.length,
      totalInputTokens,
      totalOutputTokens,
      totalTokens,
      estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
      estimatedCostInr: Number(estimatedCostInr.toFixed(2)),
      blockedByEntitlementCount,
      blockedByBudgetCount,
      blockedByRateLimitCount,
      providerErrorCount,
      byChannel: Array.from(byChannelMap.values()),
      byProvider: Array.from(byProviderMap.values()),
    },
  };
}
