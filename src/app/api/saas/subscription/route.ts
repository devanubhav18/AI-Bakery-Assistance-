import { requireApiSession } from "@/lib/auth";
import {
  activateFreeTrialForShop,
  activateShopMembership,
  cancelShopMembership,
  checkBackendAiEntitlement,
  getMembershipUsageSummary,
} from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import {
  calculateProrationCredit,
  emitSaasNotification,
  getPlatformPolicy,
  getPlanByCodeOrId,
  listCatalogPlans,
  validateSaasCouponBackend,
} from "@/lib/saasPlans";
import {
  computeEffectivePlanPrice,
  serializeSaasNotificationLog,
  serializeSaasSubscriptionAudit,
  serializeShop,
} from "@/lib/serializers";
import {
  createMembershipStripeCheckoutSession,
} from "@/lib/services/payments";
import {
  createRazorpaySubscriptionOrder,
  getActiveSaasGatewayStatus,
  verifyRazorpayPaymentSignature,
} from "@/lib/services/saasPayments";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  // Run authoritative lifecycle & reminder checks first so newly generated alerts appear immediately
  const entitlementRes = await checkBackendAiEntitlement(shopId);
  if (!entitlementRes.shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const [
    summary,
    plans,
    policy,
    notifications,
    auditLogs,
    productsCount,
    staffCount,
    monthlyOrdersCount,
  ] = await Promise.all([
    getMembershipUsageSummary(shopId),
    listCatalogPlans({
      includeDisabled: Boolean(auth.session.isPlatformAdmin),
      includeArchived: false,
    }),
    getPlatformPolicy(),
    prisma.saasNotificationLog.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.saasSubscriptionAudit.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.product.count({ where: { shopId } }),
    prisma.userShopMembership.count({ where: { shopId } }),
    prisma.order.count({ where: { shopId, createdAt: { gte: startOfMonth } } }),
  ]);

  if (!entitlementRes.shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const { shop, ...entitlement } = entitlementRes;

  return Response.json({
    shop: serializeShop(shop),
    entitlement,
    plans,
    policy,
    gatewayStatus: getActiveSaasGatewayStatus(),
    transactions: summary.transactions,
    usage: summary.usage,
    usageCounts: {
      products: productsCount,
      staff: staffCount,
      monthlyOrders: monthlyOrdersCount,
    },
    notifications: notifications.map(serializeSaasNotificationLog),
    auditLogs: auditLogs.map(serializeSaasSubscriptionAudit),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return Response.json({ error: "Bakery tenant not found." }, { status: 404 });
  }

  const body = (await request.json()) as {
    action?:
      | "START_FREE_TRIAL"
      | "CREATE_ORDER"
      | "VERIFY_RAZORPAY"
      | "CANCEL"
      | "SCHEDULE_CHANGE"
      | "TOGGLE_AUTO_RENEW"
      | "MARK_NOTIFICATIONS_READ";
    planCode?: string;
    couponCode?: string;
    isRenewal?: boolean;
    idempotencyKey?: string;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    gatewaySignature?: string;
    transactionId?: string;
    autoRenewEnabled?: boolean;
  };

  if (body.action === "MARK_NOTIFICATIONS_READ") {
    await prisma.saasNotificationLog.updateMany({
      where: { shopId, isRead: false },
      data: { isRead: true },
    });
    return Response.json({ updated: true });
  }

  if (body.action === "START_FREE_TRIAL") {
    try {
      const updated = await activateFreeTrialForShop({
        shopId,
        userEmail: auth.session.email,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
      });
      const ent = await checkBackendAiEntitlement(shopId);
      return Response.json(
        { shop: serializeShop(updated), entitlement: ent, startedTrial: true },
        { status: 201 }
      );
    } catch (err) {
      return Response.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Bakery is not eligible for a Free Trial.",
        },
        { status: 400 }
      );
    }
  }

  if (body.action === "CANCEL") {
    const cancelled = await cancelShopMembership(shopId);
    await prisma.saasSubscriptionAudit.create({
      data: {
        shopId,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        action: "CANCELLED",
        reason: "Cancelled by bakery owner from My Subscription",
        previousValue: `${shop.activePlanCode || shop.planTier} (${shop.membershipStatus})`,
        newValue: "CANCELLED",
      },
    });
    const ent = await checkBackendAiEntitlement(shopId);
    return Response.json({ shop: serializeShop(cancelled), entitlement: ent });
  }

  if (body.action === "TOGGLE_AUTO_RENEW") {
    const enable = Boolean(body.autoRenewEnabled);
    const updated = await prisma.shop.update({
      where: { id: shopId },
      data: {
        autoRenewEnabled: enable,
        renewalMandateStatus: enable ? "AUTHORIZED" : "PAUSED",
      },
    });
    return Response.json({ shop: serializeShop(updated) });
  }

  if (body.action === "SCHEDULE_CHANGE" && body.planCode) {
    const plan = await getPlanByCodeOrId(body.planCode);
    if (!plan || !plan.isEnabled || plan.isArchived) {
      return Response.json({ error: "Selected plan is unavailable." }, { status: 400 });
    }
    const updated = await prisma.shop.update({
      where: { id: shopId },
      data: {
        pendingPlanCode: plan.code,
        scheduledChangeAt: shop.membershipExpiresAt || new Date(),
      },
    });
    await prisma.saasSubscriptionAudit.create({
      data: {
        shopId,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        action: "PLAN_CHANGED",
        reason: "Scheduled plan change at end of current billing cycle",
        previousValue: shop.activePlanCode || shop.planTier,
        newValue: `Scheduled -> ${plan.code}`,
      },
    });
    return Response.json({ shop: serializeShop(updated) });
  }

  if (body.action === "VERIFY_RAZORPAY") {
    const orderId = body.gatewayOrderId?.trim() || "";
    const paymentId = body.gatewayPaymentId?.trim() || "";
    const signature = body.gatewaySignature?.trim() || "";

    const txRow = await prisma.membershipTransaction.findFirst({
      where: {
        shopId,
        ...(body.transactionId ? { id: body.transactionId } : { gatewayOrderId: orderId }),
      },
    });
    if (!txRow) {
      return Response.json(
        { error: "Matching subscription payment order not found for this bakery." },
        { status: 404 }
      );
    }
    if (txRow.status === "PAID") {
      const ent = await checkBackendAiEntitlement(shopId);
      return Response.json({
        verified: true,
        deduplicated: true,
        entitlement: ent,
        shop: ent.shop ? serializeShop(ent.shop) : undefined,
      });
    }

    const sigValid = verifyRazorpayPaymentSignature({
      orderId,
      paymentId,
      signature,
    });
    if (!sigValid) {
      await prisma.membershipTransaction.update({
        where: { id: txRow.id },
        data: {
          status: "FAILED",
          failureReason: "Invalid Razorpay HMAC SHA-256 payment signature.",
        },
      });
      await emitSaasNotification({
        shopId,
        eventKey: "PAYMENT_FAILED",
        vars: {
          amount: `₹${txRow.amount}`,
          planName: txRow.planNameSnapshot || txRow.planTier,
          reason: "Signature verification failed",
        },
      }).catch(() => {});
      return Response.json(
        { error: "Invalid payment signature. Subscription NOT activated." },
        { status: 400 }
      );
    }

    const activated = await activateShopMembership({
      shopId,
      planTier: txRow.planTier,
      planCode: txRow.planCode || undefined,
      paymentMethod: "RAZORPAY",
      gateway: "RAZORPAY",
      gatewayOrderId: orderId,
      gatewayPaymentId: paymentId,
      gatewaySignature: signature,
      providerReference: paymentId,
      periodDays: txRow.durationDays ?? undefined,
      agreedUnitPriceInr: txRow.agreedUnitPrice ?? txRow.amount,
      amountInrOverride: txRow.amount,
      discountAmount: txRow.discountAmount,
      upgradeCreditInr: txRow.upgradeCreditInr,
      taxAmount: txRow.taxAmount,
      couponCode: txRow.couponCode ?? undefined,
      isRenewal: txRow.isRenewal,
      existingTxId: txRow.id,
    });

    const ent = await checkBackendAiEntitlement(shopId);
    return Response.json({
      verified: true,
      shop: serializeShop(activated.shop),
      entitlement: ent,
      transactionId: activated.transaction.id,
    });
  }

  if (body.action === "CREATE_ORDER") {
    const plan = await getPlanByCodeOrId(body.planCode);
    if (!plan || !plan.isEnabled || plan.isArchived) {
      return Response.json(
        { error: "Selected plan is not enabled or available for purchase." },
        { status: 400 }
      );
    }
    if (plan.code === "FREE_TRIAL") {
      return Response.json(
        { error: "Use START_FREE_TRIAL action for Free Trial activation." },
        { status: 400 }
      );
    }

    const basePrice = computeEffectivePlanPrice(
      plan.priceInr,
      plan.promoPriceInr,
      plan.discountPercent
    );
    if (basePrice === null || basePrice <= 0) {
      return Response.json(
        {
          error: `Super Admin must configure a valid INR price for "${plan.name}" before purchase.`,
        },
        { status: 400 }
      );
    }

    // Check idempotency key to prevent duplicate pending orders on retries
    const idemKey = body.idempotencyKey?.trim() || undefined;
    if (idemKey) {
      const existingOrder = await prisma.membershipTransaction.findFirst({
        where: { shopId, idempotencyKey: idemKey },
      });
      if (existingOrder) {
        return Response.json({
          deduplicated: true,
          transactionId: existingOrder.id,
          orderId: existingOrder.gatewayOrderId,
          checkoutUrl: existingOrder.checkoutUrl,
          amount: existingOrder.amount,
          status: existingOrder.status,
        });
      }
    }

    const policy = await getPlatformPolicy();

    // Calculate coupon discount (verified server-side)
    let discountAmount = 0;
    let appliedCouponCode: string | undefined;
    if (body.couponCode?.trim()) {
      const cCheck = await validateSaasCouponBackend({
        code: body.couponCode,
        shopId,
        planCode: plan.code,
        purchaseAmountInr: basePrice,
      });
      if (!cCheck.valid) {
        return Response.json({ error: cCheck.error }, { status: 400 });
      }
      discountAmount = cCheck.discountAmount;
      appliedCouponCode = cCheck.coupon.code;
    }

    // Calculate upgrade/downgrade credit cleanly if upgrading mid-cycle
    const isPlanSwitch =
      shop.membershipStatus === "ACTIVE" &&
      !body.isRenewal &&
      shop.activePlanCode !== plan.code;

    if (isPlanSwitch && policy.prorationPolicy === "END_OF_CYCLE") {
      const updated = await prisma.shop.update({
        where: { id: shopId },
        data: {
          pendingPlanCode: plan.code,
          scheduledChangeAt: shop.membershipExpiresAt || new Date(),
        },
      });
      return Response.json({
        scheduledAtCycleEnd: true,
        shop: serializeShop(updated),
      });
    }

    const upgradeCreditInr = isPlanSwitch
      ? Math.min(
          Math.max(0, basePrice - discountAmount),
          calculateProrationCredit({
            membershipStatus: shop.membershipStatus,
            lockedPriceInr: shop.lockedPriceInr,
            lockedDurationDays: shop.lockedDurationDays,
            membershipExpiresAt: shop.membershipExpiresAt,
            policy: policy.prorationPolicy,
          })
        )
      : 0;

    const netSubtotal = Math.max(0, basePrice - discountAmount - upgradeCreditInr);
    const taxAmount =
      policy.gstRatePercent > 0
        ? Math.round(netSubtotal * (policy.gstRatePercent / 100) * 100) / 100
        : 0;
    const totalPayable = Math.round((netSubtotal + taxAmount) * 100) / 100;

    // If proration credit + 100% coupon reduces payable to ₹0 cleanly, activate immediately without faking gateway
    if (totalPayable <= 0) {
      const activated = await activateShopMembership({
        shopId,
        planTier: plan.tierKey,
        planCode: plan.code,
        paymentMethod: "MANUAL",
        gateway: "MANUAL",
        providerReference: `credit_${Date.now()}`,
        periodDays: plan.durationDays,
        agreedUnitPriceInr: basePrice,
        amountInrOverride: 0,
        discountAmount,
        upgradeCreditInr,
        taxAmount: 0,
        couponCode: appliedCouponCode,
        isRenewal: Boolean(body.isRenewal),
        notes: "Zero net payable after verified proration credit / coupon",
      });
      const ent = await checkBackendAiEntitlement(shopId);
      return Response.json({
        paid: true,
        zeroPayableCoveredByCredit: true,
        shop: serializeShop(activated.shop),
        entitlement: ent,
      });
    }

    const gateway = policy.activePaymentGateway || "RAZORPAY";
    const pendingTx = await prisma.membershipTransaction.create({
      data: {
        shopId,
        planTier: plan.tierKey,
        planId: plan.id,
        planCode: plan.code,
        planNameSnapshot: plan.name,
        durationDays: plan.durationDays,
        agreedUnitPrice: basePrice,
        discountAmount,
        upgradeCreditInr,
        taxAmount,
        amount: totalPayable,
        currency: "INR",
        status: "PENDING",
        gateway,
        paymentMethod: gateway,
        couponCode: appliedCouponCode ?? null,
        isRenewal: Boolean(body.isRenewal),
        idempotencyKey: idemKey ?? null,
      },
    });

    if (gateway === "STRIPE") {
      const stRes = await createMembershipStripeCheckoutSession({
        transactionId: pendingTx.id,
        shopId,
        shopName: shop.name,
        planTier: plan.tierKey,
        planName: plan.name,
        currency: "INR",
        amount: totalPayable,
        customerEmail: shop.billingEmail || shop.email,
      });
      if (!stRes.configured || !stRes.created) {
        await prisma.membershipTransaction.update({
          where: { id: pendingTx.id },
          data: { status: "FAILED", failureReason: stRes.error || "Stripe unconfigured" },
        });
        return Response.json(
          {
            configured: stRes.configured,
            gateway: "STRIPE",
            missingVars: stRes.missingVars,
            error: stRes.error,
          },
          { status: stRes.configured ? 502 : 503 }
        );
      }
      await prisma.membershipTransaction.update({
        where: { id: pendingTx.id },
        data: {
          gatewayOrderId: stRes.sessionId,
          providerReference: stRes.sessionId,
          checkoutUrl: stRes.checkoutUrl,
        },
      });
      return Response.json({
        gateway: "STRIPE",
        transactionId: pendingTx.id,
        checkoutUrl: stRes.checkoutUrl,
        amount: totalPayable,
      });
    }

    // Default Indian Gateway: Razorpay
    const rzRes = await createRazorpaySubscriptionOrder({
      transactionId: pendingTx.id,
      shopId,
      shopName: shop.name,
      planCode: plan.code,
      planName: plan.name,
      amountInr: totalPayable,
      customerEmail: shop.billingEmail || shop.email,
    });

    if (!rzRes.configured || !rzRes.created) {
      await prisma.membershipTransaction.update({
        where: { id: pendingTx.id },
        data: {
          status: "FAILED",
          failureReason: rzRes.error || "Razorpay not configured",
        },
      });
      return Response.json(
        {
          configured: rzRes.configured,
          gateway: "RAZORPAY",
          missingVars: rzRes.missingVars,
          error: rzRes.error,
        },
        { status: rzRes.configured ? 502 : 503 }
      );
    }

    await prisma.membershipTransaction.update({
      where: { id: pendingTx.id },
      data: {
        gatewayOrderId: rzRes.orderId,
        providerReference: rzRes.orderId,
      },
    });

    return Response.json({
      gateway: "RAZORPAY",
      keyId: rzRes.keyId,
      orderId: rzRes.orderId,
      transactionId: pendingTx.id,
      amount: totalPayable,
      amountPaise: Math.round(totalPayable * 100),
      currency: "INR",
      planName: plan.name,
    });
  }

  return Response.json({ error: "Unsupported subscription action." }, { status: 400 });
}
