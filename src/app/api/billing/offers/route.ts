import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeCouponOffer } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const offers = await prisma.couponOffer.findMany({
    where: { shopId: auth.session.activeShopId },
    orderBy: { createdAt: "desc" },
  });
  return Response.json({ offers: offers.map(serializeCouponOffer) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    code?: string;
    description?: string;
    discountType?: "PERCENT" | "FIXED";
    discountValue?: number;
    maxDiscountInr?: number;
    minOrderInr?: number;
  };

  const code = body.code?.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const discountValue = Number(body.discountValue ?? 0);
  if (!code || !Number.isFinite(discountValue) || discountValue <= 0) {
    return Response.json(
      { error: "Valid offer code and positive discount value are required." },
      { status: 400 }
    );
  }

  const discountType = body.discountType === "FIXED" ? "FIXED" : "PERCENT";
  if (discountType === "PERCENT" && discountValue > 100) {
    return Response.json(
      { error: "Percentage discount cannot exceed 100%." },
      { status: 400 }
    );
  }

  const offer = await prisma.couponOffer.upsert({
    where: { shopId_code: { shopId, code } },
    update: {
      description: body.description?.trim() || null,
      discountType,
      discountValue,
      maxDiscountInr:
        body.maxDiscountInr !== undefined && Number(body.maxDiscountInr) > 0
          ? Number(body.maxDiscountInr)
          : null,
      minOrderInr: Math.max(0, Number(body.minOrderInr ?? 0) || 0),
      isActive: true,
    },
    create: {
      shopId,
      code,
      description: body.description?.trim() || null,
      discountType,
      discountValue,
      maxDiscountInr:
        body.maxDiscountInr !== undefined && Number(body.maxDiscountInr) > 0
          ? Number(body.maxDiscountInr)
          : null,
      minOrderInr: Math.max(0, Number(body.minOrderInr ?? 0) || 0),
      isActive: true,
    },
  });

  return Response.json({ offer: serializeCouponOffer(offer) }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return Response.json({ error: "Offer id is required." }, { status: 400 });
  }

  const existing = await prisma.couponOffer.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json({ error: "Offer not found." }, { status: 404 });
  }

  await prisma.couponOffer.delete({ where: { id: existing.id } });
  return Response.json({ deleted: true });
}
