import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { prisma } from "@/lib/prisma";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rateLimit";
import { serializeCustomCake } from "@/lib/serializers";

export async function GET(request: Request) {
  await ensureDatabaseSeeded();
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("shopSlug")?.trim();

  // Never enumerate all bakery tenants on a public endpoint
  if (!slug) {
    return Response.json(
      { error: "shopSlug query parameter is required." },
      { status: 400 }
    );
  }

  const shop = await prisma.shop.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      currency: true,
      isActive: true,
      publicIntakeEnabled: true,
    },
  });

  if (!shop || !shop.isActive || !shop.publicIntakeEnabled) {
    return Response.json(
      { error: "Bakery public custom cake form is unavailable." },
      { status: 404 }
    );
  }

  return Response.json({ shop });
}

export async function POST(request: Request) {
  await ensureDatabaseSeeded();
  const body = (await request.json()) as {
    shopSlug?: string;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    occasion?: string;
    flavorProfile?: string;
    fillingAndFrosting?: string;
    servings?: number;
    weight?: string;
    tiers?: number;
    eventDate?: string;
    deliveryTime?: string;
    cakeMessage?: string;
    designNotes?: string;
    dietaryNotes?: string;
    source?: string;
    referenceImageUrls?: string[];
  };

  const shopSlug = body.shopSlug?.trim();
  if (!shopSlug) {
    return Response.json({ error: "shopSlug is required." }, { status: 400 });
  }

  const rl = await checkRateLimitDistributed({
    key: `public-cake:${shopSlug}:${getClientIp(request)}`,
    maxRequests: 10,
    windowMs: 5 * 60 * 1000,
  });
  if (!rl.allowed) {
    return Response.json(
      { error: `Too many requests. Please try again in ${rl.retryAfterSec}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const shop = await prisma.shop.findUnique({ where: { slug: shopSlug } });
  if (
    !shop ||
    !shop.isActive ||
    (!shop.publicIntakeEnabled && !shop.miniSiteEnabled)
  ) {
    return Response.json(
      { error: "Bakery public intake is not enabled or not found." },
      { status: 404 }
    );
  }

  const customerName = body.customerName?.trim();
  const customerPhone = body.customerPhone?.trim();
  const occasion = body.occasion?.trim() || "Custom Celebration";
  const flavorProfile = body.flavorProfile?.trim();
  const eventDate = body.eventDate?.trim();
  const weight = body.weight?.trim() || null;
  const deliveryTime = body.deliveryTime?.trim() || null;
  const cakeMessage = body.cakeMessage?.trim() || null;
  const designNotes =
    body.designNotes?.trim() ||
    (cakeMessage ? `Message on cake: "${cakeMessage}"` : "Custom design inquiry");
  const servings = Number(body.servings || 10);
  const tiers = Number(body.tiers ?? 1);

  if (
    !customerName ||
    !customerPhone ||
    customerPhone.replace(/\D/g, "").length < 7 ||
    !flavorProfile ||
    !eventDate
  ) {
    return Response.json(
      { error: "Customer name, valid mobile number, flavor, and delivery date are required." },
      { status: 400 }
    );
  }

  // Only accept uploaded image URLs belonging to this tenant directory (prevent cross-tenant injection)
  const expectedPrefix = `/uploads/${shop.id.replace(/[^a-zA-Z0-9_-]/g, "")}/`;
  const refUrls = Array.isArray(body.referenceImageUrls)
    ? body.referenceImageUrls.filter(
        (u) => typeof u === "string" && u.trim().startsWith(expectedPrefix)
      )
    : [];

  const created = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { shopId_phone: { shopId: shop.id, phone: customerPhone } },
      update: {
        fullName: customerName,
        email: body.customerEmail?.trim() || undefined,
      },
      create: {
        shopId: shop.id,
        fullName: customerName,
        phone: customerPhone,
        email: body.customerEmail?.trim() || null,
      },
    });

    const requestNumber = `CCR-${Date.now().toString(36).toUpperCase().slice(-5)}`;

    // Strict Owner-Controlled Pricing: NEVER generate an estimated price automatically.
    return tx.customCakeRequest.create({
      data: {
        shopId: shop.id,
        customerId: customer.id,
        requestNumber,
        occasion,
        flavorProfile,
        fillingAndFrosting: body.fillingAndFrosting?.trim() || null,
        servings: Number.isFinite(servings) && servings >= 1 ? servings : 10,
        weight,
        tiers: Number.isFinite(tiers) && tiers >= 1 ? tiers : 1,
        eventDate,
        deliveryTime,
        cakeMessage,
        designNotes,
        source: body.source === "MINI_WEBSITE" ? "MINI_WEBSITE" : "PUBLIC_FORM",
        referenceImageUrlsJson: JSON.stringify(refUrls),
        dietaryNotes: body.dietaryNotes?.trim() || null,
        status: "NEEDS_OWNER_REVIEW",
      },
      include: { customer: true, quotations: true },
    });
  });

  return Response.json(
    {
      customCake: serializeCustomCake(created),
      message:
        "Your custom cake request has been submitted for bakery owner review. Official pricing will be sent once approved by the owner.",
    },
    { status: 201 }
  );
}
