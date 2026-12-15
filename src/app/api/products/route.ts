import { requireApiSession } from "@/lib/auth";
import { checkBackendFeatureAccess, checkBackendUsageLimit } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { serializeProduct, slugify } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const products = await prisma.product.findMany({
    where: { shopId: auth.session.activeShopId },
    include: { images: { orderBy: { sortOrder: "asc" } } },
    orderBy: { createdAt: "desc" },
  });

  return Response.json({ products: products.map(serializeProduct) });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;

  const [featCheck, limitCheck] = await Promise.all([
    checkBackendFeatureAccess(shopId, "productCatalog"),
    checkBackendUsageLimit(shopId, "PRODUCTS"),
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
    name?: string;
    categoryId?: string;
    price?: number;
    priceOnRequest?: boolean;
    unit?: string;
    flavors?: string;
    weights?: string;
    isEggless?: boolean;
    ingredients?: string;
    sku?: string;
    leadTimeHours?: number;
    description?: string;
    isAvailable?: boolean;
    isCustomOnly?: boolean;
    trackStock?: boolean;
    stockQty?: number;
    lowStockThreshold?: number;
    costPrice?: number;
    itemGstRate?: number;
    imageUrls?: string[];
  };

  const name = body.name?.trim();
  const priceOnRequest = Boolean(body.priceOnRequest);
  const price = priceOnRequest
    ? Math.max(0, Number(body.price ?? 0) || 0)
    : Number(body.price);
  const unit = body.unit?.trim();
  const categoryId = body.categoryId?.trim();
  const leadTimeHours = Number(body.leadTimeHours ?? 24);

  if (!name || !categoryId || !unit) {
    return Response.json(
      { error: "Name, category, and unit are required." },
      { status: 400 }
    );
  }
  if (!priceOnRequest && (!Number.isFinite(price) || price <= 0)) {
    return Response.json(
      {
        error:
          "Owner price must be greater than 0 unless 'Price on Request' is enabled.",
      },
      { status: 400 }
    );
  }

  const category = await prisma.category.findFirst({
    where: { id: categoryId, shopId },
  });
  if (!category) {
    return Response.json(
      { error: "Selected category does not belong to this shop." },
      { status: 400 }
    );
  }

  const slug = `${slugify(name) || "product"}-${Date.now().toString(36).slice(-4)}`;
  const imageUrls = Array.isArray(body.imageUrls) ? body.imageUrls : [];

  const created = await prisma.product.create({
    data: {
      shopId,
      categoryId,
      name,
      slug,
      sku: body.sku?.trim() || null,
      description: body.description?.trim() || null,
      price: Number.isFinite(price) ? price : 0,
      priceOnRequest: priceOnRequest || price <= 0,
      unit,
      flavors: body.flavors?.trim() || null,
      weights: body.weights?.trim() || null,
      isEggless: Boolean(body.isEggless),
      ingredients: body.ingredients?.trim() || null,
      isAvailable: body.isAvailable ?? true,
      isCustomOnly: body.isCustomOnly ?? false,
      leadTimeHours: Number.isFinite(leadTimeHours) ? leadTimeHours : 24,
      trackStock: Boolean(body.trackStock),
      stockQty: Math.max(0, Math.round(Number(body.stockQty ?? 0) || 0)),
      lowStockThreshold: Math.max(
        0,
        Math.round(Number(body.lowStockThreshold ?? 5) || 5)
      ),
      costPrice:
        body.costPrice !== undefined &&
        body.costPrice !== null &&
        Number.isFinite(Number(body.costPrice)) &&
        Number(body.costPrice) >= 0
          ? Number(body.costPrice)
          : null,
      itemGstRate:
        body.itemGstRate !== undefined &&
        body.itemGstRate !== null &&
        Number.isFinite(Number(body.itemGstRate)) &&
        Number(body.itemGstRate) >= 0
          ? Number(body.itemGstRate)
          : null,
      images: {
        create: imageUrls.map((url, idx) => ({
          shopId,
          url,
          altText: name,
          isPrimary: idx === 0,
          sortOrder: idx + 1,
        })),
      },
    },
    include: { images: { orderBy: { sortOrder: "asc" } } },
  });

  return Response.json({ product: serializeProduct(created) }, { status: 201 });
}
