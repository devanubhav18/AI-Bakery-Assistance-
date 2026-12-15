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
      include: { images: { orderBy: { sortOrder: "asc" } } },
      orderBy: { name: "asc" },
    }),
    prisma.stockMovement.findMany({
      where: { shopId },
      include: { product: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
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
    changeQty?: number;
    reason?: "RESTOCK" | "MANUAL_ADJUST";
    note?: string;
    trackStock?: boolean;
    lowStockThreshold?: number;
  };

  if (!body.productId) {
    return Response.json({ error: "productId is required." }, { status: 400 });
  }

  const product = await prisma.product.findFirst({
    where: { id: body.productId, shopId },
    include: { images: { orderBy: { sortOrder: "asc" } } },
  });
  if (!product) {
    return Response.json(
      { error: "Product not found in this bakery." },
      { status: 404 }
    );
  }

  const delta = Math.round(Number(body.changeQty ?? 0));
  const nextQty = Math.max(0, product.stockQty + delta);
  const actualChange = nextQty - product.stockQty;
  const nextTrack =
    typeof body.trackStock === "boolean" ? body.trackStock : true;
  const reason = body.reason === "RESTOCK" ? "RESTOCK" : "MANUAL_ADJUST";

  const result = await prisma.$transaction(async (tx) => {
    const updatedProduct = await tx.product.update({
      where: { id: product.id },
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
      },
      include: { images: { orderBy: { sortOrder: "asc" } } },
    });

    const movement = await tx.stockMovement.create({
      data: {
        shopId,
        productId: product.id,
        changeQty: actualChange,
        reason,
        balanceAfter: nextQty,
        actorUserId: auth.session.userId,
        actorName: auth.session.fullName,
        note: body.note?.trim() || `${reason} via POS Inventory`,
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
        summary: `${product.name}: ${actualChange >= 0 ? `+${actualChange}` : actualChange} -> balance ${nextQty} (${reason}).`,
      },
    });

    return { updatedProduct, movement };
  });

  return Response.json({
    product: serializeProduct(result.updatedProduct),
    movement: serializeStockMovement(result.movement),
  });
}
