import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_SAAS_FEATURES,
  computeEffectivePlanPrice,
  parseSaasFeaturesJson,
  parseSaasLimitsJson,
  serializeSaasNotificationTemplate,
  serializeSaasPlan,
  serializeSaasPlatformPolicy,
} from "@/lib/serializers";
import type {
  SaasCouponView,
  SaasPlanFeatures,
  SaasPlanLimits,
  SaasPlanView,
  SaasPlatformPolicyView,
} from "@/types/database";

const DEFAULT_NOTIFICATION_TEMPLATES = [
  {
    eventKey: "FREE_TRIAL_STARTED",
    title: "3-Day Free Trial Activated",
    body: "Welcome {{shopName}}! Your 3-day free trial is active until {{expiresAt}}.",
  },
  {
    eventKey: "TRIAL_EXPIRING_SOON",
    title: "Free Trial Expiring Soon",
    body: "Reminder for {{shopName}}: your 3-day free trial ends on {{expiresAt}} ({{hoursLeft}}h left). Choose a plan to continue uninterrupted.",
  },
  {
    eventKey: "TRIAL_EXPIRED",
    title: "Free Trial Expired",
    body: "Your 3-day free trial for {{shopName}} has ended. Select a subscription plan to reactivate AI & premium features.",
  },
  {
    eventKey: "PAYMENT_SUCCESS",
    title: "Subscription Payment Successful",
    body: "Received {{amount}} via {{gateway}} for {{planName}} (Invoice {{invoiceNumber}}).",
  },
  {
    eventKey: "PAYMENT_FAILED",
    title: "Subscription Payment Failed",
    body: "Payment of {{amount}} for {{planName}} failed ({{reason}}). Please retry with another UPI/Card/NetBanking method.",
  },
  {
    eventKey: "SUBSCRIPTION_ACTIVATED",
    title: "Subscription Activated",
    body: "{{shopName}} is now active on {{planName}} until {{expiresAt}}.",
  },
  {
    eventKey: "SUBSCRIPTION_RENEWED",
    title: "Subscription Renewed",
    body: "{{shopName}} renewed {{planName}} cleanly. Next expiry: {{expiresAt}}.",
  },
  {
    eventKey: "SUBSCRIPTION_CANCELLED",
    title: "Subscription Cancelled",
    body: "Auto-renewal / subscription cancelled for {{shopName}}. Business data remains safely preserved.",
  },
  {
    eventKey: "SUBSCRIPTION_EXPIRING_SOON",
    title: "Subscription Renewal Reminder",
    body: "{{shopName}} plan {{planName}} expires on {{expiresAt}}. Renew early to avoid grace-period restrictions.",
  },
  {
    eventKey: "SUBSCRIPTION_EXPIRED",
    title: "Subscription Expired",
    body: "{{shopName}} membership expired after grace period. All bakery data is preserved; renew anytime.",
  },
  {
    eventKey: "UPGRADE_CONFIRMED",
    title: "Plan Upgrade / Change Confirmed",
    body: "{{shopName}} moved to {{planName}} (Credit applied: {{credit}}).",
  },
];

let initPromise: Promise<void> | null = null;

/**
 * Ensures the DB catalog holds the canonical Phase 8 plans (Free Trial ₹0 + 3 days,
 * plus unpriced Monthly/Quarterly/Half-Yearly/Yearly/Lifetime/Enterprise placeholders
 * controlled by Super Admin — never hardcoding paid prices).
 */
export async function ensureSaasCatalogInitialized(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await prisma.saasPlatformPolicy.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    });

    const proFeatures: SaasPlanFeatures = { ...DEFAULT_SAAS_FEATURES };
    const starterFeatures: SaasPlanFeatures = {
      ...DEFAULT_SAAS_FEATURES,
      aiAssistant: false,
      aiProviderSelection: false,
      byokAllowed: false,
      advancedAnalytics: false,
      prioritySupport: false,
    };
    const enterpriseFeatures: SaasPlanFeatures = {
      ...DEFAULT_SAAS_FEATURES,
      prioritySupport: true,
    };

    const trialLimits: SaasPlanLimits = {
      maxProducts: 100,
      maxMonthlyAiMessages: 150,
      maxMonthlyAiTokens: 150000,
      maxWhatsAppAccounts: 1,
      maxInstagramAccounts: 1,
      maxStaffUsers: 5,
      maxMonthlyOrders: 200,
      maxStorageMb: 250,
    };
    const proLimits: SaasPlanLimits = {
      maxProducts: 1000,
      maxMonthlyAiMessages: 2500,
      maxMonthlyAiTokens: 1000000,
      maxWhatsAppAccounts: 1,
      maxInstagramAccounts: 1,
      maxStaffUsers: 15,
      maxMonthlyOrders: 5000,
      maxStorageMb: 2048,
    };
    const enterpriseLimits: SaasPlanLimits = {
      maxProducts: -1,
      maxMonthlyAiMessages: 15000,
      maxMonthlyAiTokens: 5000000,
      maxWhatsAppAccounts: 5,
      maxInstagramAccounts: 5,
      maxStaffUsers: 100,
      maxMonthlyOrders: -1,
      maxStorageMb: 10240,
    };

    const seedPlans = [
      {
        code: "FREE_TRIAL",
        tierKey: "PRO_SAAS",
        name: "3-Day Free Trial",
        tagline: "Explore POS, website builder, printers & AI assistant risk-free",
        description:
          "3-day free trial for newly registered eligible bakeries. Automatically expires after 72 hours with zero auto-charge.",
        billingCycle: "TRIAL",
        durationDays: 3,
        priceInr: 0,
        promoPriceInr: null,
        discountPercent: null,
        isEnabled: true,
        isPopular: false,
        isArchived: false,
        isTrialEligible: false,
        isLifetime: false,
        renewalPolicy: "NON_RENEWING",
        sortOrder: 1,
        featuresJson: JSON.stringify(proFeatures),
        limitsJson: JSON.stringify(trialLimits),
      },
      {
        code: "MONTHLY",
        tierKey: "PRO_SAAS",
        name: "Monthly Plan",
        tagline: "Flexible month-to-month Bakery SaaS + AI automation",
        description: "1-month billing cycle. Set price in Super Admin before publishing.",
        billingCycle: "MONTHLY",
        durationDays: 30,
        priceInr: null,
        promoPriceInr: null,
        discountPercent: null,
        isEnabled: false,
        isPopular: false,
        isArchived: false,
        isTrialEligible: true,
        isLifetime: false,
        renewalPolicy: "MANUAL_OR_MANDATE",
        sortOrder: 2,
        featuresJson: JSON.stringify(proFeatures),
        limitsJson: JSON.stringify(proLimits),
      },
      {
        code: "QUARTERLY",
        tierKey: "PRO_SAAS",
        name: "Quarterly Plan",
        tagline: "3-month growth billing cycle for active bakeries",
        description: "3-month billing cycle. Set price in Super Admin before publishing.",
        billingCycle: "QUARTERLY",
        durationDays: 90,
        priceInr: null,
        promoPriceInr: null,
        discountPercent: null,
        isEnabled: false,
        isPopular: false,
        isArchived: false,
        isTrialEligible: true,
        isLifetime: false,
        renewalPolicy: "MANUAL_OR_MANDATE",
        sortOrder: 3,
        featuresJson: JSON.stringify(proFeatures),
        limitsJson: JSON.stringify(proLimits),
      },
      {
        code: "HALF_YEARLY",
        tierKey: "PRO_SAAS",
        name: "Half-Yearly Plan",
        tagline: "6-month value plan for multi-channel bakeries",
        description: "6-month billing cycle. Set price in Super Admin before publishing.",
        billingCycle: "HALF_YEARLY",
        durationDays: 180,
        priceInr: null,
        promoPriceInr: null,
        discountPercent: null,
        isEnabled: false,
        isPopular: false,
        isArchived: false,
        isTrialEligible: true,
        isLifetime: false,
        renewalPolicy: "MANUAL_OR_MANDATE",
        sortOrder: 4,
        featuresJson: JSON.stringify(proFeatures),
        limitsJson: JSON.stringify(proLimits),
      },
      {
        code: "YEARLY",
        tierKey: "PRO_SAAS",
        name: "Yearly Plan",
        tagline: "Best annual commitment for full-year operations",
        description: "12-month billing cycle. Set price in Super Admin before publishing.",
        billingCycle: "YEARLY",
        durationDays: 365,
        priceInr: null,
        promoPriceInr: null,
        discountPercent: null,
        isEnabled: false,
        isPopular: true,
        isArchived: false,
        isTrialEligible: true,
        isLifetime: false,
        renewalPolicy: "MANUAL_OR_MANDATE",
        sortOrder: 5,
        featuresJson: JSON.stringify(proFeatures),
        limitsJson: JSON.stringify(proLimits),
      },
      {
        code: "LIFETIME",
        tierKey: "PRO_SAAS",
        name: "Lifetime License (Optional)",
        tagline: "One-time SaaS dashboard software entitlement",
        description:
          "Disabled by default. Covers core Bakery SaaS platform access under Super Admin defined terms.",
        billingCycle: "LIFETIME",
        durationDays: 36500,
        priceInr: null,
        promoPriceInr: null,
        discountPercent: null,
        isEnabled: false,
        isPopular: false,
        isArchived: false,
        isTrialEligible: false,
        isLifetime: true,
        lifetimeScopeNote:
          "Includes lifetime access to core Bakery SaaS dashboard software features (POS, Catalog, Storefront, Printers). External third-party API costs (BYOK/Platform AI tokens and Meta WhatsApp/Instagram messaging fees) are governed separately by quota/usage rules and are NOT guaranteed unlimited forever.",
        renewalPolicy: "NON_RENEWING",
        sortOrder: 6,
        featuresJson: JSON.stringify(starterFeatures),
        limitsJson: JSON.stringify(proLimits),
      },
      {
        code: "CUSTOM_ENTERPRISE",
        tierKey: "ENTERPRISE",
        name: "Custom Enterprise",
        tagline: "Custom terms, limits, and multi-outlet SLA",
        description:
          "Tailored plan configured by Super Admin for large chains and central kitchens.",
        billingCycle: "CUSTOM",
        durationDays: 365,
        priceInr: null,
        promoPriceInr: null,
        discountPercent: null,
        isEnabled: false,
        isPopular: false,
        isArchived: false,
        isTrialEligible: false,
        isLifetime: false,
        renewalPolicy: "MANUAL_ONLY",
        sortOrder: 7,
        featuresJson: JSON.stringify(enterpriseFeatures),
        limitsJson: JSON.stringify(enterpriseLimits),
      },
    ];

    for (const sp of seedPlans) {
      await prisma.saasPlan.upsert({
        where: { code: sp.code },
        update: {},
        create: sp,
      });
    }

    for (const tmpl of DEFAULT_NOTIFICATION_TEMPLATES) {
      await prisma.saasNotificationTemplate.upsert({
        where: { eventKey: tmpl.eventKey },
        update: {},
        create: tmpl,
      });
    }
  })();

  return initPromise;
}

export async function getPlatformPolicy(): Promise<SaasPlatformPolicyView> {
  await ensureSaasCatalogInitialized();
  const row = await prisma.saasPlatformPolicy.findUnique({
    where: { id: "default" },
  });
  return serializeSaasPlatformPolicy(row!);
}

export async function listCatalogPlans(opts?: {
  includeDisabled?: boolean;
  includeArchived?: boolean;
}): Promise<SaasPlanView[]> {
  await ensureSaasCatalogInitialized();
  const rows = await prisma.saasPlan.findMany({
    where: {
      ...(opts?.includeArchived ? {} : { isArchived: false }),
      ...(opts?.includeDisabled ? {} : { isEnabled: true }),
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  const monthlyRow =
    rows.find((r) => r.code === "MONTHLY") ||
    (await prisma.saasPlan.findUnique({ where: { code: "MONTHLY" } }));

  const monthlyEff = monthlyRow
    ? computeEffectivePlanPrice(
        monthlyRow.priceInr,
        monthlyRow.promoPriceInr,
        monthlyRow.discountPercent
      )
    : null;

  return rows.map((r) => serializeSaasPlan(r, monthlyEff));
}

export async function getPlanByCodeOrId(codeOrId?: string | null) {
  if (!codeOrId) return null;
  await ensureSaasCatalogInitialized();
  const byCode = await prisma.saasPlan.findUnique({
    where: { code: codeOrId.toUpperCase() },
  });
  if (byCode) return byCode;
  return prisma.saasPlan.findUnique({ where: { id: codeOrId } });
}

export function buildTrialIdentityHashes(params: {
  email?: string | null;
  phone?: string | null;
  userEmail?: string | null;
}): string[] {
  const hashes: string[] = [];
  const normEmail = (e?: string | null) => {
    if (!e) return "";
    const parts = e.trim().toLowerCase().split("@");
    if (parts.length !== 2) return e.trim().toLowerCase();
    // Strip Gmail +tag variations to deter simple email+1 trial abuse
    const local = parts[0].split("+")[0].replace(/\./g, "");
    return `${local}@${parts[1]}`;
  };
  const normPhone = (p?: string | null) =>
    (p || "").replace(/[^0-9]/g, "").slice(-10);

  const e1 = normEmail(params.email);
  if (e1) hashes.push(crypto.createHash("sha256").update(`email:${e1}`).digest("hex"));

  const e2 = normEmail(params.userEmail);
  if (e2 && e2 !== e1) {
    hashes.push(crypto.createHash("sha256").update(`email:${e2}`).digest("hex"));
  }

  const ph = normPhone(params.phone);
  if (ph.length >= 8) {
    hashes.push(crypto.createHash("sha256").update(`phone:${ph}`).digest("hex"));
  }

  return hashes;
}

export async function validateSaasCouponBackend(params: {
  code: string;
  shopId: string;
  planCode: string;
  purchaseAmountInr: number;
}): Promise<
  | { valid: true; coupon: SaasCouponView; discountAmount: number }
  | { valid: false; error: string }
> {
  const code = params.code.trim().toUpperCase();
  if (!code) return { valid: false, error: "Coupon code is required." };

  const coupon = await prisma.saasCoupon.findUnique({ where: { code } });
  if (!coupon || !coupon.isActive) {
    return { valid: false, error: `Coupon "${code}" is invalid or inactive.` };
  }

  const now = Date.now();
  if (coupon.startsAt && coupon.startsAt.getTime() > now) {
    return { valid: false, error: `Coupon "${code}" is not active yet.` };
  }
  if (coupon.expiresAt && coupon.expiresAt.getTime() < now) {
    return { valid: false, error: `Coupon "${code}" has expired.` };
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, error: `Coupon "${code}" has reached its global redemption limit.` };
  }
  if (coupon.minPurchaseInr > params.purchaseAmountInr) {
    return {
      valid: false,
      error: `Minimum purchase of ₹${coupon.minPurchaseInr} required for coupon "${code}".`,
    };
  }
  if (coupon.eligiblePlanCsv?.trim()) {
    const allowed = coupon.eligiblePlanCsv
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(params.planCode.toUpperCase())) {
      return {
        valid: false,
        error: `Coupon "${code}" applies only to: ${allowed.join(", ")}.`,
      };
    }
  }

  if (coupon.firstPurchaseOnly) {
    const paidCount = await prisma.membershipTransaction.count({
      where: { shopId: params.shopId, status: "PAID", amount: { gt: 0 } },
    });
    if (paidCount > 0) {
      return {
        valid: false,
        error: `Coupon "${code}" is valid on first paid subscription only.`,
      };
    }
  }

  const shopUses = await prisma.saasCouponRedemption.count({
    where: { couponId: coupon.id, shopId: params.shopId },
  });
  if (shopUses >= coupon.perBakeryLimit) {
    return {
      valid: false,
      error: `Bakery has already redeemed coupon "${code}" the maximum allowed times.`,
    };
  }

  let discountAmount =
    coupon.discountType === "PERCENT"
      ? (params.purchaseAmountInr * coupon.discountValue) / 100
      : coupon.discountValue;

  if (coupon.maxDiscountInr && discountAmount > coupon.maxDiscountInr) {
    discountAmount = coupon.maxDiscountInr;
  }
  discountAmount = Math.min(
    params.purchaseAmountInr,
    Math.max(0, Math.round(discountAmount * 100) / 100)
  );

  return {
    valid: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      description: coupon.description ?? undefined,
      discountType: coupon.discountType === "FIXED" ? "FIXED" : "PERCENT",
      discountValue: coupon.discountValue,
      maxDiscountInr: coupon.maxDiscountInr ?? undefined,
      minPurchaseInr: coupon.minPurchaseInr,
      eligiblePlanCsv: coupon.eligiblePlanCsv ?? undefined,
      firstPurchaseOnly: coupon.firstPurchaseOnly,
      referralTag: coupon.referralTag ?? undefined,
      maxUses: coupon.maxUses ?? undefined,
      perBakeryLimit: coupon.perBakeryLimit,
      usedCount: coupon.usedCount,
      startsAt: coupon.startsAt?.toISOString(),
      expiresAt: coupon.expiresAt?.toISOString(),
      isActive: coupon.isActive,
      createdAt: coupon.createdAt.toISOString(),
    },
    discountAmount,
  };
}

export function calculateProrationCredit(params: {
  membershipStatus: string;
  lockedPriceInr?: number | null;
  lockedDurationDays?: number | null;
  membershipExpiresAt?: Date | null;
  policy: SaasPlatformPolicyView["prorationPolicy"];
}): number {
  if (params.policy !== "CREDIT_PRORATION") return 0;
  if (params.membershipStatus !== "ACTIVE") return 0;
  if (!params.lockedPriceInr || params.lockedPriceInr <= 0) return 0;
  if (!params.membershipExpiresAt || !params.lockedDurationDays || params.lockedDurationDays <= 0) {
    return 0;
  }
  const msRemaining = params.membershipExpiresAt.getTime() - Date.now();
  if (msRemaining <= 0) return 0;
  const daysRemaining = Math.min(
    params.lockedDurationDays,
    msRemaining / (24 * 60 * 60 * 1000)
  );
  const credit = (params.lockedPriceInr * daysRemaining) / params.lockedDurationDays;
  return Math.round(credit * 100) / 100;
}

export async function emitSaasNotification(params: {
  shopId: string;
  eventKey: string;
  vars?: Record<string, string>;
  dedupeHours?: number;
}) {
  await ensureSaasCatalogInitialized();
  const [tmpl, shop] = await Promise.all([
    prisma.saasNotificationTemplate.findUnique({
      where: { eventKey: params.eventKey },
    }),
    prisma.shop.findUnique({ where: { id: params.shopId }, select: { name: true } }),
  ]);

  if (!tmpl || !tmpl.sendInApp) return null;

  if (params.dedupeHours && params.dedupeHours > 0) {
    const since = new Date(Date.now() - params.dedupeHours * 3600 * 1000);
    const existing = await prisma.saasNotificationLog.findFirst({
      where: {
        shopId: params.shopId,
        eventKey: params.eventKey,
        createdAt: { gte: since },
      },
    });
    if (existing) return existing;
  }

  let title = tmpl.title;
  let body = tmpl.body;
  const allVars: Record<string, string> = {
    shopName: shop?.name || "Bakery",
    ...(params.vars || {}),
  };
  for (const [k, v] of Object.entries(allVars)) {
    title = title.replaceAll(`{{${k}}}`, v);
    body = body.replaceAll(`{{${k}}}`, v);
  }

  return prisma.saasNotificationLog.create({
    data: {
      shopId: params.shopId,
      eventKey: params.eventKey,
      title,
      message: body,
      channel: "IN_APP",
    },
  });
}

export async function getAllNotificationTemplates() {
  await ensureSaasCatalogInitialized();
  const rows = await prisma.saasNotificationTemplate.findMany({
    orderBy: { eventKey: "asc" },
  });
  return rows.map(serializeSaasNotificationTemplate);
}

export function extractFeaturesAndLimitsFromPlan(plan?: {
  featuresJson: string;
  limitsJson: string;
} | null): { features: SaasPlanFeatures; limits: SaasPlanLimits } {
  return {
    features: parseSaasFeaturesJson(plan?.featuresJson),
    limits: parseSaasLimitsJson(plan?.limitsJson),
  };
}
