import { recordSystemEvent } from "@/lib/logger";
import { MEMBERSHIP_GRACE_DAYS } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { verifyStripeWebhookSignature } from "@/lib/services/payments";
import { getSubscriptionPlan } from "@/lib/subscriptions";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");

  if (!verifyStripeWebhookSignature(rawBody, signature)) {
    await recordSystemEvent({
      level: "WARN",
      category: "WEBHOOK",
      summary: "Rejected invalid Stripe payment webhook signature.",
    });
    return Response.json(
      { error: "Invalid Stripe webhook signature or PAYMENT_WEBHOOK_SECRET unset." },
      { status: 400 }
    );
  }

  try {
    const event = JSON.parse(rawBody) as {
      type?: string;
      data?: {
        object?: {
          id?: string;
          metadata?: {
            type?: string;
            orderId?: string;
            shopId?: string;
            transactionId?: string;
            planTier?: string;
          };
          payment_status?: string;
        };
      };
    };

    const obj = event.data?.object;
    const meta = obj?.metadata;
    const shopId = meta?.shopId;
    const sessionId = obj?.id;

    if (!shopId || !sessionId) {
      return Response.json({ received: true });
    }

    // 1. Handle SaaS Membership Payment Lifecycle
    if (meta?.type === "MEMBERSHIP" && meta.transactionId) {
      const plan = getSubscriptionPlan(meta.planTier);
      const now = new Date();
      const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const graceEndsAt = new Date(
        periodEnd.getTime() + MEMBERSHIP_GRACE_DAYS * 24 * 60 * 60 * 1000
      );

      if (event.type === "checkout.session.completed") {
        await prisma.$transaction(async (tx) => {
          await tx.membershipTransaction.updateMany({
            where: {
              id: meta.transactionId,
              shopId,
              providerReference: sessionId,
            },
            data: {
              status: "PAID",
              periodStart: now,
              periodEnd,
            },
          });
          await tx.shop.updateMany({
            where: { id: shopId },
            data: {
              planTier: plan.id,
              membershipStatus: "ACTIVE",
              membershipPaidAt: now,
              membershipExpiresAt: periodEnd,
              membershipGraceEndsAt: graceEndsAt,
              membershipCancelledAt: null,
              membershipPaymentRef: sessionId,
              aiEntitlementActive: plan.aiAutomationIncluded,
              ...(plan.aiAutomationIncluded ? {} : { aiAutomationEnabled: false }),
            },
          });
        });
      } else if (
        event.type === "checkout.session.expired" ||
        event.type === "payment_intent.payment_failed"
      ) {
        await prisma.membershipTransaction.updateMany({
          where: { id: meta.transactionId, shopId },
          data: { status: "FAILED" },
        });
      }

      return Response.json({ received: true });
    }

    // 2. Existing Order Payment Lifecycle
    const orderId = meta?.orderId;
    if (!orderId) {
      return Response.json({ received: true });
    }

    if (event.type === "checkout.session.completed") {
      await prisma.$transaction(async (tx) => {
        await tx.payment.updateMany({
          where: { shopId, orderId, providerReference: sessionId },
          data: { status: "PAID", paidAt: new Date() },
        });
        await tx.order.updateMany({
          where: { id: orderId, shopId },
          data: { paymentStatus: "PAID" },
        });
      });
    } else if (event.type === "checkout.session.expired") {
      await prisma.payment.updateMany({
        where: { shopId, orderId, providerReference: sessionId },
        data: { status: "FAILED" },
      });
    }

    return Response.json({ received: true });
  } catch (err) {
    console.error("Stripe webhook error:", err);
    return Response.json({ error: "Invalid webhook payload." }, { status: 400 });
  }
}
