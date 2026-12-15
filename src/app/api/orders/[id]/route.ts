import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeOrder } from "@/lib/serializers";
import { sendWhatsAppTextMessage } from "@/lib/services/whatsapp";

const VALID_ORDER_STATUSES = new Set([
  "PENDING",
  "CONFIRMED",
  "IN_BAKING",
  "READY_FOR_PICKUP",
  "OUT_FOR_DELIVERY",
  "COMPLETED",
  "CANCELLED",
]);

const VALID_PAYMENT_STATUSES = new Set([
  "PENDING",
  "PARTIALLY_PAID",
  "PAID",
  "FAILED",
  "REFUNDED",
]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;

  const existing = await prisma.order.findFirst({
    where: { id, shopId },
    include: { customer: true, shop: true },
  });
  if (!existing) {
    return Response.json({ error: "Order not found." }, { status: 404 });
  }

  const body = (await request.json()) as {
    status?: string;
    paymentStatus?: string;
    notifyCustomer?: boolean;
  };

  if (body.status && !VALID_ORDER_STATUSES.has(body.status)) {
    return Response.json({ error: "Invalid order status." }, { status: 400 });
  }
  if (body.paymentStatus && !VALID_PAYMENT_STATUSES.has(body.paymentStatus)) {
    return Response.json(
      { error: "Invalid payment status." },
      { status: 400 }
    );
  }

  const updated = await prisma.order.update({
    where: { id: existing.id },
    data: {
      status: body.status ?? existing.status,
      paymentStatus: body.paymentStatus ?? existing.paymentStatus,
    },
    include: {
      customer: true,
      items: true,
      payments: { orderBy: { createdAt: "desc" } },
    },
  });

  let notificationResult: {
    attempted: boolean;
    sent: boolean;
    message?: string;
  } = { attempted: false, sent: false };

  if (body.notifyCustomer && body.status && existing.customer?.phone) {
    const label = body.status.replaceAll("_", " ").toLowerCase();
    const text = `Hello ${existing.customer.fullName}, your order ${existing.orderNumber} at ${existing.shop.name} is now ${label}.`;
    const waRes = await sendWhatsAppTextMessage(existing.customer.phone, text);
    notificationResult = {
      attempted: true,
      sent: waRes.sent,
      message: waRes.sent
        ? "WhatsApp notification sent."
        : waRes.error || "WhatsApp credentials not configured.",
    };
  }

  return Response.json({
    order: serializeOrder(updated),
    notification: notificationResult,
  });
}
