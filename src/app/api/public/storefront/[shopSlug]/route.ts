import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { prisma } from "@/lib/prisma";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rateLimit";
import { serializeOrder } from "@/lib/serializers";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ shopSlug: string }> }
) {
  await ensureDatabaseSeeded();
  const { shopSlug } = await params;

  const shop = await prisma.shop.findUnique({
    where: { slug: shopSlug },
    include: {
      categories: {
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
      },
      products: {
        where: { isAvailable: true },
        include: { images: { orderBy: { sortOrder: "asc" } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!shop || !shop.isActive || !shop.miniSiteEnabled) {
    return Response.json(
      { error: "This bakery website is currently unpublished or unavailable." },
      { status: 404 }
    );
  }

  // Record a genuine public storefront visit atomically
  await prisma.shop.update({
    where: { id: shop.id },
    data: { storefrontViews: { increment: 1 } },
  });

  return Response.json({
    shop: {
      name: shop.name,
      slug: shop.slug,
      email: shop.email,
      phone: shop.phone,
      address: shop.address,
      currency: shop.currency || "INR",
      timezone: shop.timezone || "Asia/Kolkata",
      logoUrl: shop.logoUrl,
      instagramHandle: shop.instagramHandle,
      facebookUrl: shop.facebookUrl,
      youtubeUrl: shop.youtubeUrl,
      openingHours: shop.openingHours,
      websiteLayout: shop.websiteLayout,
      footerText: shop.footerText,
      whatsappPhoneNumber: shop.whatsappPhoneNumber,
      publicIntakeEnabled: shop.publicIntakeEnabled,
      miniSiteHeadline: shop.miniSiteHeadline,
      miniSiteAbout: shop.miniSiteAbout,
      miniSiteHeroImageUrl: shop.miniSiteHeroImageUrl,
      miniSiteTheme: shop.miniSiteTheme,
      miniSitePrimaryColor: shop.miniSitePrimaryColor,
      miniSiteAccentColor: shop.miniSiteAccentColor,
      miniSiteShowPrices: shop.miniSiteShowPrices,
      miniSiteAllowOrders: shop.miniSiteAllowOrders,
    },
    categories: shop.categories.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
    })),
    products: shop.products.map((p) => ({
      id: p.id,
      slug: p.slug,
      categoryId: p.categoryId,
      name: p.name,
      description: p.description,
      unit: p.unit,
      isAvailable: p.isAvailable,
      isCustomOnly: p.isCustomOnly,
      leadTimeHours: p.leadTimeHours,
      price:
        shop.miniSiteShowPrices && !p.priceOnRequest && p.price > 0
          ? p.price
          : null,
      images: p.images.map((img) => ({
        id: img.id,
        url: img.url,
        altText: img.altText,
      })),
    })),
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ shopSlug: string }> }
) {
  await ensureDatabaseSeeded();
  const { shopSlug } = await params;

  const rl = await checkRateLimitDistributed({
    key: `public-order:${shopSlug}:${getClientIp(request)}`,
    maxRequests: 15,
    windowMs: 5 * 60 * 1000,
  });
  if (!rl.allowed) {
    return Response.json(
      { error: `Too many order requests. Try again in ${rl.retryAfterSec}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const shop = await prisma.shop.findUnique({ where: { slug: shopSlug } });
  if (!shop || !shop.isActive || !shop.miniSiteEnabled || !shop.miniSiteAllowOrders) {
    return Response.json(
      { error: "Online ordering is not enabled for this storefront." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    deliveryAddress?: string;
    fulfillmentType?: "PICKUP" | "DELIVERY";
    scheduledFor?: string;
    customerNotes?: string;
    idempotencyKey?: string;
    items?: { productId: string; quantity: number }[];
  };

  const customerName = body.customerName?.trim();
  const customerPhone = body.customerPhone?.trim();
  const deliveryAddress = body.deliveryAddress?.trim() || null;
  const fulfillmentType =
    body.fulfillmentType === "DELIVERY" ? "DELIVERY" : "PICKUP";

  if (
    !customerName ||
    !customerPhone ||
    customerPhone.replace(/\D/g, "").length < 7 ||
    !Array.isArray(body.items) ||
    body.items.length === 0
  ) {
    return Response.json(
      { error: "Valid name, mobile number, and at least one product are required." },
      { status: 400 }
    );
  }

  if (fulfillmentType === "DELIVERY" && !deliveryAddress) {
    return Response.json(
      { error: "Delivery address is required for delivery orders." },
      { status: 400 }
    );
  }

  const idempotencyKey = body.idempotencyKey?.trim().slice(0, 80) || null;
  if (idempotencyKey) {
    const duplicate = await prisma.order.findFirst({
      where: { shopId: shop.id, idempotencyKey },
      include: { customer: true, items: true, payments: true },
    });
    if (duplicate) {
      return Response.json({
        deduplicated: true,
        order: serializeOrder(duplicate),
        message: `Order ${duplicate.orderNumber} was already received by ${shop.name}.`,
      });
    }
  }

  // Strictly resolve products from this bakery's catalog and use DB owner prices.
  const productIds = body.items.map((i) => i.productId);
  const catalogProducts = await prisma.product.findMany({
    where: {
      id: { in: productIds },
      shopId: shop.id,
      isAvailable: true,
      isCustomOnly: false,
    },
  });
  const productMap = new Map(catalogProducts.map((p) => [p.id, p]));

  const lineItems: {
    shopId: string;
    productId: string;
    title: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[] = [];

  for (const item of body.items) {
    const product = productMap.get(item.productId);
    const qty = Math.round(Number(item.quantity));
    if (!product || !Number.isInteger(qty) || qty < 1 || qty > 100) {
      return Response.json(
        { error: "One or more selected products or quantities are unavailable." },
        { status: 400 }
      );
    }
    if (product.priceOnRequest || !Number.isFinite(product.price) || product.price <= 0) {
      return Response.json(
        {
          error: `"${product.name}" requires an owner quotation before ordering.`,
        },
        { status: 400 }
      );
    }
    lineItems.push({
      shopId: shop.id,
      productId: product.id,
      title: product.name,
      quantity: qty,
      unitPrice: product.price,
      lineTotal: Number((product.price * qty).toFixed(2)),
    });
  }

  const subtotal = Number(
    lineItems.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2)
  );

  const createdOrder = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { shopId_phone: { shopId: shop.id, phone: customerPhone } },
      update: {
        fullName: customerName,
        ...(body.customerEmail?.trim() ? { email: body.customerEmail.trim() } : {}),
        totalOrders: { increment: 1 },
        lifetimeSpend: { increment: subtotal },
        lastOrderDate: new Date().toLocaleDateString("en-CA", {
          timeZone: shop.timezone || "Asia/Kolkata",
        }),
      },
      create: {
        shopId: shop.id,
        fullName: customerName,
        phone: customerPhone,
        email: body.customerEmail?.trim() || null,
        totalOrders: 1,
        lifetimeSpend: subtotal,
        lastOrderDate: new Date().toLocaleDateString("en-CA", {
          timeZone: shop.timezone || "Asia/Kolkata",
        }),
      },
    });

    const count = await tx.order.count({ where: { shopId: shop.id } });
    const orderNumber = `MW-${1001 + count}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const noteParts = [
      body.customerNotes?.trim(),
      deliveryAddress ? `Delivery Address: ${deliveryAddress}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    return tx.order.create({
      data: {
        shopId: shop.id,
        customerId: customer.id,
        orderNumber,
        source: "MINI_WEBSITE",
        idempotencyKey,
        deliveryAddress,
        status: "PENDING",
        fulfillmentType,
        scheduledFor:
          body.scheduledFor?.trim() ||
          new Date().toLocaleDateString("en-CA", {
            timeZone: shop.timezone || "Asia/Kolkata",
          }),
        subtotal,
        deliveryFee: 0,
        discountAmount: 0,
        totalAmount: subtotal,
        paymentStatus: "PENDING",
        customerNotes:
          noteParts || "Order placed via Public Bakery Website",
        items: { create: lineItems },
      },
      include: { customer: true, items: true, payments: true },
    });
  });

  return Response.json(
    {
      order: serializeOrder(createdOrder),
      message: `Order ${createdOrder.orderNumber} sent to ${shop.name}!`,
    },
    { status: 201 }
  );
}
