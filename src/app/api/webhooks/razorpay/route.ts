import { activateShopMembership, cancelShopMembership } from "@/lib/membership";
import { recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { emitSaasNotification } from "@/lib/saasPlans";
import { verifyRazorpayWebhookSignature } from "@/lib/services/saasPayments";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    await recordSystemEvent({
      level: "WARN",
      category: "WEBHOOK",
      summary: "Rejected Razorpay webhook with invalid or unconfigured signature.",
    });
    return Response.json(
      {
        error:
          "Invalid Razorpay webhook signature or RAZORPAY_WEBHOOK_SECRET not configured.",
      },
      { status: 400 }
    );
  }

  try {
    const event = JSON.parse(rawBody) as {
      id?: string;
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            method?: string;
            amount?: number;
            error_description?: string;
            notes?: {
              transactionId?: string;
              shopId?: string;
              planCode?: string;
            };
          };
        };
        refund?: {
          entity?: {
            id?: string;
            payment_id?: string;
            amount?: number;
          };
        };
      };
    };

    const eventType = event.event || "unknown";
    const payEntity = event.payload?.payment?.entity;
    const refEntity = event.payload?.refund?.entity;
    const eventId =
      request.headers.get("x-razorpay-event-id") ||
      event.id ||
      `${eventType}:${payEntity?.id || refEntity?.id || rawBody.slice(0, 32)}`;

    // Strict idempotency guard for webhook retries / duplicates
    const existingEv = await prisma.saasWebhookEvent.findFirst({
      where: { gateway: "RAZORPAY", eventId },
    });
    if (existingEv) {
      return Response.json({ received: true, deduplicated: true });
    }

    await prisma.saasWebhookEvent.create({
      data: {
        gateway: "RAZORPAY",
        eventId,
        eventType,
        shopId: payEntity?.notes?.shopId ?? null,
      },
    });

    if (
      (eventType === "payment.captured" ||
        eventType === "order.paid" ||
        eventType === "subscription.charged") &&
      payEntity
    ) {
      const txRow = await prisma.membershipTransaction.findFirst({
        where: {
          OR: [
            ...(payEntity.notes?.transactionId
              ? [{ id: payEntity.notes.transactionId }]
              : []),
            ...(payEntity.order_id
              ? [{ gatewayOrderId: payEntity.order_id }]
              : []),
          ],
        },
      });

      if (txRow && txRow.status !== "PAID") {
        await activateShopMembership({
          shopId: txRow.shopId,
          planTier: txRow.planTier,
          planCode: txRow.planCode || payEntity.notes?.planCode || undefined,
          paymentMethod: "RAZORPAY",
          gateway: "RAZORPAY",
          gatewayOrderId: payEntity.order_id ?? txRow.gatewayOrderId ?? undefined,
          gatewayPaymentId: payEntity.id,
          providerReference: payEntity.id,
          periodDays: txRow.durationDays ?? undefined,
          agreedUnitPriceInr: txRow.agreedUnitPrice ?? txRow.amount,
          amountInrOverride: txRow.amount,
          discountAmount: txRow.discountAmount,
          upgradeCreditInr: txRow.upgradeCreditInr,
          taxAmount: txRow.taxAmount,
          couponCode: txRow.couponCode ?? undefined,
          isRenewal: eventType === "subscription.charged" || txRow.isRenewal,
          existingTxId: txRow.id,
        });
      }
      return Response.json({ received: true });
    }

    if (eventType === "payment.failed" && payEntity) {
      const txRow = await prisma.membershipTransaction.findFirst({
        where: {
          OR: [
            ...(payEntity.notes?.transactionId
              ? [{ id: payEntity.notes.transactionId }]
              : []),
            ...(payEntity.order_id
              ? [{ gatewayOrderId: payEntity.order_id }]
              : []),
          ],
        },
      });
      if (txRow) {
        await prisma.membershipTransaction.update({
          where: { id: txRow.id },
          data: {
            status: "FAILED",
            gatewayPaymentId: payEntity.id ?? null,
            failureReason:
              payEntity.error_description || "Payment declined by Razorpay",
          },
        });
        await emitSaasNotification({
          shopId: txRow.shopId,
          eventKey: "PAYMENT_FAILED",
          vars: {
            amount: `₹${txRow.amount}`,
            planName: txRow.planNameSnapshot || txRow.planTier,
            reason: payEntity.error_description || "Payment declined",
          },
        }).catch(() => {});
      }
      return Response.json({ received: true });
    }

    if (eventType === "refund.processed" && refEntity?.payment_id) {
      const txRow = await prisma.membershipTransaction.findFirst({
        where: { gatewayPaymentId: refEntity.payment_id },
      });
      if (txRow) {
        const refInr = refEntity.amount ? refEntity.amount / 100 : txRow.amount;
        await prisma.membershipTransaction.update({
          where: { id: txRow.id },
          data: {
            status: "REFUNDED",
            refundAmount: refInr,
            refundReference: refEntity.id ?? null,
            refundedAt: new Date(),
          },
        });
      }
      return Response.json({ received: true });
    }

    if (eventType === "subscription.cancelled" && payEntity?.notes?.shopId) {
      await cancelShopMembership(payEntity.notes.shopId);
      return Response.json({ received: true });
    }

    return Response.json({ received: true });
  } catch (err) {
    console.error("Razorpay webhook error:", err);
    return Response.json({ error: "Invalid Razorpay webhook JSON." }, { status: 400 });
  }
}
