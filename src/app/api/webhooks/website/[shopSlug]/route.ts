import crypto from "node:crypto";
import { recordSystemEvent } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { upsertRemoteOrdersForShop } from "@/lib/services/website-sync";
import type { WebsitePlatform } from "@/types/database";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ shopSlug: string }> }
) {
  const { shopSlug } = await params;
  const providedSecret = request.headers.get("x-bakery-webhook-secret")?.trim();

  if (!providedSecret) {
    return Response.json(
      { error: "Missing x-bakery-webhook-secret header." },
      { status: 401 }
    );
  }

  const shop = await prisma.shop.findUnique({
    where: { slug: shopSlug },
    include: { websiteIntegration: true },
  });

  if (!shop || !shop.isActive || !shop.websiteIntegration?.webhookSecret) {
    return Response.json(
      { error: "Website integration webhook is not configured for this bakery." },
      { status: 404 }
    );
  }

  const a = Buffer.from(providedSecret, "utf8");
  const b = Buffer.from(shop.websiteIntegration.webhookSecret, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await recordSystemEvent({
      level: "WARN",
      category: "WEBHOOK",
      shopId: shop.id,
      summary: `Rejected invalid website webhook secret for ${shopSlug}`,
    });
    return Response.json({ error: "Invalid webhook secret." }, { status: 401 });
  }

  const body = (await request.json()) as {
    externalOrderId?: string;
    orderNumber?: string;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    fulfillmentType?: "PICKUP" | "DELIVERY";
    scheduledFor?: string;
    deliveryFee?: number;
    discountAmount?: number;
    customerNotes?: string;
    paymentStatus?: "PENDING" | "PAID";
    items?: {
      externalProductId?: string;
      title: string;
      quantity: number;
      unitPrice: number;
    }[];
  };

  if (!body.externalOrderId || !Array.isArray(body.items) || body.items.length === 0) {
    return Response.json(
      { error: "externalOrderId and at least one item are required." },
      { status: 400 }
    );
  }

  const items = body.items.map((item) => {
    const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
    const price = Math.max(0, Number(item.unitPrice || 0));
    return {
      externalProductId: item.externalProductId,
      title: String(item.title || "Website Item").trim(),
      quantity: qty,
      unitPrice: price,
      lineTotal: Number((qty * price).toFixed(2)),
    };
  });

  const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const deliveryFee = Math.max(0, Number(body.deliveryFee ?? 0));
  const discountAmount = Math.max(0, Number(body.discountAmount ?? 0));
  const totalAmount = Math.max(
    0,
    Number((subtotal + deliveryFee - discountAmount).toFixed(2))
  );

  const platform = shop.websiteIntegration.platform as WebsitePlatform;
  const source =
    platform === "WOOCOMMERCE"
      ? "WOOCOMMERCE"
      : platform === "SHOPIFY"
        ? "SHOPIFY"
        : "CUSTOM_WEBSITE";

  const synced = await upsertRemoteOrdersForShop(shop.id, source, [
    {
      externalOrderId: `wh_${String(body.externalOrderId)}`,
      orderNumberHint: body.orderNumber
        ? `WEB-${body.orderNumber}`
        : `WEB-${String(body.externalOrderId).slice(0, 12)}`,
      customerName: body.customerName?.trim() || "Website Customer",
      customerPhone:
        body.customerPhone?.trim() ||
        body.customerEmail?.trim() ||
        `wh-${body.externalOrderId}`,
      customerEmail: body.customerEmail?.trim() || undefined,
      status: "PENDING",
      paymentStatus: body.paymentStatus === "PAID" ? "PAID" : "PENDING",
      fulfillmentType:
        body.fulfillmentType === "DELIVERY" ? "DELIVERY" : "PICKUP",
      scheduledFor:
        body.scheduledFor?.trim() || new Date().toISOString().slice(0, 10),
      subtotal,
      deliveryFee,
      discountAmount,
      totalAmount,
      customerNotes: body.customerNotes?.trim() || "Website webhook order",
      items,
    },
  ]);

  return Response.json({ received: true, ordersSynced: synced }, { status: 201 });
}
