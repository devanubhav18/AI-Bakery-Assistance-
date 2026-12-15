import { getSession, requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  ensureSaasCatalogInitialized,
  getPlatformPolicy,
  listCatalogPlans,
} from "@/lib/saasPlans";
import { getActiveSaasGatewayStatus } from "@/lib/services/saasPayments";
import {
  DEFAULT_SAAS_FEATURES,
  DEFAULT_SAAS_LIMITS,
  serializeSaasPlan,
  serializeSaasPlanPriceHistory,
} from "@/lib/serializers";
import type { SaasPlanFeatures, SaasPlanLimits } from "@/types/database";

export async function GET(request: Request) {
  await ensureSaasCatalogInitialized();
  const { searchParams } = new URL(request.url);
  const wantAll = searchParams.get("all") === "true";

  const session = await getSession();
  const isSuperAdmin = Boolean(session?.isPlatformAdmin);

  const [plans, policy, gatewayStatus, priceHistory] = await Promise.all([
    listCatalogPlans({
      includeDisabled: wantAll && isSuperAdmin,
      includeArchived: wantAll && isSuperAdmin,
    }),
    getPlatformPolicy(),
    Promise.resolve(getActiveSaasGatewayStatus()),
    wantAll && isSuperAdmin
      ? prisma.saasPlanPriceHistory.findMany({
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
  ]);

  return Response.json({
    plans,
    policy,
    gatewayStatus,
    priceHistory: priceHistory.map(serializeSaasPlanPriceHistory),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Only the Platform Super Admin can create SaaS plans." },
      { status: 403 }
    );
  }

  await ensureSaasCatalogInitialized();
  const body = (await request.json()) as {
    code?: string;
    name?: string;
    tagline?: string;
    description?: string;
    billingCycle?: string;
    tierKey?: "STARTER" | "PRO_SAAS" | "ENTERPRISE";
    durationDays?: number;
    priceInr?: number | null;
    promoPriceInr?: number | null;
    discountPercent?: number | null;
    isEnabled?: boolean;
    isPopular?: boolean;
    isTrialEligible?: boolean;
    isLifetime?: boolean;
    lifetimeScopeNote?: string;
    renewalPolicy?: string;
    features?: Partial<SaasPlanFeatures>;
    limits?: Partial<SaasPlanLimits>;
    reason?: string;
  };

  const code = body.code
    ?.trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_");
  const name = body.name?.trim();
  if (!code || !name) {
    return Response.json(
      { error: "Plan code and plan name are required." },
      { status: 400 }
    );
  }

  const existing = await prisma.saasPlan.findUnique({ where: { code } });
  if (existing) {
    return Response.json(
      { error: `Plan code "${code}" already exists.` },
      { status: 409 }
    );
  }

  const priceInr =
    body.priceInr !== undefined && body.priceInr !== null && body.priceInr !== ("" as unknown)
      ? Math.max(0, Number(body.priceInr))
      : null;

  if (body.isEnabled && (priceInr === null || (!body.isLifetime && code !== "FREE_TRIAL" && priceInr < 0))) {
    return Response.json(
      { error: "Configure a valid INR price before enabling a paid plan." },
      { status: 400 }
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const plan = await tx.saasPlan.create({
      data: {
        code,
        tierKey: body.tierKey || "PRO_SAAS",
        name,
        tagline: body.tagline?.trim() || null,
        description: body.description?.trim() || null,
        billingCycle: body.billingCycle || "CUSTOM",
        durationDays: Math.max(1, Math.round(Number(body.durationDays) || 30)),
        priceInr,
        promoPriceInr:
          body.promoPriceInr !== undefined && body.promoPriceInr !== null
            ? Math.max(0, Number(body.promoPriceInr))
            : null,
        discountPercent:
          body.discountPercent !== undefined && body.discountPercent !== null
            ? Math.max(0, Math.min(100, Number(body.discountPercent)))
            : null,
        effectiveFrom: new Date(),
        isEnabled: Boolean(body.isEnabled),
        isPopular: Boolean(body.isPopular),
        isTrialEligible: body.isTrialEligible ?? true,
        isLifetime: Boolean(body.isLifetime),
        lifetimeScopeNote: body.lifetimeScopeNote?.trim() || null,
        renewalPolicy: body.renewalPolicy || "MANUAL_OR_MANDATE",
        sortOrder: 20,
        featuresJson: JSON.stringify({
          ...DEFAULT_SAAS_FEATURES,
          ...(body.features || {}),
        }),
        limitsJson: JSON.stringify({
          ...DEFAULT_SAAS_LIMITS,
          ...(body.limits || {}),
        }),
      },
    });

    await tx.saasPlanPriceHistory.create({
      data: {
        planId: plan.id,
        planCode: plan.code,
        previousPriceInr: null,
        newPriceInr: priceInr,
        previousPromoInr: null,
        newPromoInr: plan.promoPriceInr,
        changedByUserId: auth.session.userId,
        changedByName: auth.session.fullName,
        reason: body.reason?.trim() || "Plan created by Super Admin",
      },
    });

    return plan;
  });

  return Response.json({ plan: serializeSaasPlan(created) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Only the Platform Super Admin can update SaaS plans & prices." },
      { status: 403 }
    );
  }

  await ensureSaasCatalogInitialized();
  const body = (await request.json()) as {
    id?: string;
    code?: string;
    name?: string;
    tagline?: string;
    description?: string;
    durationDays?: number;
    priceInr?: number | null;
    promoPriceInr?: number | null;
    discountPercent?: number | null;
    effectiveFrom?: string;
    isEnabled?: boolean;
    isPopular?: boolean;
    isArchived?: boolean;
    isTrialEligible?: boolean;
    isLifetime?: boolean;
    lifetimeScopeNote?: string;
    renewalPolicy?: string;
    tierKey?: "STARTER" | "PRO_SAAS" | "ENTERPRISE";
    features?: Partial<SaasPlanFeatures>;
    limits?: Partial<SaasPlanLimits>;
    reason?: string;
  };

  const target = body.id
    ? await prisma.saasPlan.findUnique({ where: { id: body.id } })
    : body.code
      ? await prisma.saasPlan.findUnique({ where: { code: body.code.toUpperCase() } })
      : null;

  if (!target) {
    return Response.json({ error: "Plan not found." }, { status: 404 });
  }

  const nextPrice =
    body.priceInr === undefined
      ? target.priceInr
      : body.priceInr === null || body.priceInr === ("" as unknown)
        ? null
        : Math.max(0, Number(body.priceInr));

  const nextPromo =
    body.promoPriceInr === undefined
      ? target.promoPriceInr
      : body.promoPriceInr === null || body.promoPriceInr === ("" as unknown)
        ? null
        : Math.max(0, Number(body.promoPriceInr));

  const nextEnable =
    typeof body.isEnabled === "boolean" ? body.isEnabled : target.isEnabled;

  if (nextEnable && target.code !== "FREE_TRIAL" && (nextPrice === null || nextPrice < 0)) {
    return Response.json(
      { error: `Set an INR price on "${target.name}" before enabling it for purchase.` },
      { status: 400 }
    );
  }

  const priceChanged =
    nextPrice !== target.priceInr || nextPromo !== target.promoPriceInr;

  const currentFeatures = JSON.parse(target.featuresJson) as SaasPlanFeatures;
  const currentLimits = JSON.parse(target.limitsJson) as SaasPlanLimits;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.saasPlan.update({
      where: { id: target.id },
      data: {
        name: body.name?.trim() || target.name,
        tagline:
          body.tagline !== undefined ? body.tagline.trim() || null : target.tagline,
        description:
          body.description !== undefined
            ? body.description.trim() || null
            : target.description,
        tierKey: body.tierKey || target.tierKey,
        durationDays:
          body.durationDays !== undefined
            ? Math.max(1, Math.round(Number(body.durationDays)))
            : target.durationDays,
        priceInr: nextPrice,
        promoPriceInr: nextPromo,
        discountPercent:
          body.discountPercent === undefined
            ? target.discountPercent
            : body.discountPercent === null
              ? null
              : Math.max(0, Math.min(100, Number(body.discountPercent))),
        effectiveFrom: body.effectiveFrom
          ? new Date(body.effectiveFrom)
          : priceChanged
            ? new Date()
            : target.effectiveFrom,
        isEnabled: nextEnable,
        isPopular:
          typeof body.isPopular === "boolean" ? body.isPopular : target.isPopular,
        isArchived:
          typeof body.isArchived === "boolean" ? body.isArchived : target.isArchived,
        isTrialEligible:
          typeof body.isTrialEligible === "boolean"
            ? body.isTrialEligible
            : target.isTrialEligible,
        isLifetime:
          typeof body.isLifetime === "boolean" ? body.isLifetime : target.isLifetime,
        lifetimeScopeNote:
          body.lifetimeScopeNote !== undefined
            ? body.lifetimeScopeNote.trim() || null
            : target.lifetimeScopeNote,
        renewalPolicy: body.renewalPolicy || target.renewalPolicy,
        featuresJson: body.features
          ? JSON.stringify({ ...currentFeatures, ...body.features })
          : target.featuresJson,
        limitsJson: body.limits
          ? JSON.stringify({ ...currentLimits, ...body.limits })
          : target.limitsJson,
      },
    });

    if (priceChanged) {
      await tx.saasPlanPriceHistory.create({
        data: {
          planId: target.id,
          planCode: target.code,
          previousPriceInr: target.priceInr,
          newPriceInr: nextPrice,
          previousPromoInr: target.promoPriceInr,
          newPromoInr: nextPromo,
          effectiveAt: row.effectiveFrom,
          changedByUserId: auth.session.userId,
          changedByName: auth.session.fullName,
          reason:
            body.reason?.trim() ||
            "Updated via Super Admin Pricing Manager (existing active subscriptions retain agreed price until renewal)",
        },
      });
    }

    return row;
  });

  return Response.json({ plan: serializeSaasPlan(updated) });
}
