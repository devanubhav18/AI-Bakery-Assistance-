import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeProduct, serializeStockMovement } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const [products, movements] = await Promise.all([
    prisma.product.findMany({
      where: { shopId },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: { orderBy: { sortOrder: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.stockMovement.findMany({
      where: { shopId },
      include: { product: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
  ]);

  return Response.json({
    products: products.map(serializeProduct),
    movements: movements.map(serializeStockMovement),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    productId?: string;
    variantId?: string;
    changeQty?: number;
    setStockQty?: number;
    reason?: "RESTOCK" | "MANUAL_ADJUST";
    note?: string;
    trackStock?: boolean;
    lowStockThreshold?: number;
    costPrice?: number | null;
    price?: number;
  };

  if (!body.productId) {
    return Response.json({ error: "productId is required." }, { status: 400 });
  }

  const product = await prisma.product.findFirst({
    where: { id: body.productId, shopId },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      variants: { orderBy: { sortOrder: "asc" } },
    },
  });
  if (!product) {
    return Response.json(
      { error: "Product not found in this bakery." },
      { status: 404 }
    );
  }

  const targetVariant = body.variantId
    ? product.variants.find((v) => v.id === body.variantId)
    : undefined;
  if (body.variantId && !targetVariant) {
    return Response.json(
      { error: "Variant SKU not found for this product." },
      { status: 404 }
    );
  }

  const currentQty = targetVariant ? targetVariant.stockQty : product.stockQty;
  const nextQty =
    body.setStockQty !== undefined && Number.isFinite(Number(body.setStockQty))
      ? Math.max(0, Math.round(Number(body.setStockQty)))
      : Math.max(0, currentQty + Math.round(Number(body.changeQty ?? 0)));
  const actualChange = nextQty - currentQty;
  const nextTrack =
    typeof body.trackStock === "boolean" ? body.trackStock : true;
  const reason = body.reason === "RESTOCK" ? "RESTOCK" : "MANUAL_ADJUST";

  if (
    body.price !== undefined &&
    (!Number.isFinite(Number(body.price)) || Number(body.price) <= 0)
  ) {
    return Response.json(
      { error: "Selling price must be greater than 0." },
      { status: 400 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    if (targetVariant) {
      await tx.productVariant.update({
        where: { id: targetVariant.id },
        data: {
          trackStock: nextTrack,
          stockQty: nextQty,
          ...(body.lowStockThreshold !== undefined
            ? {
                lowStockThreshold: Math.max(
                  0,
                  Math.round(Number(body.lowStockThreshold) || 0)
                ),
              }
            : {}),
          ...(body.price !== undefined ? { price: Number(body.price) } : {}),
        },
      });
    }

    const updatedProduct = await tx.product.update({
      where: { id: product.id },
      data: {
        ...(targetVariant
          ? {}
          : {
              trackStock: nextTrack,
              stockQty: nextQty,
              ...(body.lowStockThreshold !== undefined
                ? {
                    lowStockThreshold: Math.max(
                      0,
                      Math.round(Number(body.lowStockThreshold) || 0)
                    ),
                  }
                : {}),
              ...(body.price !== undefined ? { price: Number(body.price) } : {}),
            }),
        ...(body.costPrice !== undefined
          ? {
              costPrice:
                body.costPrice === null
                  ? null
                  : Math.max(0, Number(body.costPrice) || 0),
            }
          : {}),
      },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: { orderBy: { sortOrder: "asc" } },
      },
    });

    const movement = await tx.stockMovement.create({
      data: {
        shopId,
        productId: product.id,
        variantId: targetVariant?.id ?? null,
        changeQty: actualChange,
        reason,
        balanceAfter: nextQty,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        note:
          body.note?.trim() ||
          `${reason}${targetVariant ? ` (${targetVariant.packSize || targetVariant.name})` : ""} via Inventory`,
      },
      include: { product: { select: { name: true } } },
    });

    await tx.posAuditLog.create({
      data: {
        shopId,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        actorRole: auth.session.role,
        action: "STOCK_ADJUSTED",
        summary: `${product.name}${targetVariant ? ` [${targetVariant.packSize || targetVariant.name}]` : ""}: ${actualChange >= 0 ? `+${actualChange}` : actualChange} -> balance ${nextQty} (${reason}).`,
      },
    });

    return { updatedProduct, movement };
  });

  await invalidateStaleAiDraftsForShop(shopId);

  return Response.json({
    product: serializeProduct(result.updatedProduct),
    movement: serializeStockMovement(result.movement),
  });
}
