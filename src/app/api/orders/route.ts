import { requireApiSession } from "@/lib/auth";
import { checkBackendFeatureAccess, checkBackendUsageLimit } from "@/lib/membership";
import { parsePagination } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import { serializeOrder } from "@/lib/serializers";

export async function GET(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { take, skip, limit, offset } = parsePagination(request);
  const orders = await prisma.order.findMany({
    where: { shopId: auth.session.activeShopId },
    include: {
      customer: true,
      items: true,
      payments: { orderBy: { createdAt: "desc" } },
    },
    orderBy: { createdAt: "desc" },
    take,
    skip,
  });

  return Response.json({
    orders: orders.map(serializeOrder),
    pagination: { limit, offset, count: orders.length },
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;

  const [featCheck, limitCheck] = await Promise.all([
    checkBackendFeatureAccess(shopId, "orderManagement"),
    checkBackendUsageLimit(shopId, "ORDERS_MONTHLY"),
  ]);
  if (!featCheck.allowed) {
    return Response.json(
      { error: featCheck.reason, upgradeRequired: true },
      { status: 403 }
    );
  }
  if (!limitCheck.allowed) {
    return Response.json(
      { error: limitCheck.reason, upgradeRequired: true },
      { status: 403 }
    );
  }

  const body = (await request.json()) as {
    customerId?: string;
    fulfillmentType?: "PICKUP" | "DELIVERY";
    scheduledFor?: string;
    deliveryFee?: number;
    customerNotes?: string;
    items?: { productId: string; quantity: number }[];
  };

  if (!body.customerId || !Array.isArray(body.items) || body.items.length === 0) {
    return Response.json(
      { error: "Customer and at least one product item are required." },
      { status: 400 }
    );
  }

  const customer = await prisma.customer.findFirst({
    where: { id: body.customerId, shopId },
  });
  if (!customer) {
    return Response.json(
      { error: "Customer not found in this bakery tenant." },
      { status: 404 }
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
    const qty = Number(item.quantity);
    if (!prod) {
      return Response.json(
        { error: "One or more selected products do not exist in this shop." },
        { status: 400 }
      );
    }
    if (prod.priceOnRequest || !Number.isFinite(prod.price) || prod.price <= 0) {
      return Response.json(
        {
          error: `"${prod.name}" has no fixed saved price (Price on Request). Enter an owner price first instead of creating a zero-rupee order.`,
        },
        { status: 400 }
      );
    }
    if (!Number.isInteger(qty) || qty < 1) {
      return Response.json(
        { error: `Invalid quantity for ${prod.name}.` },
        { status: 400 }
      );
    }
    const lineTotal = Number((prod.price * qty).toFixed(2));
    lineItems.push({
      shopId,
      productId: prod.id,
      title: prod.name,
      quantity: qty,
      unitPrice: prod.price,
      lineTotal,
    });
  }

  const subtotal = Number(
    lineItems.reduce((sum, i) => sum + i.lineTotal, 0).toFixed(2)
  );
  const deliveryFee =
    body.fulfillmentType === "DELIVERY"
      ? Math.max(0, Number(body.deliveryFee ?? 0))
      : 0;
  const totalAmount = Number((subtotal + deliveryFee).toFixed(2));
  const orderNumber = `ORD-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const scheduledFor =
    body.scheduledFor?.trim() || new Date().toISOString().slice(0, 16).replace("T", " ");

  const created = await prisma.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        shopId,
        customerId: customer.id,
        orderNumber,
        status: "PENDING",
        fulfillmentType:
          body.fulfillmentType === "DELIVERY" ? "DELIVERY" : "PICKUP",
        scheduledFor,
        subtotal,
        deliveryFee,
        totalAmount,
        paymentStatus: "PENDING",
        customerNotes: body.customerNotes?.trim() || null,
        items: { create: lineItems },
      },
      include: { customer: true, items: true, payments: true },
    });

    await tx.customer.update({
      where: { id: customer.id },
      data: {
        totalOrders: { increment: 1 },
        lifetimeSpend: { increment: totalAmount },
        lastOrderDate: new Date().toISOString().slice(0, 10),
      },
    });

    return order;
  });

  return Response.json({ order: serializeOrder(created) }, { status: 201 });
}
