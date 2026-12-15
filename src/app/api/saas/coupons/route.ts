import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateSaasCouponBackend } from "@/lib/saasPlans";
import { serializeSaasCoupon } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Only Super Admin can list all platform coupons." },
      { status: 403 }
    );
  }

  const coupons = await prisma.saasCoupon.findMany({
    orderBy: { createdAt: "desc" },
  });
  return Response.json({ coupons: coupons.map(serializeSaasCoupon) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    action?: "VALIDATE" | "CREATE";
    code?: string;
    planCode?: string;
    purchaseAmountInr?: number;
    description?: string;
    discountType?: "PERCENT" | "FIXED";
    discountValue?: number;
    maxDiscountInr?: number;
    minPurchaseInr?: number;
    eligiblePlanCsv?: string;
    firstPurchaseOnly?: boolean;
    referralTag?: string;
    maxUses?: number;
    perBakeryLimit?: number;
    startsAt?: string;
    expiresAt?: string;
  };

  if (body.action === "VALIDATE") {
    const check = await validateSaasCouponBackend({
      code: body.code || "",
      shopId: auth.session.activeShopId,
      planCode: body.planCode || "MONTHLY",
      purchaseAmountInr: Number(body.purchaseAmountInr ?? 0),
    });
    if (!check.valid) {
      return Response.json({ valid: false, error: check.error }, { status: 400 });
    }
    return Response.json({
      valid: true,
      coupon: check.coupon,
      discountAmount: check.discountAmount,
    });
  }

  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Only Super Admin can create SaaS coupons." },
      { status: 403 }
    );
  }

  const code = body.code?.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const discountValue = Number(body.discountValue ?? 0);
  if (!code || !Number.isFinite(discountValue) || discountValue <= 0) {
    return Response.json(
      { error: "Coupon code and positive discount value are required." },
      { status: 400 }
    );
  }

  const discountType = body.discountType === "FIXED" ? "FIXED" : "PERCENT";
  if (discountType === "PERCENT" && discountValue > 100) {
    return Response.json(
      { error: "Percentage coupon cannot exceed 100%." },
      { status: 400 }
    );
  }

  const coupon = await prisma.saasCoupon.upsert({
    where: { code },
    update: {
      description: body.description?.trim() || null,
      discountType,
      discountValue,
      maxDiscountInr:
        body.maxDiscountInr && Number(body.maxDiscountInr) > 0
          ? Number(body.maxDiscountInr)
          : null,
      minPurchaseInr: Math.max(0, Number(body.minPurchaseInr ?? 0) || 0),
      eligiblePlanCsv: body.eligiblePlanCsv?.trim() || null,
      firstPurchaseOnly: Boolean(body.firstPurchaseOnly),
      referralTag: body.referralTag?.trim() || null,
      maxUses:
        body.maxUses && Number(body.maxUses) > 0
          ? Math.round(Number(body.maxUses))
          : null,
      perBakeryLimit: Math.max(1, Math.round(Number(body.perBakeryLimit ?? 1))),
      startsAt: body.startsAt ? new Date(body.startsAt) : null,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      isActive: true,
    },
    create: {
      code,
      description: body.description?.trim() || null,
      discountType,
      discountValue,
      maxDiscountInr:
        body.maxDiscountInr && Number(body.maxDiscountInr) > 0
          ? Number(body.maxDiscountInr)
          : null,
      minPurchaseInr: Math.max(0, Number(body.minPurchaseInr ?? 0) || 0),
      eligiblePlanCsv: body.eligiblePlanCsv?.trim() || null,
      firstPurchaseOnly: Boolean(body.firstPurchaseOnly),
      referralTag: body.referralTag?.trim() || null,
      maxUses:
        body.maxUses && Number(body.maxUses) > 0
          ? Math.round(Number(body.maxUses))
          : null,
      perBakeryLimit: Math.max(1, Math.round(Number(body.perBakeryLimit ?? 1))),
      startsAt: body.startsAt ? new Date(body.startsAt) : null,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      isActive: true,
    },
  });

  return Response.json({ coupon: serializeSaasCoupon(coupon) }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return Response.json({ error: "Coupon id required." }, { status: 400 });
  }
  await prisma.saasCoupon.delete({ where: { id } }).catch(() => null);
  return Response.json({ deleted: true });
}
