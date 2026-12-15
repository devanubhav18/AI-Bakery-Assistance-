import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeCustomCake } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const requests = await prisma.customCakeRequest.findMany({
    where: { shopId: auth.session.activeShopId },
    include: {
      customer: true,
      quotations: { orderBy: { createdAt: "desc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  return Response.json({ customCakes: requests.map(serializeCustomCake) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    occasion?: string;
    flavorProfile?: string;
    fillingAndFrosting?: string;
    servings?: number;
    tiers?: number;
    eventDate?: string;
    designNotes?: string;
    dietaryNotes?: string;
    referenceImageUrls?: string[];
  };

  const customerName = body.customerName?.trim();
  const customerPhone = body.customerPhone?.trim();
  const occasion = body.occasion?.trim();
  const flavorProfile = body.flavorProfile?.trim();
  const eventDate = body.eventDate?.trim();
  const designNotes = body.designNotes?.trim();
  const servings = Number(body.servings);
  const tiers = Number(body.tiers ?? 1);

  if (
    !customerName ||
    !customerPhone ||
    !occasion ||
    !flavorProfile ||
    !eventDate ||
    !designNotes ||
    !Number.isFinite(servings) ||
    servings < 1
  ) {
    return Response.json(
      {
        error:
          "Customer name, phone, occasion, flavor, servings, event date, and design notes are required.",
      },
      { status: 400 }
    );
  }

  const refUrls = Array.isArray(body.referenceImageUrls)
    ? body.referenceImageUrls.filter((u) => typeof u === "string" && u.trim())
    : [];

  const created = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { shopId_phone: { shopId, phone: customerPhone } },
      update: {
        fullName: customerName,
        email: body.customerEmail?.trim() || undefined,
      },
      create: {
        shopId,
        fullName: customerName,
        phone: customerPhone,
        email: body.customerEmail?.trim() || null,
      },
    });

    const requestNumber = `CCR-${Date.now().toString(36).toUpperCase().slice(-5)}`;

    return tx.customCakeRequest.create({
      data: {
        shopId,
        customerId: customer.id,
        requestNumber,
        occasion,
        flavorProfile,
        fillingAndFrosting: body.fillingAndFrosting?.trim() || null,
        servings,
        tiers: Number.isFinite(tiers) && tiers >= 1 ? tiers : 1,
        eventDate,
        designNotes,
        referenceImageUrlsJson: JSON.stringify(refUrls),
        dietaryNotes: body.dietaryNotes?.trim() || null,
        status: "NEEDS_OWNER_REVIEW",
      },
      include: { customer: true, quotations: true },
    });
  });

  return Response.json(
    { customCake: serializeCustomCake(created) },
    { status: 201 }
  );
}
