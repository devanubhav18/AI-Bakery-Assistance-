import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createStripeCheckoutSession } from "@/lib/services/payments";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as { orderId?: string };

  if (!body.orderId) {
    return Response.json({ error: "orderId is required." }, { status: 400 });
  }

  const order = await prisma.order.findFirst({
    where: { id: body.orderId, shopId },
    include: { customer: true, shop: true },
  });
  if (!order) {
    return Response.json({ error: "Order not found." }, { status: 404 });
  }
  if (order.paymentStatus === "PAID") {
    return Response.json(
      { error: "This order is already marked as paid." },
      { status: 409 }
    );
  }

  const result = await createStripeCheckoutSession({
    orderId: order.id,
    orderNumber: order.orderNumber,
    shopId,
    currency: order.shop.currency || "INR",
    amount: order.totalAmount,
    customerEmail: order.customer.email ?? undefined,
    description: `${order.shop.name} — Order ${order.orderNumber}`,
  });

  if (!result.configured) {
    return Response.json(
      {
        error: result.error,
        configured: false,
        missingVars: result.missingVars,
      },
      { status: 503 }
    );
  }

  if (!result.created || !result.sessionId || !result.checkoutUrl) {
    return Response.json(
      { error: result.error || "Failed to create Stripe checkout session." },
      { status: 502 }
    );
  }

  const payment = await prisma.payment.create({
    data: {
      shopId,
      orderId: order.id,
      amount: order.totalAmount,
      currency: order.shop.currency || "INR",
      method: "CARD",
      status: "PENDING",
      providerReference: result.sessionId,
      checkoutUrl: result.checkoutUrl,
    },
  });

  return Response.json({
    checkoutUrl: result.checkoutUrl,
    paymentId: payment.id,
  });
}
