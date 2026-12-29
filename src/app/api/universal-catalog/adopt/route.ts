import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import {
  ensureUniversalCatalogSeeded,
  sanitizeProductImageUrl,
} from "@/lib/catalog/universalCatalog";
import { checkBackendFeatureAccess, checkBackendUsageLimit } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { serializeCategory, serializeProduct, slugify } from "@/lib/serializers";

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

  await ensureUniversalCatalogSeeded();

  const body = (await request.json()) as {
    universalProductId?: string;
    categoryId?: string;
    sellingPrice?: number;
    costPrice?: number;
    itemGstRate?: number;
    priceOnRequest?: boolean;
    shopSku?: string;
    trackStock?: boolean;
    stockQty?: number;
    lowStockThreshold?: number;
    isAvailable?: boolean;
    showInPos?: boolean;
    showInWhatsapp?: boolean;
    allowAiImageShare?: boolean;
    allowAiPriceShare?: boolean;
    variants?: {
      name: string;
      packSize?: string;
      unit?: string;
      sku?: string;
      barcode?: string;
      mrp?: number;
      imageUrl?: string;
      sellingPrice: number;
      trackStock?: boolean;
      stockQty?: number;
    }[];
  };

  if (!body.universalProductId?.trim()) {
    return Response.json(
      { error: "universalProductId is required." },
      { status: 400 }
    );
  }

  const master = await prisma.universalProduct.findUnique({
    where: { id: body.universalProductId.trim() },
  });
  if (!master || !master.isActive) {
    return Response.json(
      { error: "Universal catalog product not found or discontinued." },
      { status: 404 }
    );
  }

  // Strictly enforce owner-set selling price; NEVER assume MRP === selling price
  const priceOnRequest = Boolean(body.priceOnRequest);
  const sellingPrice = Number(body.sellingPrice);
  if (!priceOnRequest && (!Number.isFinite(sellingPrice) || sellingPrice <= 0)) {
    return Response.json(
      {
        error:
          "Shop selling price (> 0) is required. MRP is reference-only and is never automatically copied as selling price.",
      },
      { status: 400 }
    );
  }

  const costPrice =
    body.costPrice !== undefined &&
    body.costPrice !== null &&
    Number.isFinite(Number(body.costPrice)) &&
    Number(body.costPrice) >= 0
      ? Number(body.costPrice)
      : null;

  const itemGstRate =
    body.itemGstRate !== undefined &&
    body.itemGstRate !== null &&
    Number.isFinite(Number(body.itemGstRate)) &&
    Number(body.itemGstRate) >= 0 &&
    Number(body.itemGstRate) <= 100
      ? Number(body.itemGstRate)
      : null;

  const existingAdopted = await prisma.product.findFirst({
    where: { shopId, masterProductId: master.id },
    select: { id: true, name: true },
  });
  if (existingAdopted) {
    return Response.json(
      { error: `"${existingAdopted.name}" is already active in your shop catalog.` },
      { status: 409 }
    );
  }

  const shopSku = body.shopSku?.trim() || master.sku || null;
  if (shopSku) {
    const dupSku = await prisma.product.findFirst({
      where: { shopId, sku: shopSku },
      select: { id: true, name: true },
    });
    if (dupSku) {
      return Response.json(
        { error: `SKU "${shopSku}" is already used by "${dupSku.name}" in your shop.` },
        { status: 409 }
      );
    }
  }

  if (master.barcode) {
    const dupBc = await prisma.product.findFirst({
      where: { shopId, barcode: master.barcode },
      select: { id: true, name: true },
    });
    if (dupBc) {
      return Response.json(
        { error: `Barcode "${master.barcode}" is already assigned to "${dupBc.name}" in your shop.` },
        { status: 409 }
      );
    }
  }

  const incomingVariants = Array.isArray(body.variants) ? body.variants : [];
  for (const v of incomingVariants) {
    if (!priceOnRequest && (!Number.isFinite(Number(v.sellingPrice)) || Number(v.sellingPrice) <= 0)) {
      return Response.json(
        { error: `Variant "${v.name}" requires an explicit selling price > 0.` },
        { status: 400 }
      );
    }
    const vBarcode = v.barcode?.trim();
    if (vBarcode) {
      const dupVarBc = await prisma.productVariant.findFirst({
        where: { shopId, barcode: vBarcode },
        select: { id: true, name: true },
      });
      if (dupVarBc) {
        return Response.json(
          { error: `Variant barcode "${vBarcode}" is already assigned to "${dupVarBc.name}" in your shop.` },
          { status: 409 }
        );
      }
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    let targetCategory = body.categoryId
      ? await tx.category.findFirst({
          where: { id: body.categoryId, shopId },
          include: { _count: { select: { products: true } } },
        })
      : null;

    if (!targetCategory) {
      const existingByName = await tx.category.findFirst({
        where: { shopId, name: master.categoryName },
        include: { _count: { select: { products: true } } },
      });
      if (existingByName) {
        targetCategory = existingByName;
      } else {
        const catCount = await tx.category.count({ where: { shopId } });
        const catSlug = `${slugify(master.categoryName) || "category"}-${Date.now().toString(36).slice(-4)}`;
        targetCategory = await tx.category.create({
          data: {
            shopId,
            name: master.categoryName,
            slug: catSlug,
            description: `Products in ${master.categoryName}`,
            sortOrder: catCount + 1,
            isActive: true,
          },
          include: { _count: { select: { products: true } } },
        });
      }
    }

    // Reuse shared master image references (never re-downloaded per shop)
    const imageUrlsToAttach: string[] = [];
    const safeMasterImg = sanitizeProductImageUrl(master.imageUrl);
    if (safeMasterImg) imageUrlsToAttach.push(safeMasterImg);
    for (const v of incomingVariants) {
      const vImg = sanitizeProductImageUrl(v.imageUrl);
      if (vImg && !imageUrlsToAttach.includes(vImg)) {
        imageUrlsToAttach.push(vImg);
      }
    }

    const prodSlug = `${slugify(master.name) || "product"}-${Date.now().toString(36).slice(-4)}`;

    const product = await tx.product.create({
      data: {
        shopId,
        categoryId: targetCategory.id,
        masterProductId: master.id,
        name: master.name,
        slug: prodSlug,
        brand: master.brand,
        sku: shopSku,
        barcode: master.barcode,
        packSize: master.packSize,
        mrp: master.mrp,
        aliases: master.aliases,
        description: master.description,
        price: priceOnRequest ? 0 : sellingPrice,
        costPrice,
        itemGstRate,
        priceOnRequest,
        unit: master.unit || "item",
        isAvailable: body.isAvailable ?? true,
        isCustomOnly: false,
        showInPos: body.showInPos ?? true,
        showInWhatsapp: body.showInWhatsapp ?? true,
        allowAiImageShare: body.allowAiImageShare ?? true,
        allowAiPriceShare: body.allowAiPriceShare ?? true,
        leadTimeHours: 0,
        trackStock: Boolean(body.trackStock),
        stockQty: Math.max(0, Math.round(Number(body.stockQty ?? 0) || 0)),
        lowStockThreshold: Math.max(
          0,
          Math.round(Number(body.lowStockThreshold ?? 5) || 5)
        ),
        ...(imageUrlsToAttach.length > 0
          ? {
              images: {
                create: imageUrlsToAttach.map((url, idx) => ({
                  shopId,
                  url,
                  altText: master.name,
                  isPrimary: idx === 0,
                  sortOrder: idx + 1,
                })),
              },
            }
          : {}),
        ...(incomingVariants.length > 0
          ? {
              variants: {
                create: incomingVariants.map((v, idx) => ({
                  shopId,
                  name: v.name.trim(),
                  packSize: v.packSize?.trim() || null,
                  unit: v.unit?.trim() || master.unit || "item",
                  sku: v.sku?.trim() || null,
                  barcode: v.barcode?.trim() || null,
                  mrp:
                    v.mrp !== undefined && Number.isFinite(Number(v.mrp))
                      ? Number(v.mrp)
                      : null,
                  price: priceOnRequest ? 0 : Number(v.sellingPrice),
                  trackStock: Boolean(v.trackStock ?? body.trackStock),
                  stockQty: Math.max(0, Math.round(Number(v.stockQty ?? 0) || 0)),
                  lowStockThreshold: Math.max(
                    0,
                    Math.round(Number(body.lowStockThreshold ?? 5) || 5)
                  ),
                  isDefault: idx === 0,
                  isAvailable: true,
                  sortOrder: idx + 1,
                })),
              },
            }
          : {}),
      },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: { orderBy: { sortOrder: "asc" } },
      },
    });

    return { product, category: targetCategory };
  });

  await invalidateStaleAiDraftsForShop(shopId);

  return Response.json(
    {
      product: serializeProduct(result.product),
      category: serializeCategory(result.category),
    },
    { status: 201 }
  );
}
