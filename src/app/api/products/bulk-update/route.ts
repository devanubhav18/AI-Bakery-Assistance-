import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeProduct } from "@/lib/serializers";

interface BulkUpdateProductRow {
  productId: string;
  price?: number;
  mrp?: number | null;
  costPrice?: number | null;
  stockQty?: number;
  trackStock?: boolean;
  lowStockThreshold?: number;
  isAvailable?: boolean;
  variants?: {
    variantId: string;
    price?: number;
    mrp?: number | null;
    stockQty?: number;
    trackStock?: boolean;
    lowStockThreshold?: number;
    isAvailable?: boolean;
  }[];
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    updates?: BulkUpdateProductRow[];
  };

  const updates = Array.isArray(body.updates) ? body.updates : [];
  if (updates.length === 0) {
    return Response.json(
      { error: "At least one product update row is required." },
      { status: 400 }
    );
  }
  if (updates.length > 200) {
    return Response.json(
      { error: "Bulk update is limited to 200 products per request." },
      { status: 400 }
    );
  }

  const productIds = updates.map((u) => u.productId).filter(Boolean);
  const existingProducts = await prisma.product.findMany({
    where: { shopId, id: { in: productIds } },
    select: { id: true, name: true, priceOnRequest: true },
  });
  const existingMap = new Map(existingProducts.map((p) => [p.id, p]));

  for (const row of updates) {
    const existing = existingMap.get(row.productId);
    if (!existing) {
      return Response.json(
        { error: "One or more products were not found in your shop." },
        { status: 404 }
      );
    }
    if (
      row.price !== undefined &&
      !existing.priceOnRequest &&
      (!Number.isFinite(Number(row.price)) || Number(row.price) <= 0)
    ) {
      return Response.json(
        { error: `Selling price for "${existing.name}" must be greater than 0.` },
        { status: 400 }
      );
    }
    for (const v of row.variants ?? []) {
      if (
        v.price !== undefined &&
        !existing.priceOnRequest &&
        (!Number.isFinite(Number(v.price)) || Number(v.price) <= 0)
      ) {
        return Response.json(
          { error: `Variant selling price for "${existing.name}" must be greater than 0.` },
          { status: 400 }
        );
      }
    }
  }

  const updatedIds = await prisma.$transaction(async (tx) => {
    const touched: string[] = [];

    for (const row of updates) {
      const existing = existingMap.get(row.productId)!;
      const productData: Record<string, unknown> = {};

      if (row.price !== undefined && Number.isFinite(Number(row.price))) {
        productData.price = Math.max(0, Number(row.price));
        if (!existing.priceOnRequest && Number(row.price) > 0) {
          productData.priceOnRequest = false;
        }
      }
      if (row.mrp !== undefined) {
        productData.mrp =
          row.mrp === null
            ? null
            : Number.isFinite(Number(row.mrp)) && Number(row.mrp) >= 0
              ? Number(row.mrp)
              : null;
      }
      if (row.costPrice !== undefined) {
        productData.costPrice =
          row.costPrice === null
            ? null
            : Number.isFinite(Number(row.costPrice)) && Number(row.costPrice) >= 0
              ? Number(row.costPrice)
              : null;
      }
      if (typeof row.trackStock === "boolean") {
        productData.trackStock = row.trackStock;
      }
      if (row.stockQty !== undefined && Number.isFinite(Number(row.stockQty))) {
        productData.stockQty = Math.max(0, Math.round(Number(row.stockQty)));
      }
      if (
        row.lowStockThreshold !== undefined &&
        Number.isFinite(Number(row.lowStockThreshold))
      ) {
        productData.lowStockThreshold = Math.max(
          0,
          Math.round(Number(row.lowStockThreshold))
        );
      }
      if (typeof row.isAvailable === "boolean") {
        productData.isAvailable = row.isAvailable;
      }

      if (Object.keys(productData).length > 0) {
        await tx.product.update({
          where: { id: row.productId },
          data: productData,
        });
      }

      for (const v of row.variants ?? []) {
        const vData: Record<string, unknown> = {};
        if (v.price !== undefined && Number.isFinite(Number(v.price))) {
          vData.price = Math.max(0, Number(v.price));
        }
        if (v.mrp !== undefined) {
          vData.mrp =
            v.mrp === null
              ? null
              : Number.isFinite(Number(v.mrp)) && Number(v.mrp) >= 0
                ? Number(v.mrp)
                : null;
        }
        if (typeof v.trackStock === "boolean") {
          vData.trackStock = v.trackStock;
        }
        if (v.stockQty !== undefined && Number.isFinite(Number(v.stockQty))) {
          vData.stockQty = Math.max(0, Math.round(Number(v.stockQty)));
        }
        if (
          v.lowStockThreshold !== undefined &&
          Number.isFinite(Number(v.lowStockThreshold))
        ) {
          vData.lowStockThreshold = Math.max(
            0,
            Math.round(Number(v.lowStockThreshold))
          );
        }
        if (typeof v.isAvailable === "boolean") {
          vData.isAvailable = v.isAvailable;
        }
        if (Object.keys(vData).length > 0) {
          await tx.productVariant.updateMany({
            where: { id: v.variantId, productId: row.productId, shopId },
            data: vData,
          });
        }
      }

      touched.push(row.productId);
    }

    await tx.posAuditLog.create({
      data: {
        shopId,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        actorRole: auth.session.role,
        action: "BULK_PRODUCT_UPDATE",
        summary: `Updated pricing/stock across ${touched.length} shop product(s).`,
      },
    });

    return touched;
  });

  await invalidateStaleAiDraftsForShop(shopId);

  const refreshed = await prisma.product.findMany({
    where: { shopId, id: { in: updatedIds } },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      variants: { orderBy: { sortOrder: "asc" } },
    },
  });

  return Response.json({
    updatedCount: refreshed.length,
    products: refreshed.map(serializeProduct),
  });
}
