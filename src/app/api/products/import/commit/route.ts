import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import {
  type ImportColumnMapping,
  validateBulkImportRows,
} from "@/lib/catalog/bulkImport";
import { checkBackendFeatureAccess, checkBackendUsageLimit } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/serializers";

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

  const body = (await request.json()) as {
    rows?: Record<string, string>[];
    mapping?: ImportColumnMapping;
    updateExisting?: boolean;
    confirmPriceOverwrite?: boolean;
  };

  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return Response.json(
      { error: "No rows supplied for import." },
      { status: 400 }
    );
  }

  const existingProducts = await prisma.product.findMany({
    where: { shopId },
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      price: true,
    },
  });

  const validation = validateBulkImportRows({
    rawRows: body.rows,
    mapping: body.mapping || {},
    existingProducts,
    updateExisting: Boolean(body.updateExisting),
    confirmPriceOverwrite: Boolean(body.confirmPriceOverwrite),
  });

  const validRows = validation.rows.filter((r) => r.action !== "INVALID");
  if (validRows.length === 0) {
    return Response.json(
      {
        error: "No valid rows to import. Review row-level errors.",
        summary: validation.summary,
        rows: validation.rows,
        errorReportCsv: validation.errorReportCsv,
      },
      { status: 400 }
    );
  }

  const createRows = validRows.filter((r) => r.action === "CREATE");
  if (
    limitCheck.limit >= 0 &&
    existingProducts.length + createRows.length > limitCheck.limit
  ) {
    return Response.json(
      {
        error: `Plan limit reached: creating ${createRows.length} products would exceed your ${limitCheck.limit}-product limit.`,
        upgradeRequired: true,
      },
      { status: 403 }
    );
  }

  const confirmPriceOverwrite = Boolean(body.confirmPriceOverwrite);

  const commitSummary = await prisma.$transaction(async (tx) => {
    const existingCats = await tx.category.findMany({ where: { shopId } });
    const categoryCache = new Map<string, string>();
    let nextSortOrder = existingCats.length + 1;
    for (const c of existingCats) {
      categoryCache.set(c.name.trim().toLowerCase(), c.id);
    }

    const resolveCategoryId = async (catName: string): Promise<string> => {
      const key = catName.trim().toLowerCase();
      const cached = categoryCache.get(key);
      if (cached) return cached;

      const createdCat = await tx.category.create({
        data: {
          shopId,
          name: catName.trim(),
          slug: `${slugify(catName) || "category"}-${Date.now().toString(36).slice(-4)}-${nextSortOrder}`,
          description: `Products in ${catName.trim()}`,
          sortOrder: nextSortOrder++,
          isActive: true,
        },
      });
      categoryCache.set(key, createdCat.id);
      return createdCat.id;
    };

    let createdCount = 0;
    let updatedCount = 0;

    for (let i = 0; i < validRows.length; i++) {
      const row = validRows[i];
      const categoryId = await resolveCategoryId(row.categoryName);

      if (row.action === "UPDATE" && row.matchedProductId) {
        const current = await tx.product.findFirst({
          where: { id: row.matchedProductId, shopId },
          select: { id: true, price: true, stockQty: true, trackStock: true },
        });
        if (!current) continue;

        const nextPrice =
          row.priceChanged && !confirmPriceOverwrite
            ? current.price
            : row.sellingPrice;

        await tx.product.update({
          where: { id: current.id },
          data: {
            name: row.name,
            categoryId,
            brand: row.brand ?? undefined,
            barcode: row.barcode ?? undefined,
            sku: row.sku ?? undefined,
            packSize: row.packSize ?? undefined,
            unit: row.unit,
            mrp: row.mrp ?? undefined,
            price: nextPrice,
            priceOnRequest: false,
            aliases: row.aliases ?? undefined,
            description: row.description ?? undefined,
            ...(row.trackStock
              ? {
                  trackStock: true,
                  stockQty: row.stockQty,
                  lowStockThreshold: row.lowStockThreshold,
                }
              : {}),
          },
        });

        if (row.imageUrl) {
          const existingImg = await tx.productImage.findFirst({
            where: { productId: current.id, shopId },
          });
          if (!existingImg) {
            await tx.productImage.create({
              data: {
                shopId,
                productId: current.id,
                url: row.imageUrl,
                altText: row.name,
                isPrimary: true,
                sortOrder: 1,
              },
            });
          }
        }
        updatedCount += 1;
      } else if (row.action === "CREATE") {
        const slug = `${slugify(row.name) || "product"}-${Date.now().toString(36).slice(-4)}-${i}`;
        const created = await tx.product.create({
          data: {
            shopId,
            categoryId,
            name: row.name,
            slug,
            brand: row.brand ?? null,
            barcode: row.barcode ?? null,
            sku: row.sku ?? null,
            packSize: row.packSize ?? null,
            unit: row.unit,
            mrp: row.mrp ?? null,
            price: row.sellingPrice,
            priceOnRequest: false,
            aliases: row.aliases ?? null,
            description: row.description ?? null,
            isAvailable: true,
            isCustomOnly: false,
            leadTimeHours: 0,
            trackStock: row.trackStock,
            stockQty: row.stockQty,
            lowStockThreshold: row.lowStockThreshold,
            ...(row.imageUrl
              ? {
                  images: {
                    create: [
                      {
                        shopId,
                        url: row.imageUrl,
                        altText: row.name,
                        isPrimary: true,
                        sortOrder: 1,
                      },
                    ],
                  },
                }
              : {}),
          },
        });

        if (row.trackStock && row.stockQty > 0) {
          await tx.stockMovement.create({
            data: {
              shopId,
              productId: created.id,
              changeQty: row.stockQty,
              reason: "RESTOCK",
              balanceAfter: row.stockQty,
              actorUserId: auth.session.userId,
              actorName: auth.session.fullName,
              note: "Initial stock via Bulk Import",
            },
          });
        }
        createdCount += 1;
      }
    }

    return { createdCount, updatedCount };
  });

  await invalidateStaleAiDraftsForShop(shopId);

  return Response.json({
    ok: true,
    createdCount: commitSummary.createdCount,
    updatedCount: commitSummary.updatedCount,
    skippedInvalidCount: validation.summary.invalidCount,
    summary: validation.summary,
    errorReportCsv: validation.errorReportCsv,
  });
}
