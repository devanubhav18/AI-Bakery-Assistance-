import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import { sanitizeProductImageUrl } from "@/lib/catalog/universalCatalog";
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
    brand?: string | null;
    barcode?: string | null;
    packSize?: string | null;
    mrp?: number | null;
    aliases?: string | null;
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
    showInPos?: boolean;
    showInWhatsapp?: boolean;
    allowAiImageShare?: boolean;
    allowAiPriceShare?: boolean;
    trackStock?: boolean;
    stockQty?: number;
    lowStockThreshold?: number;
    costPrice?: number | null;
    itemGstRate?: number | null;
    imageUrls?: string[];
    variants?: {
      id?: string;
      name: string;
      packSize?: string;
      unit?: string;
      sku?: string;
      barcode?: string;
      mrp?: number | null;
      price: number;
      trackStock?: boolean;
      stockQty?: number;
      lowStockThreshold?: number;
      isDefault?: boolean;
      isAvailable?: boolean;
    }[];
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

  if (body.sku !== undefined && body.sku.trim()) {
    const dupSku = await prisma.product.findFirst({
      where: { shopId, sku: body.sku.trim(), id: { not: existing.id } },
      select: { id: true, name: true },
    });
    if (dupSku) {
      return Response.json(
        { error: `SKU "${body.sku.trim()}" is already used by "${dupSku.name}".` },
        { status: 409 }
      );
    }
  }
  if (body.barcode !== undefined && body.barcode && body.barcode.trim()) {
    const dupBarcode = await prisma.product.findFirst({
      where: { shopId, barcode: body.barcode.trim(), id: { not: existing.id } },
      select: { id: true, name: true },
    });
    if (dupBarcode) {
      return Response.json(
        { error: `Barcode "${body.barcode.trim()}" is already assigned to "${dupBarcode.name}".` },
        { status: 409 }
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (Array.isArray(body.imageUrls)) {
      const safeUrls = body.imageUrls
        .map((u) => sanitizeProductImageUrl(u))
        .filter((u): u is string => Boolean(u));
      await tx.productImage.deleteMany({
        where: { productId: existing.id, shopId },
      });
      if (safeUrls.length > 0) {
        await tx.productImage.createMany({
          data: safeUrls.map((url, idx) => ({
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

    if (Array.isArray(body.variants)) {
      await tx.productVariant.deleteMany({
        where: { productId: existing.id, shopId },
      });
      if (body.variants.length > 0) {
        await tx.productVariant.createMany({
          data: body.variants.map((v, idx) => ({
            shopId,
            productId: existing.id,
            name: v.name.trim(),
            packSize: v.packSize?.trim() || null,
            unit: v.unit?.trim() || body.unit?.trim() || existing.unit,
            sku: v.sku?.trim() || null,
            barcode: v.barcode?.trim() || null,
            mrp:
              v.mrp !== undefined && v.mrp !== null && Number.isFinite(Number(v.mrp)) && Number(v.mrp) >= 0
                ? Number(v.mrp)
                : null,
            price: Math.max(0, Number(v.price) || 0),
            trackStock: Boolean(v.trackStock),
            stockQty: Math.max(0, Math.round(Number(v.stockQty ?? 0) || 0)),
            lowStockThreshold: Math.max(0, Math.round(Number(v.lowStockThreshold ?? 5) || 5)),
            isDefault: v.isDefault ?? idx === 0,
            isAvailable: v.isAvailable ?? true,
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
        brand:
          body.brand !== undefined
            ? body.brand?.trim() || null
            : existing.brand,
        barcode:
          body.barcode !== undefined
            ? body.barcode?.trim() || null
            : existing.barcode,
        packSize:
          body.packSize !== undefined
            ? body.packSize?.trim() || null
            : existing.packSize,
        mrp:
          body.mrp !== undefined
            ? body.mrp === null
              ? null
              : Math.max(0, Number(body.mrp) || 0)
            : existing.mrp,
        aliases:
          body.aliases !== undefined
            ? body.aliases?.trim() || null
            : existing.aliases,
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
        showInPos:
          typeof body.showInPos === "boolean"
            ? body.showInPos
            : existing.showInPos,
        showInWhatsapp:
          typeof body.showInWhatsapp === "boolean"
            ? body.showInWhatsapp
            : existing.showInWhatsapp,
        allowAiImageShare:
          typeof body.allowAiImageShare === "boolean"
            ? body.allowAiImageShare
            : existing.allowAiImageShare,
        allowAiPriceShare:
          typeof body.allowAiPriceShare === "boolean"
            ? body.allowAiPriceShare
            : existing.allowAiPriceShare,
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
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: { orderBy: { sortOrder: "asc" } },
      },
    });
  });

  await invalidateStaleAiDraftsForShop(shopId);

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
  await invalidateStaleAiDraftsForShop(auth.session.activeShopId);
  return Response.json({ ok: true });
}
