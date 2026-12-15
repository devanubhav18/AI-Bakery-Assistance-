import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  serializeInstagramConversation,
  serializeOrder,
} from "@/lib/serializers";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const shopId = auth.session.activeShopId;

  const conv = await prisma.instagramConversation.findFirst({
    where: { id, shopId },
    include: { customer: true },
  });
  if (!conv) {
    return Response.json(
      { error: "Instagram conversation not found in this bakery." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    customerName?: string;
    customerPhone?: string;
    fulfillmentType?: "PICKUP" | "DELIVERY";
    scheduledFor?: string;
    deliveryFee?: number;
    customerNotes?: string;
    items?: { productId: string; quantity: number }[];
  };

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return Response.json(
      { error: "Select at least one catalog product to create the order." },
      { status: 400 }
    );
  }

  const productIds = body.items.map((i) => i.productId);
  const dbProducts = await prisma.product.findMany({
    where: { id: { in: productIds }, shopId },
  });
  const productMap = new Map(dbProducts.map((p) => [p.id, p]));

  const lineItems: {
    shopId: string;
    productId: string;
    title: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[] = [];

  for (const item of body.items) {
    const prod = productMap.get(item.productId);
    const qty = Math.round(Number(item.quantity));
    if (!prod || !Number.isInteger(qty) || qty < 1) {
      return Response.json(
        { error: "One or more selected products do not exist in this bakery." },
        { status: 400 }
      );
    }
    lineItems.push({
      shopId,
      productId: prod.id,
      title: prod.name,
      quantity: qty,
      unitPrice: prod.price,
      lineTotal: Number((prod.price * qty).toFixed(2)),
    });
  }

  const subtotal = Number(
    lineItems.reduce((s, i) => s + i.lineTotal, 0).toFixed(2)
  );
  const deliveryFee =
    body.fulfillmentType === "DELIVERY"
      ? Math.max(0, Number(body.deliveryFee ?? 0))
      : 0;
  const totalAmount = Number((subtotal + deliveryFee).toFixed(2));

  const customerName =
    body.customerName?.trim() ||
    conv.participantName ||
    (conv.participantUsername ? `@${conv.participantUsername}` : "Instagram Customer");
  const customerPhone =
    body.customerPhone?.trim() ||
    conv.customer?.phone ||
    `ig:${conv.participantIgId}`;

  const result = await prisma.$transaction(async (tx) => {
    const customer = conv.customerId
      ? await tx.customer.update({
          where: { id: conv.customerId },
          data: {
            fullName: customerName,
            totalOrders: { increment: 1 },
            lifetimeSpend: { increment: totalAmount },
            lastOrderDate: new Date().toISOString().slice(0, 10),
          },
        })
      : await tx.customer.upsert({
          where: { shopId_phone: { shopId, phone: customerPhone } },
          update: {
            fullName: customerName,
            totalOrders: { increment: 1 },
            lifetimeSpend: { increment: totalAmount },
            lastOrderDate: new Date().toISOString().slice(0, 10),
          },
          create: {
            shopId,
            fullName: customerName,
            phone: customerPhone,
            totalOrders: 1,
            lifetimeSpend: totalAmount,
            lastOrderDate: new Date().toISOString().slice(0, 10),
          },
        });

    const count = await tx.order.count({ where: { shopId } });
    const orderNumber = `IG-${1001 + count}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const order = await tx.order.create({
      data: {
        shopId,
        customerId: customer.id,
        orderNumber,
        source: "INSTAGRAM",
        status: "PENDING",
        fulfillmentType:
          body.fulfillmentType === "DELIVERY" ? "DELIVERY" : "PICKUP",
        scheduledFor:
          body.scheduledFor?.trim() || new Date().toISOString().slice(0, 10),
        subtotal,
        deliveryFee,
        discountAmount: 0,
        totalAmount,
        paymentStatus: "PENDING",
        customerNotes:
          body.customerNotes?.trim() ||
          `Converted from Instagram inquiry (${conv.participantUsername ? `@${conv.participantUsername}` : conv.igThreadId})`,
        items: { create: lineItems },
      },
      include: { customer: true, items: true, payments: true },
    });

    const updatedConv = await tx.instagramConversation.update({
      where: { id: conv.id },
      data: {
        customerId: customer.id,
        convertedOrderId: order.id,
        status: "ORDER_PENDING",
        categoryTag: "ORDER_INQUIRY",
      },
      include: {
        customer: true,
        assignedUser: { select: { id: true, fullName: true } },
        messages: { orderBy: { sentAt: "asc" } },
      },
    });

    return { order, updatedConv };
  });

  return Response.json(
    {
      order: serializeOrder(result.order),
      conversation: serializeInstagramConversation(result.updatedConv),
    },
    { status: 201 }
  );
}
