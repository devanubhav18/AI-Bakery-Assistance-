import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInvoice } from "@/lib/serializers";

const VALID_INVOICE_STATUSES = new Set([
  "DRAFT",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "CANCELLED",
  "REFUNDED",
  "VOID",
]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;
  const existing = await prisma.invoice.findFirst({
    where: { id, shopId },
    include: { items: true, payments: true },
  });
  if (!existing) {
    return Response.json({ error: "Invoice not found." }, { status: 404 });
  }

  const body = (await request.json()) as {
    action?: "RECORD_PAYMENT" | "UPDATE_STATUS";
    status?: string;
    paymentMethod?: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "OTHER" | "PAYMENT_LINK";
    paymentAmount?: number;
    paymentReference?: string;
    refundReason?: string;
  };

  // Path A: Collect additional / partial payment (Cashier / Manager / Owner allowed)
  if (body.action === "RECORD_PAYMENT") {
    if (
      existing.status === "REFUNDED" ||
      existing.status === "CANCELLED" ||
      existing.status === "VOID"
    ) {
      return Response.json(
        { error: "Cannot record payment on a cancelled or refunded invoice." },
        { status: 409 }
      );
    }

    const amt = Math.round(Number(body.paymentAmount ?? 0) * 100) / 100;
    if (!Number.isFinite(amt) || amt <= 0) {
      return Response.json(
        { error: "Payment amount must be greater than 0." },
        { status: 400 }
      );
    }

    const method = body.paymentMethod || "CASH";
    if (method === "CARD" || method === "PAYMENT_LINK") {
      return Response.json(
        {
          error:
            "Online Card/Gateway payments must be verified via Stripe Checkout rather than marked manually.",
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      await tx.invoicePayment.create({
        data: {
          shopId,
          invoiceId: existing.id,
          method,
          amount: amt,
          reference: body.paymentReference?.trim() || null,
          status: "PAID",
          collectedByUserId: auth.session.userId,
          collectedByName: auth.session.fullName,
          paidAt: now,
        },
      });

      const nextPaid =
        Math.round(
          Math.min(existing.totalAmount, existing.paidAmount + amt) * 100
        ) / 100;
      const nextBalance =
        Math.round(Math.max(0, existing.totalAmount - nextPaid) * 100) / 100;
      const nextStatus =
        nextBalance <= 0.01 ? "PAID" : nextPaid > 0 ? "PARTIALLY_PAID" : existing.status;

      const inv = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          paidAmount: nextPaid,
          balanceDue: nextBalance,
          status: nextStatus,
          paidAt: nextStatus === "PAID" ? now : existing.paidAt,
          paymentMethod:
            existing.payments.length > 0 && existing.paymentMethod !== method
              ? "SPLIT"
              : method,
        },
        include: { counter: true, items: true, payments: { orderBy: { paidAt: "asc" } } },
      });

      if (existing.orderId) {
        await tx.order.updateMany({
          where: { id: existing.orderId, shopId },
          data: {
            paymentStatus: nextStatus === "PAID" ? "PAID" : "PARTIALLY_PAID",
          },
        });
      }

      await tx.posAuditLog.create({
        data: {
          shopId,
          invoiceId: existing.id,
          actorUserId: auth.session.userId,
          actorName: auth.session.fullName,
          actorRole: auth.session.role,
          action: "PAYMENT_RECORDED",
          summary: `Recorded ${method} ₹${amt} on ${existing.invoiceNumber}; Balance due ₹${nextBalance}.`,
        },
      });

      return inv;
    });

    return Response.json({ invoice: serializeInvoice(updated) });
  }

  // Path B: Status Transition / Refund / Cancel (STRICTLY Owner or Manager!)
  if (auth.session.role !== "OWNER" && auth.session.role !== "MANAGER") {
    return Response.json(
      {
        error:
          "Only Bakery Owner or Manager can finalize refunds, cancellations, or status overrides.",
      },
      { status: 403 }
    );
  }

  if (!body.status || !VALID_INVOICE_STATUSES.has(body.status)) {
    return Response.json(
      { error: "Invalid invoice status." },
      { status: 400 }
    );
  }

  const nextMethod = body.paymentMethod ?? existing.paymentMethod;
  const now = new Date();
  const isRefundOrCancel =
    body.status === "REFUNDED" ||
    body.status === "CANCELLED" ||
    body.status === "VOID";
  const wasAlreadyFinalCancelled =
    existing.status === "REFUNDED" ||
    existing.status === "CANCELLED" ||
    existing.status === "VOID";

  const updated = await prisma.$transaction(async (tx) => {
    const creditNote =
      isRefundOrCancel && !existing.creditNoteNumber
        ? `CN-${existing.invoiceNumber}`
        : existing.creditNoteNumber;

    const inv = await tx.invoice.update({
      where: { id: existing.id },
      data: {
        status: body.status,
        paymentMethod: nextMethod,
        paymentReference:
          body.paymentReference !== undefined
            ? body.paymentReference.trim() || null
            : existing.paymentReference,
        ...(body.status === "PAID"
          ? {
              paidAt: now,
              paidAmount: existing.totalAmount,
              balanceDue: 0,
            }
          : {}),
        refundReason:
          body.refundReason !== undefined
            ? body.refundReason.trim() || null
            : existing.refundReason,
        creditNoteNumber: creditNote,
        refundedAt: isRefundOrCancel ? now : existing.refundedAt,
      },
      include: { counter: true, items: true, payments: { orderBy: { paidAt: "asc" } } },
    });

    if (body.status === "PAID" && existing.paidAmount < existing.totalAmount) {
      const rem = Math.round((existing.totalAmount - existing.paidAmount) * 100) / 100;
      await tx.invoicePayment.create({
        data: {
          shopId,
          invoiceId: existing.id,
          method: nextMethod === "CARD" ? "CASH" : nextMethod,
          amount: rem,
          reference: body.paymentReference?.trim() || null,
          status: "PAID",
          collectedByUserId: auth.session.userId,
          collectedByName: auth.session.fullName,
          paidAt: now,
        },
      });
    }

    // Restore tracked inventory once when a finalized bill is refunded/cancelled
    if (
      isRefundOrCancel &&
      !wasAlreadyFinalCancelled &&
      existing.status !== "DRAFT"
    ) {
      for (const item of existing.items) {
        if (!item.productId) continue;
        if (item.variantId) {
          const variant = await tx.productVariant.findFirst({
            where: { id: item.variantId, shopId },
            select: { id: true, name: true, trackStock: true, stockQty: true },
          });
          if (variant && variant.trackStock) {
            const nextBal = variant.stockQty + item.quantity;
            await tx.productVariant.update({
              where: { id: variant.id },
              data: { stockQty: nextBal },
            });
            await tx.stockMovement.create({
              data: {
                shopId,
                productId: item.productId,
                variantId: variant.id,
                invoiceId: existing.id,
                changeQty: item.quantity,
                reason: "REFUND_RESTORE",
                balanceAfter: nextBal,
                actorUserId: auth.session.userId,
                actorName: auth.session.fullName,
                note: `Restored (${variant.name}) on ${body.status} (${creditNote})`,
              },
            });
            continue;
          }
        }
        const prod = await tx.product.findFirst({
          where: { id: item.productId, shopId },
          select: { id: true, trackStock: true, stockQty: true },
        });
        if (prod && prod.trackStock) {
          const nextBal = prod.stockQty + item.quantity;
          await tx.product.update({
            where: { id: prod.id },
            data: { stockQty: nextBal },
          });
          await tx.stockMovement.create({
            data: {
              shopId,
              productId: prod.id,
              invoiceId: existing.id,
              changeQty: item.quantity,
              reason: "REFUND_RESTORE",
              balanceAfter: nextBal,
              actorUserId: auth.session.userId,
              actorName: auth.session.fullName,
              note: `Restored on ${body.status} (${creditNote})`,
            },
          });
        }
      }
      if (body.status === "REFUNDED") {
        await tx.invoicePayment.updateMany({
          where: { invoiceId: existing.id, shopId, status: "PAID" },
          data: { status: "REFUNDED" },
        });
      }
    }

    if (existing.orderId) {
      if (body.status === "PAID") {
        await tx.order.updateMany({
          where: { id: existing.orderId, shopId },
          data: { paymentStatus: "PAID" },
        });
      } else if (isRefundOrCancel) {
        await tx.order.updateMany({
          where: { id: existing.orderId, shopId },
          data: {
            status: "CANCELLED",
            paymentStatus: body.status === "REFUNDED" ? "REFUNDED" : "PENDING",
          },
        });
        if (body.status === "REFUNDED") {
          await tx.payment.updateMany({
            where: { orderId: existing.orderId, shopId },
            data: { status: "REFUNDED" },
          });
        }
      }
    }

    await tx.posAuditLog.create({
      data: {
        shopId,
        invoiceId: existing.id,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        actorRole: auth.session.role,
        action:
          body.status === "REFUNDED"
            ? "INVOICE_REFUNDED"
            : isRefundOrCancel
              ? "INVOICE_CANCELLED"
              : "PAYMENT_RECORDED",
        summary: `${existing.invoiceNumber} -> ${body.status}${creditNote ? ` (${creditNote})` : ""}${body.refundReason ? ` · Reason: ${body.refundReason}` : ""}`,
      },
    });

    return inv;
  });

  if (isRefundOrCancel && !wasAlreadyFinalCancelled) {
    await invalidateStaleAiDraftsForShop(shopId);
  }

  return Response.json({ invoice: serializeInvoice(updated) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const existing = await prisma.invoice.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json({ error: "Invoice not found." }, { status: 404 });
  }
  if (existing.status !== "DRAFT") {
    return Response.json(
      {
        error:
          "Only DRAFT bills can be deleted. Completed or issued bills must be Cancelled or Refunded.",
      },
      { status: 409 }
    );
  }

  await prisma.invoice.delete({ where: { id: existing.id } });
  return Response.json({ ok: true });
}
