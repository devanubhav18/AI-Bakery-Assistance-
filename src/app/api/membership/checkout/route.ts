import { requireApiSession } from "@/lib/auth";
import {
  activateShopMembership,
  checkBackendAiEntitlement,
  getMembershipUsageSummary,
  isTestSubscriptionModeAllowed,
} from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { serializeShop } from "@/lib/serializers";
import { createMembershipStripeCheckoutSession } from "@/lib/services/payments";
import { getPlanAmountForCurrency, getSubscriptionPlan } from "@/lib/subscriptions";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const body = (await request.json()) as {
    planTier?: "STARTER" | "PRO_SAAS" | "ENTERPRISE";
    mode?: "STRIPE" | "TEST_ACTIVATION";
    testOutcome?: "PAID" | "FAILED";
  };

  const planTier =
    body.planTier === "STARTER" ||
    body.planTier === "PRO_SAAS" ||
    body.planTier === "ENTERPRISE"
      ? body.planTier
      : "PRO_SAAS";
  const plan = getSubscriptionPlan(planTier);
  const amount = getPlanAmountForCurrency(plan, shop.currency || "INR");

  // Development / Test Subscription Flow (only allowed when Stripe is unconfigured in non-prod or explicit env flag)
  if (body.mode === "TEST_ACTIVATION") {
    if (!isTestSubscriptionModeAllowed()) {
      return Response.json(
        {
          error:
            "Test subscription bypass is disabled in production when live payments are configured.",
        },
        { status: 403 }
      );
    }

    if (body.testOutcome === "FAILED") {
      await prisma.$transaction(async (tx) => {
        await tx.membershipTransaction.create({
          data: {
            shopId,
            planTier: plan.id,
            amount,
            currency: shop.currency || "INR",
            status: "FAILED",
            paymentMethod: "TEST_MODE",
            providerReference: `test_fail_${Date.now()}`,
          },
        });
        await tx.shop.update({
          where: { id: shopId },
          data: {
            planTier: plan.id,
            membershipStatus: "PENDING_PAYMENT",
            aiEntitlementActive: false,
            aiAutomationEnabled: false,
          },
        });
      });

      const [entitlementRes, summary] = await Promise.all([
        checkBackendAiEntitlement(shopId),
        getMembershipUsageSummary(shopId),
      ]);

      return Response.json(
        {
          paid: false,
          error:
            "Test membership payment failed. AI automation remains deactivated until payment succeeds.",
          shop: entitlementRes.shop ? serializeShop(entitlementRes.shop) : undefined,
          entitlement: entitlementRes,
          transactions: summary.transactions,
        },
        { status: 402 }
      );
    }

    const activated = await activateShopMembership({
      shopId,
      planTier: plan.id,
      paymentMethod: "TEST_MODE",
      providerReference: `test_sub_${Date.now()}`,
    });

    const [entitlementRes, summary] = await Promise.all([
      checkBackendAiEntitlement(shopId),
      getMembershipUsageSummary(shopId),
    ]);

    return Response.json({
      paid: true,
      testMode: true,
      shop: serializeShop(activated.shop),
      entitlement: entitlementRes,
      transactions: summary.transactions,
    });
  }

  // Real Stripe Checkout Flow
  const pendingTx = await prisma.membershipTransaction.create({
    data: {
      shopId,
      planTier: plan.id,
      amount,
      currency: shop.currency || "INR",
      status: "PENDING",
      paymentMethod: "STRIPE",
    },
  });

  const stripeRes = await createMembershipStripeCheckoutSession({
    transactionId: pendingTx.id,
    shopId,
    shopName: shop.name,
    planTier: plan.id,
    planName: plan.name,
    currency: shop.currency || "INR",
    amount,
    customerEmail: shop.billingEmail || shop.email,
  });

  if (!stripeRes.configured) {
    await prisma.membershipTransaction.update({
      where: { id: pendingTx.id },
      data: { status: "FAILED" },
    });
    return Response.json(
      {
        configured: false,
        error: stripeRes.error,
        missingVars: stripeRes.missingVars,
        testModeAllowed: isTestSubscriptionModeAllowed(),
      },
      { status: 503 }
    );
  }

  if (!stripeRes.created || !stripeRes.checkoutUrl || !stripeRes.sessionId) {
    await prisma.membershipTransaction.update({
      where: { id: pendingTx.id },
      data: { status: "FAILED" },
    });
    return Response.json(
      { error: stripeRes.error || "Failed to initiate membership checkout." },
      { status: 502 }
    );
  }

  await prisma.membershipTransaction.update({
    where: { id: pendingTx.id },
    data: {
      providerReference: stripeRes.sessionId,
      checkoutUrl: stripeRes.checkoutUrl,
    },
  });

  return Response.json({
    checkoutUrl: stripeRes.checkoutUrl,
    transactionId: pendingTx.id,
  });
}
