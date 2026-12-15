import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeProduct, slugify } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;

  const existing = await prisma.product.findFirst({
    where: { id, shopId },
    include: { images: true },
  });
  if (!existing) {
    return Response.json({ error: "Product not found." }, { status: 404 });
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
    costPrice?: number | null;
    itemGstRate?: number | null;
    imageUrls?: string[];
  };

  const nextPriceOnRequest =
    body.priceOnRequest !== undefined
      ? Boolean(body.priceOnRequest)
      : existing.priceOnRequest;

  if (
    body.price !== undefined &&
    !nextPriceOnRequest &&
    (!Number.isFinite(Number(body.price)) || Number(body.price) <= 0)
  ) {
    return Response.json(
      { error: "Owner price must be greater than 0." },
      { status: 400 }
    );
  }

  if (body.categoryId) {
    const cat = await prisma.category.findFirst({
      where: { id: body.categoryId, shopId },
    });
    if (!cat) {
      return Response.json(
        { error: "Category not found in this shop." },
        { status: 400 }
      );
    }
  }

  const nextName = body.name?.trim() || existing.name;

  const updated = await prisma.$transaction(async (tx) => {
    if (Array.isArray(body.imageUrls)) {
      await tx.productImage.deleteMany({
        where: { productId: existing.id, shopId },
      });
      if (body.imageUrls.length > 0) {
        await tx.productImage.createMany({
          data: body.imageUrls.map((url, idx) => ({
            shopId,
            productId: existing.id,
            url,
            altText: nextName,
            isPrimary: idx === 0,
            sortOrder: idx + 1,
          })),
        });
      }
    }

    return tx.product.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        slug:
          nextName === existing.name
            ? existing.slug
            : `${slugify(nextName) || "product"}-${Date.now().toString(36).slice(-4)}`,
        categoryId: body.categoryId ?? existing.categoryId,
        price:
          body.price !== undefined
            ? Math.max(0, Number(body.price) || 0)
            : existing.price,
        priceOnRequest:
          nextPriceOnRequest ||
          (body.price !== undefined && Number(body.price) <= 0),
        unit: body.unit?.trim() ?? existing.unit,
        flavors:
          body.flavors !== undefined
            ? body.flavors.trim() || null
            : existing.flavors,
        weights:
          body.weights !== undefined
            ? body.weights.trim() || null
            : existing.weights,
        isEggless:
          typeof body.isEggless === "boolean"
            ? body.isEggless
            : existing.isEggless,
        ingredients:
          body.ingredients !== undefined
            ? body.ingredients.trim() || null
            : existing.ingredients,
        sku: body.sku !== undefined ? body.sku.trim() || null : existing.sku,
        leadTimeHours:
          body.leadTimeHours !== undefined
            ? Number(body.leadTimeHours)
            : existing.leadTimeHours,
        description:
          body.description !== undefined
            ? body.description.trim() || null
            : existing.description,
        isAvailable: body.isAvailable ?? existing.isAvailable,
        isCustomOnly: body.isCustomOnly ?? existing.isCustomOnly,
        trackStock:
          typeof body.trackStock === "boolean"
            ? body.trackStock
            : existing.trackStock,
        stockQty:
          body.stockQty !== undefined
            ? Math.max(0, Math.round(Number(body.stockQty) || 0))
            : existing.stockQty,
        lowStockThreshold:
          body.lowStockThreshold !== undefined
            ? Math.max(0, Math.round(Number(body.lowStockThreshold) || 0))
            : existing.lowStockThreshold,
        costPrice:
          body.costPrice !== undefined
            ? body.costPrice === null
              ? null
              : Math.max(0, Number(body.costPrice) || 0)
            : existing.costPrice,
        itemGstRate:
          body.itemGstRate !== undefined
            ? body.itemGstRate === null
              ? null
              : Math.max(0, Number(body.itemGstRate) || 0)
            : existing.itemGstRate,
      },
      include: { images: { orderBy: { sortOrder: "asc" } } },
    });
  });

  return Response.json({ product: serializeProduct(updated) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const existing = await prisma.product.findFirst({
    where: { id, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json({ error: "Product not found." }, { status: 404 });
  }

  await prisma.product.delete({ where: { id: existing.id } });
  return Response.json({ ok: true });
}
