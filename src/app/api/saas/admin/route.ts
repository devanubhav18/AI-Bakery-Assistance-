import { requireApiSession } from "@/lib/auth";
import {
  activateFreeTrialForShop,
  activateShopMembership,
  cancelShopMembership,
} from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import {
  emitSaasNotification,
  ensureSaasCatalogInitialized,
  getAllNotificationTemplates,
  getPlatformPolicy,
  getPlanByCodeOrId,
} from "@/lib/saasPlans";
import { issueRazorpayRefund } from "@/lib/services/saasPayments";
import {
  serializeMembershipTransaction,
  serializeSaasPlanPriceHistory,
  serializeSaasSubscriptionAudit,
} from "@/lib/serializers";
import type { SaasAdminSubscriptionRow } from "@/types/database";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Super Admin permissions required." },
      { status: 403 }
    );
  }

  await ensureSaasCatalogInitialized();
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim().toLowerCase() || "";

  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [shops, transactions, auditLogs, priceHistory, policy, templates] =
    await Promise.all([
      prisma.shop.findMany({
        include: {
          _count: { select: { products: true, memberships: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.membershipTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      prisma.saasSubscriptionAudit.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.saasPlanPriceHistory.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      getPlatformPolicy(),
      getAllNotificationTemplates(),
    ]);

  const monthOrderCounts = await prisma.order.groupBy({
    by: ["shopId"],
    where: { createdAt: { gte: startOfMonth } },
    _count: { _all: true },
  });
  const monthOrderMap = new Map(
    monthOrderCounts.map((r) => [r.shopId, r._count._all])
  );

  const rows: SaasAdminSubscriptionRow[] = shops
    .filter(
      (s) =>
        !query ||
        s.name.toLowerCase().includes(query) ||
        s.email.toLowerCase().includes(query) ||
        s.slug.toLowerCase().includes(query)
    )
    .map((s) => ({
      shopId: s.id,
      shopName: s.name,
      slug: s.slug,
      email: s.email,
      activePlanCode: s.activePlanCode ?? undefined,
      planTier: s.planTier,
      membershipStatus: s.membershipStatus as SaasAdminSubscriptionRow["membershipStatus"],
      lockedPriceInr: s.lockedPriceInr ?? undefined,
      membershipPaidAt: s.membershipPaidAt?.toISOString(),
      membershipExpiresAt: s.membershipExpiresAt?.toISOString(),
      trialUsed: s.trialUsed,
      trialExpiresAt: s.trialExpiresAt?.toISOString(),
      autoRenewEnabled: s.autoRenewEnabled,
      isActive: s.isActive,
      productsCount: s._count.products,
      staffCount: s._count.memberships,
      monthlyOrdersCount: monthOrderMap.get(s.id) ?? 0,
    }));

  const now = Date.now();
  const in7Days = now + 7 * DAY_MS;
  const yearStart = new Date(new Date().getFullYear(), 0, 1).getTime();

  const paidTxs = transactions.filter((t) => t.status === "PAID");
  const totalRevenueInr = paidTxs.reduce((s, t) => s + t.amount, 0);
  const yearlyRevenueInr = paidTxs
    .filter((t) => t.createdAt.getTime() >= yearStart)
    .reduce((s, t) => s + t.amount, 0);
  const refundedAmountInr = transactions
    .filter((t) => t.status === "REFUNDED" || t.refundAmount > 0)
    .reduce((s, t) => s + (t.refundAmount || t.amount), 0);

  const mrrEstimateInr = shops
    .filter((s) => s.membershipStatus === "ACTIVE" && s.lockedPriceInr && s.lockedDurationDays)
    .reduce((sum, s) => {
      const days = Math.max(1, s.lockedDurationDays || 30);
      if (days >= 36000) return sum; // Lifetime is one-time, not MRR
      return sum + ((s.lockedPriceInr || 0) / days) * 30;
    }, 0);

  const stats = {
    totalRevenueInr: Math.round(totalRevenueInr * 100) / 100,
    yearlyRevenueInr: Math.round(yearlyRevenueInr * 100) / 100,
    mrrEstimateInr: Math.round(mrrEstimateInr * 100) / 100,
    successfulPayments: paidTxs.length,
    failedPayments: transactions.filter((t) => t.status === "FAILED").length,
    pendingPayments: transactions.filter((t) => t.status === "PENDING").length,
    refundsCount: transactions.filter((t) => t.status === "REFUNDED").length,
    refundedAmountInr: Math.round(refundedAmountInr * 100) / 100,
    activeSubscriptions: shops.filter((s) => s.membershipStatus === "ACTIVE").length,
    trialUsers: shops.filter((s) => s.membershipStatus === "TRIALING").length,
    graceUsers: shops.filter((s) => s.membershipStatus === "PAST_DUE_GRACE").length,
    expiredSubscriptions: shops.filter((s) => s.membershipStatus === "EXPIRED").length,
    upcomingRenewals7Days: shops.filter(
      (s) =>
        s.membershipStatus === "ACTIVE" &&
        s.membershipExpiresAt &&
        s.membershipExpiresAt.getTime() >= now &&
        s.membershipExpiresAt.getTime() <= in7Days
    ).length,
  };

  return Response.json({
    stats,
    subscriptions: rows,
    transactions: transactions.map(serializeMembershipTransaction),
    auditLogs: auditLogs.map(serializeSaasSubscriptionAudit),
    priceHistory: priceHistory.map(serializeSaasPlanPriceHistory),
    policy,
    templates,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json({ error: "Super Admin permissions required." }, { status: 403 });
  }

  await ensureSaasCatalogInitialized();
  const body = (await request.json()) as {
    action?:
      | "ASSIGN_PLAN"
      | "EXTEND_EXPIRY"
      | "GRANT_TRIAL"
      | "EXTEND_TRIAL"
      | "REVOKE_TRIAL"
      | "SUSPEND"
      | "REACTIVATE"
      | "CANCEL"
      | "APPLY_SPECIAL_PRICE"
      | "REFUND_TRANSACTION";
    shopId?: string;
    planCode?: string;
    extraDays?: number;
    specialPriceInr?: number;
    transactionId?: string;
    refundAmountInr?: number;
    reason?: string;
  };

  if (body.action === "REFUND_TRANSACTION" && body.transactionId) {
    const txRow = await prisma.membershipTransaction.findUnique({
      where: { id: body.transactionId },
    });
    if (!txRow) {
      return Response.json({ error: "Transaction not found." }, { status: 404 });
    }
    const refundAmt = Math.min(
      txRow.amount,
      Math.max(0, Number(body.refundAmountInr ?? txRow.amount))
    );
    let refundRef = `manual_ref_${Date.now()}`;

    if (txRow.gateway === "RAZORPAY" && txRow.gatewayPaymentId) {
      const rzRef = await issueRazorpayRefund({
        paymentId: txRow.gatewayPaymentId,
        amountInr: refundAmt,
        reason: body.reason,
      });
      if (!rzRef.configured) {
        return Response.json(
          { error: rzRef.error || "Razorpay keys required for live gateway refund." },
          { status: 503 }
        );
      }
      if (!rzRef.refunded || !rzRef.refundId) {
        return Response.json(
          { error: rzRef.error || "Razorpay refund failed." },
          { status: 502 }
        );
      }
      refundRef = rzRef.refundId;
    }

    const updatedTx = await prisma.$transaction(async (tx) => {
      const t = await tx.membershipTransaction.update({
        where: { id: txRow.id },
        data: {
          status: "REFUNDED",
          refundAmount: refundAmt,
          refundReference: refundRef,
          refundReason: body.reason?.trim() || "Super Admin refund",
          refundedAt: new Date(),
        },
      });
      await tx.saasSubscriptionAudit.create({
        data: {
          shopId: txRow.shopId,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          action: "REFUNDED",
          reason: body.reason?.trim() || "Super Admin refund",
          previousValue: `PAID ₹${txRow.amount}`,
          newValue: `REFUNDED ₹${refundAmt} (${refundRef})`,
        },
      });
      return t;
    });

    return Response.json({
      transaction: serializeMembershipTransaction(updatedTx),
    });
  }

  if (!body.shopId) {
    return Response.json({ error: "shopId is required." }, { status: 400 });
  }
  const targetShop = await prisma.shop.findUnique({ where: { id: body.shopId } });
  if (!targetShop) {
    return Response.json({ error: "Target bakery shop not found." }, { status: 404 });
  }

  const prevSummary = `${targetShop.activePlanCode || targetShop.planTier} / ${targetShop.membershipStatus} / ₹${targetShop.lockedPriceInr ?? 0}`;

  if (body.action === "ASSIGN_PLAN") {
    const plan = await getPlanByCodeOrId(body.planCode || "MONTHLY");
    if (!plan) {
      return Response.json({ error: "Selected plan not found." }, { status: 404 });
    }
    const agreed =
      body.specialPriceInr !== undefined && Number(body.specialPriceInr) >= 0
        ? Number(body.specialPriceInr)
        : plan.priceInr ?? 0;
    const activated = await activateShopMembership({
      shopId: targetShop.id,
      planTier: plan.tierKey,
      planCode: plan.code,
      paymentMethod: "MANUAL",
      gateway: "MANUAL",
      providerReference: `admin_assign_${Date.now()}`,
      periodDays: Math.max(1, Number(body.extraDays || plan.durationDays)),
      agreedUnitPriceInr: agreed,
      amountInrOverride: agreed,
      notes: body.reason?.trim() || "Manual Super Admin assignment",
    });
    await prisma.saasSubscriptionAudit.create({
      data: {
        shopId: targetShop.id,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        action: "MANUAL_ASSIGN",
        reason: body.reason?.trim() || "Assigned by Super Admin",
        previousValue: prevSummary,
        newValue: `${plan.code} / ACTIVE / ₹${agreed}`,
      },
    });
    return Response.json({ assigned: true, txId: activated.transaction.id });
  }

  if (body.action === "EXTEND_EXPIRY") {
    const addDays = Math.max(1, Math.round(Number(body.extraDays ?? 7)));
    const base =
      targetShop.membershipExpiresAt &&
      targetShop.membershipExpiresAt.getTime() > Date.now()
        ? targetShop.membershipExpiresAt
        : new Date();
    const nextExp = new Date(base.getTime() + addDays * DAY_MS);
    const policy = await getPlatformPolicy();
    const nextGrace = new Date(nextExp.getTime() + policy.graceDays * DAY_MS);
    await prisma.$transaction(async (tx) => {
      await tx.shop.update({
        where: { id: targetShop.id },
        data: {
          membershipStatus:
            targetShop.membershipStatus === "TRIALING" ? "TRIALING" : "ACTIVE",
          membershipExpiresAt: nextExp,
          membershipGraceEndsAt: nextGrace,
          ...(targetShop.membershipStatus === "TRIALING"
            ? { trialExpiresAt: nextExp }
            : {}),
        },
      });
      await tx.saasSubscriptionAudit.create({
        data: {
          shopId: targetShop.id,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          action: "EXPIRY_EXTENDED",
          reason: body.reason?.trim() || `Extended by +${addDays} day(s)`,
          previousValue: targetShop.membershipExpiresAt?.toISOString() || "Unset",
          newValue: nextExp.toISOString(),
        },
      });
    });
    return Response.json({ extended: true, newExpiresAt: nextExp.toISOString() });
  }

  if (body.action === "GRANT_TRIAL" || body.action === "EXTEND_TRIAL") {
    const updated = await activateFreeTrialForShop({
      shopId: targetShop.id,
      actorUserId: auth.session.userId,
      actorName: auth.session.fullName,
      bypassEligibility: true,
    });
    if (body.extraDays && Number(body.extraDays) > 0 && updated.trialExpiresAt) {
      const nextExp = new Date(
        updated.trialExpiresAt.getTime() + Number(body.extraDays) * DAY_MS
      );
      await prisma.shop.update({
        where: { id: targetShop.id },
        data: {
          trialExpiresAt: nextExp,
          membershipExpiresAt: nextExp,
          membershipGraceEndsAt: nextExp,
        },
      });
    }
    return Response.json({ grantedTrial: true });
  }

  if (body.action === "REVOKE_TRIAL") {
    await prisma.$transaction(async (tx) => {
      await tx.shop.update({
        where: { id: targetShop.id },
        data: {
          trialRevoked: true,
          trialExpiresAt: new Date(),
          membershipStatus:
            targetShop.membershipStatus === "TRIALING"
              ? "EXPIRED"
              : targetShop.membershipStatus,
          ...(targetShop.membershipStatus === "TRIALING"
            ? { aiEntitlementActive: false, aiAutomationEnabled: false }
            : {}),
        },
      });
      await tx.saasSubscriptionAudit.create({
        data: {
          shopId: targetShop.id,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          action: "TRIAL_REVOKED",
          reason: body.reason?.trim() || "Revoked by Super Admin",
          previousValue: prevSummary,
          newValue: "TRIAL_REVOKED",
        },
      });
    });
    return Response.json({ revokedTrial: true });
  }

  if (body.action === "SUSPEND") {
    await prisma.$transaction(async (tx) => {
      await tx.shop.update({
        where: { id: targetShop.id },
        data: {
          membershipStatus: "SUSPENDED",
          aiEntitlementActive: false,
          aiAutomationEnabled: false,
        },
      });
      await tx.saasSubscriptionAudit.create({
        data: {
          shopId: targetShop.id,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          action: "SUSPENDED",
          reason: body.reason?.trim() || "Suspended by Super Admin",
          previousValue: prevSummary,
          newValue: "SUSPENDED",
        },
      });
    });
    return Response.json({ suspended: true });
  }

  if (body.action === "REACTIVATE") {
    const plan = await getPlanByCodeOrId(targetShop.activePlanCode || targetShop.planTier);
    const addDays = Math.max(1, Number(body.extraDays ?? 30));
    const nextExp =
      targetShop.membershipExpiresAt &&
      targetShop.membershipExpiresAt.getTime() > Date.now()
        ? targetShop.membershipExpiresAt
        : new Date(Date.now() + addDays * DAY_MS);

    await prisma.$transaction(async (tx) => {
      await tx.shop.update({
        where: { id: targetShop.id },
        data: {
          membershipStatus: "ACTIVE",
          isActive: true,
          membershipExpiresAt: nextExp,
          aiEntitlementActive: plan ? JSON.parse(plan.featuresJson).aiAssistant : true,
        },
      });
      await tx.saasSubscriptionAudit.create({
        data: {
          shopId: targetShop.id,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          action: "REACTIVATED",
          reason: body.reason?.trim() || "Reactivated by Super Admin",
          previousValue: prevSummary,
          newValue: `ACTIVE until ${nextExp.toISOString().slice(0, 10)}`,
        },
      });
    });
    await emitSaasNotification({
      shopId: targetShop.id,
      eventKey: "SUBSCRIPTION_ACTIVATED",
      vars: {
        planName: plan?.name || targetShop.planTier,
        expiresAt: nextExp.toISOString().slice(0, 10),
      },
    }).catch(() => {});
    return Response.json({ reactivated: true });
  }

  if (body.action === "CANCEL") {
    await cancelShopMembership(targetShop.id);
    await prisma.saasSubscriptionAudit.create({
      data: {
        shopId: targetShop.id,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        action: "CANCELLED",
        reason: body.reason?.trim() || "Cancelled by Super Admin",
        previousValue: prevSummary,
        newValue: "CANCELLED",
      },
    });
    return Response.json({ cancelled: true });
  }

  if (body.action === "APPLY_SPECIAL_PRICE" && body.specialPriceInr !== undefined) {
    const nextLocked = Math.max(0, Number(body.specialPriceInr));
    await prisma.$transaction(async (tx) => {
      await tx.shop.update({
        where: { id: targetShop.id },
        data: { lockedPriceInr: nextLocked },
      });
      await tx.saasSubscriptionAudit.create({
        data: {
          shopId: targetShop.id,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          action: "SPECIAL_PRICE",
          reason: body.reason?.trim() || "Special agreed pricing set by Super Admin",
          previousValue: `₹${targetShop.lockedPriceInr ?? 0}`,
          newValue: `₹${nextLocked}`,
        },
      });
    });
    return Response.json({ updatedSpecialPrice: nextLocked });
  }

  return Response.json({ error: "Unsupported Super Admin action." }, { status: 400 });
}

export async function PATCH(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json({ error: "Super Admin permissions required." }, { status: 403 });
  }

  await ensureSaasCatalogInitialized();
  const body = (await request.json()) as {
    policy?: Partial<{
      companyName: string;
      companyAddress: string;
      companyGstin: string;
      companyEmail: string;
      activePaymentGateway: "RAZORPAY" | "STRIPE";
      gstRatePercent: number;
      graceDays: number;
      graceAllowNewOrders: boolean;
      gracePauseAi: boolean;
      gracePauseChannels: boolean;
      graceAllowPos: boolean;
      graceAllowExport: boolean;
      prorationPolicy: "CREDIT_PRORATION" | "IMMEDIATE_FULL" | "END_OF_CYCLE";
      trialReminderHoursCsv: string;
      pricingPageTitle: string;
      pricingPageSubtitle: string;
    }>;
    template?: {
      eventKey: string;
      title: string;
      body: string;
      sendEmail: boolean;
      sendInApp: boolean;
      sendWa: boolean;
    };
  };

  if (body.policy) {
    const p = body.policy;
    await prisma.saasPlatformPolicy.upsert({
      where: { id: "default" },
      update: {
        ...(p.companyName !== undefined ? { companyName: p.companyName.trim() } : {}),
        ...(p.companyAddress !== undefined ? { companyAddress: p.companyAddress.trim() } : {}),
        ...(p.companyGstin !== undefined ? { companyGstin: p.companyGstin.trim() || null } : {}),
        ...(p.companyEmail !== undefined ? { companyEmail: p.companyEmail.trim() } : {}),
        ...(p.activePaymentGateway ? { activePaymentGateway: p.activePaymentGateway } : {}),
        ...(p.gstRatePercent !== undefined
          ? { gstRatePercent: Math.max(0, Math.min(28, Number(p.gstRatePercent))) }
          : {}),
        ...(p.graceDays !== undefined
          ? { graceDays: Math.max(0, Math.min(30, Math.round(Number(p.graceDays)))) }
          : {}),
        ...(typeof p.graceAllowNewOrders === "boolean"
          ? { graceAllowNewOrders: p.graceAllowNewOrders }
          : {}),
        ...(typeof p.gracePauseAi === "boolean"
          ? { gracePauseAi: p.gracePauseAi }
          : {}),
        ...(typeof p.gracePauseChannels === "boolean"
          ? { gracePauseChannels: p.gracePauseChannels }
          : {}),
        ...(typeof p.graceAllowPos === "boolean"
          ? { graceAllowPos: p.graceAllowPos }
          : {}),
        ...(typeof p.graceAllowExport === "boolean"
          ? { graceAllowExport: p.graceAllowExport }
          : {}),
        ...(p.prorationPolicy ? { prorationPolicy: p.prorationPolicy } : {}),
        ...(p.trialReminderHoursCsv !== undefined
          ? { trialReminderHoursCsv: p.trialReminderHoursCsv.trim() }
          : {}),
        ...(p.pricingPageTitle !== undefined
          ? { pricingPageTitle: p.pricingPageTitle.trim() }
          : {}),
        ...(p.pricingPageSubtitle !== undefined
          ? { pricingPageSubtitle: p.pricingPageSubtitle.trim() }
          : {}),
      },
      create: { id: "default" },
    });
  }

  if (body.template?.eventKey) {
    await prisma.saasNotificationTemplate.upsert({
      where: { eventKey: body.template.eventKey },
      update: {
        title: body.template.title.trim(),
        body: body.template.body.trim(),
        sendEmail: Boolean(body.template.sendEmail),
        sendInApp: Boolean(body.template.sendInApp),
        sendWa: Boolean(body.template.sendWa),
      },
      create: {
        eventKey: body.template.eventKey,
        title: body.template.title.trim(),
        body: body.template.body.trim(),
        sendEmail: Boolean(body.template.sendEmail),
        sendInApp: Boolean(body.template.sendInApp),
        sendWa: Boolean(body.template.sendWa),
      },
    });
  }

  return Response.json({
    policy: await getPlatformPolicy(),
    templates: await getAllNotificationTemplates(),
  });
}
