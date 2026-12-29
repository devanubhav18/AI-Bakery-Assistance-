import {
  STARTER_10_CATEGORIES,
  STARTER_44_SKUS,
  type StarterCategorySpec,
  type StarterProductSpec,
  type StarterVariantSpec,
} from "@/lib/catalog/starterData";
import {
  INTERNAL_UNIVERSAL_CATALOG_SEED,
  ensureUniversalCatalogSeeded,
} from "@/lib/catalog/universalCatalog";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/serializers";

export {
  STARTER_10_CATEGORIES,
  STARTER_44_SKUS,
  type StarterCategorySpec,
  type StarterProductSpec,
  type StarterVariantSpec,
};

export interface StarterProvisionResult {
  createdCategories: number;
  createdProducts: number;
  createdVariants: number;
  skippedExisting: number;
  totalStarterSkus: number;
}

export async function provisionStarterCatalogForShop(
  shopId: string,
  options?: {
    actorUserId?: string;
    actorName?: string;
    actorRole?: string;
    defaultStockQty?: number;
  }
): Promise<StarterProvisionResult> {
  await ensureUniversalCatalogSeeded();

  const masterById = new Map(
    INTERNAL_UNIVERSAL_CATALOG_SEED.map((m) => [m.id, m])
  );
  const openingStock = Math.max(0, Math.round(options?.defaultStockQty ?? 25));

  const result = await prisma.$transaction(async (tx) => {
    const existingCats = await tx.category.findMany({ where: { shopId } });
    const catBySlug = new Map(existingCats.map((c) => [c.slug, c]));
    const catByName = new Map(
      existingCats.map((c) => [c.name.toLowerCase(), c])
    );

    let createdCategories = 0;
    for (const catSpec of STARTER_10_CATEGORIES) {
      const existingCat =
        catBySlug.get(catSpec.slug) ||
        catByName.get(catSpec.name.toLowerCase());
      if (!existingCat) {
        const created = await tx.category.create({
          data: {
            shopId,
            name: catSpec.name,
            slug: catSpec.slug,
            description: catSpec.description,
            sortOrder: catSpec.sortOrder,
            isActive: true,
          },
        });
        catBySlug.set(created.slug, created);
        catByName.set(created.name.toLowerCase(), created);
        createdCategories++;
      }
    }

    const existingProducts = await tx.product.findMany({
      where: { shopId },
      select: {
        id: true,
        masterProductId: true,
        sku: true,
        name: true,
      },
    });
    const existingMasterIds = new Set(
      existingProducts.map((p) => p.masterProductId).filter(Boolean)
    );
    const existingSkus = new Set(
      existingProducts.map((p) => p.sku).filter(Boolean)
    );
    const existingNames = new Set(
      existingProducts.map((p) => p.name.toLowerCase().trim())
    );

    let createdProducts = 0;
    let createdVariants = 0;
    let skippedExisting = 0;

    for (const spec of STARTER_44_SKUS) {
      if (
        existingMasterIds.has(spec.masterProductId) ||
        existingSkus.has(spec.sku) ||
        existingNames.has(spec.name.toLowerCase().trim())
      ) {
        skippedExisting++;
        continue;
      }

      const category =
        catByName.get(spec.categoryName.toLowerCase()) ||
        catBySlug.get(slugify(spec.categoryName));
      if (!category) continue;

      const master = masterById.get(spec.masterProductId);
      const variantsList =
        spec.variants && spec.variants.length > 0
          ? spec.variants
          : [
              {
                sku: spec.sku,
                name: spec.packSize,
                packSize: spec.packSize,
                unit: spec.unit,
                samplePrice: spec.samplePrice,
              },
            ];

      let safeImageUrl: string | null = null;
      if (master && master.imageStatus === "VERIFIED" && master.imageUrl) {
        const masterVarHasExplicitImages = master.variants?.some((v) =>
          Boolean(v.imageUrl)
        );
        if (!masterVarHasExplicitImages) {
          safeImageUrl = master.imageUrl;
        } else {
          const stampedMismatchBlocked = new Set([
            "univ_tedhe_medhe",
            "univ_dairy_milk",
            "univ_monaco",
            "univ_krackjack",
            "univ_munch",
          ]);
          const matchedMasterVar = master.variants?.find(
            (v) =>
              v.packSize?.toLowerCase() === spec.packSize.toLowerCase() &&
              Boolean(v.imageUrl)
          );
          if (matchedMasterVar?.imageUrl) {
            safeImageUrl = matchedMasterVar.imageUrl;
          } else if (!stampedMismatchBlocked.has(master.id)) {
            safeImageUrl = master.imageUrl;
          }
        }
      }

      const baseSlug = slugify(spec.name) || "product";
      const created = await tx.product.create({
        data: {
          shopId,
          categoryId: category.id,
          masterProductId: master ? master.id : null,
          name: spec.name,
          slug: `${baseSlug}-${spec.sku.toLowerCase().slice(-5)}-${createdProducts + 1}`,
          brand: spec.brand,
          sku: spec.sku,
          packSize: spec.packSize,
          mrp:
            master?.packSize?.toLowerCase() === spec.packSize.toLowerCase() &&
            master?.mrp
              ? master.mrp
              : null,
          aliases: master?.aliases ?? spec.name.toLowerCase(),
          description:
            master?.description ??
            `${spec.brand} ${spec.name} (${spec.packSize}) starter counter item.`,
          price: spec.samplePrice,
          priceOnRequest: false,
          unit: spec.unit,
          isEggless: true,
          isAvailable: true,
          isCustomOnly: false,
          showInPos: true,
          showInWhatsapp: true,
          allowAiImageShare: true,
          allowAiPriceShare: true,
          leadTimeHours: 0,
          trackStock: true,
          stockQty: openingStock,
          lowStockThreshold: 5,
          costPrice: null,
          ...(safeImageUrl
            ? {
                images: {
                  create: {
                    shopId,
                    url: safeImageUrl,
                    altText: spec.name,
                    isPrimary: true,
                    sortOrder: 1,
                  },
                },
              }
            : {}),
          variants: {
            create: variantsList.map((v, idx) => ({
              shopId,
              name: v.name,
              packSize: v.packSize,
              unit: v.unit,
              sku: v.sku,
              mrp: null,
              price: v.samplePrice,
              trackStock: true,
              stockQty: openingStock,
              lowStockThreshold: 5,
              isDefault: idx === 0,
              isAvailable: true,
              sortOrder: idx + 1,
            })),
          },
        },
        include: { variants: true },
      });

      if (openingStock > 0) {
        await tx.stockMovement.create({
          data: {
            shopId,
            productId: created.id,
            changeQty: openingStock,
            reason: "RESTOCK",
            balanceAfter: openingStock,
            actorUserId: options?.actorUserId ?? null,
            actorName: options?.actorName ?? "System Starter Catalog",
            note: "Opening stock via Universal Starter Snacks Catalog",
          },
        });
      }

      createdProducts++;
      createdVariants += created.variants.length;
    }

    if (createdProducts > 0) {
      await tx.posAuditLog.create({
        data: {
          shopId,
          actorUserId: options?.actorUserId ?? null,
          actorName: options?.actorName ?? "Owner",
          actorRole: options?.actorRole ?? "OWNER",
          action: "STARTER_CATALOG_LOADED",
          summary: `Provisioned ${createdProducts} starter products (${createdVariants} size SKUs) across ${STARTER_10_CATEGORIES.length} categories.`,
        },
      });
    }

    return {
      createdCategories,
      createdProducts,
      createdVariants,
      skippedExisting,
      totalStarterSkus: STARTER_44_SKUS.reduce(
        (sum, s) => sum + (s.variants?.length || 1),
        0
      ),
    };
  });

  return result;
}
