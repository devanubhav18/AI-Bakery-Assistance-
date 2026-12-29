import { sanitizeProductImageUrl } from "@/lib/catalog/bulkImport";
import {
  type CatalogProviderAdapter,
  type ExternalCatalogLookupResult,
  Gs1DataKartAdapter,
  gs1DataKartAdapter,
} from "@/lib/catalog/providerAdapter";
import rawCatalogSeed from "@/lib/catalog/universalCatalogSeed.json";
import { prisma } from "@/lib/prisma";
import type {
  UniversalImageStatus,
  UniversalProductVariantPreset,
} from "@/types/database";

export {
  type CatalogProviderAdapter,
  type ExternalCatalogLookupResult,
  Gs1DataKartAdapter,
  gs1DataKartAdapter,
  sanitizeProductImageUrl,
};

/**
 * Initial Universal Indian Bakery & Counter Retail categories.
 * Dynamic per database — admins can add/edit/disable categories at runtime.
 */
export const DEFAULT_UNIVERSAL_CATEGORIES = [
  "Chips & Crisps",
  "Kurkure & Extruded Snacks",
  "Biscuits & Cookies",
  "Namkeen & Mixtures",
  "Chocolates",
  "Candies & Toffees",
  "Wafers",
  "Cakes & Bakery Snacks",
  "Rusk & Toast",
  "Cold Drinks & Beverages",
  "Bakery Accessories",
  "Packaged Dairy and Spreads",
  "Dry Fruits & Nuts",
] as const;

export interface UniversalCategorySeedItem {
  name: string;
  slug: string;
  sortOrder: number;
  description?: string;
}

export interface UniversalCatalogSeedItem {
  id: string;
  name: string;
  brand?: string | null;
  description?: string | null;
  categoryName: string;
  imageUrl?: string | null;
  imageStatus: UniversalImageStatus;
  imageSource?: string | null;
  imageLicense?: string | null;
  imageAttribution?: string | null;
  imageSourceUrl?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  barcode?: string | null;
  sku?: string | null;
  packSize?: string | null;
  unit: string;
  mrp?: number | null;
  aliases?: string | null;
  isActive?: boolean;
  variants: UniversalProductVariantPreset[];
}

const seedPayload = rawCatalogSeed as {
  categories: UniversalCategorySeedItem[];
  products: UniversalCatalogSeedItem[];
};

export const UNIVERSAL_CATEGORY_SEED: UniversalCategorySeedItem[] =
  seedPayload.categories ?? [];

export const INTERNAL_UNIVERSAL_CATALOG_SEED: UniversalCatalogSeedItem[] =
  seedPayload.products ?? [];

const LEGACY_PLACEHOLDER_IDS = [
  "univ_oreo_choc",
  "univ_butter_cookies",
  "univ_truffle_pastry",
  "univ_butter_croissant",
  "univ_cola_can",
  "univ_salted_chips",
  "univ_center_fresh",
];

let universalSeedPromise: Promise<void> | null = null;
let universalSeeded = false;

export async function ensureUniversalCatalogSeeded(forceSync = false): Promise<void> {
  if (universalSeeded && !forceSync) return;
  if (universalSeedPromise && !forceSync) return universalSeedPromise;

  const run = async () => {
    // 1. Ensure master categories exist & remove superseded old seed names
    await prisma.universalCategory.deleteMany({
      where: {
        name: {
          in: [
            "Chips and Snacks",
            "Biscuits and Cookies",
            "Cold Drinks and Beverages",
            "Bakery Products",
            "Confectionery and Toffees",
          ],
        },
      },
    });
    for (const cat of UNIVERSAL_CATEGORY_SEED) {
      await prisma.universalCategory.upsert({
        where: { name: cat.name },
        update: {
          sortOrder: cat.sortOrder,
          description: cat.description ?? null,
        },
        create: {
          name: cat.name,
          slug: cat.slug,
          description: cat.description ?? null,
          sortOrder: cat.sortOrder,
          isActive: true,
        },
      });
    }

    // 2. Check if Phase 14/15 sync is needed (fresh DB, legacy placeholders, pending items visible, or missing verified packshots)
    const [existingCount, unmigratedLegacy, hasNewCategory, activePendingCount, newlyVerifiedCount] = await Promise.all([
      prisma.universalProduct.count(),
      prisma.universalProduct.count({
        where: {
          OR: [
            { barcode: { startsWith: "UNIV-" } },
            { id: { in: LEGACY_PLACEHOLDER_IDS } },
          ],
        },
      }),
      prisma.universalCategory.findUnique({
        where: { name: "Dry Fruits & Nuts" },
        select: { id: true },
      }),
      prisma.universalProduct.count({
        where: {
          imageStatus: { not: "VERIFIED" },
          isActive: true,
        },
      }),
      prisma.universalProduct.count({
        where: {
          id: { in: ["univ_kitkat", "univ_munch", "univ_oreo", "univ_mentos"] },
          imageStatus: "VERIFIED",
        },
      }),
    ]);

    if (
      forceSync ||
      existingCount < UNIVERSAL_CATEGORY_SEED.length ||
      unmigratedLegacy > 0 ||
      existingCount < 40 ||
      !hasNewCategory ||
      activePendingCount > 0 ||
      newlyVerifiedCount < 4
    ) {
      for (const item of INTERNAL_UNIVERSAL_CATALOG_SEED) {
        const existing = await prisma.universalProduct.findUnique({
          where: { id: item.id },
          select: { id: true, providerSource: true, barcode: true },
        });

        // Respect manual edits created/modified by a Platform Admin
        if (existing && existing.providerSource === "CUSTOM_MASTER") {
          continue;
        }

        // Guard against unique barcode collision with any other master row
        let safeBarcode = item.barcode ?? null;
        if (safeBarcode) {
          const bcOwner = await prisma.universalProduct.findUnique({
            where: { barcode: safeBarcode },
            select: { id: true },
          });
          if (bcOwner && bcOwner.id !== item.id) {
            safeBarcode = null;
          }
        }

        const computedIsActive =
          item.isActive ?? (item.imageStatus === "VERIFIED" && Boolean(item.imageUrl));

        await prisma.universalProduct.upsert({
          where: { id: item.id },
          update: {
            name: item.name,
            brand: item.brand ?? null,
            description: item.description ?? null,
            categoryName: item.categoryName,
            imageUrl: item.imageUrl ?? null,
            imageStatus: item.imageStatus || "IMAGE_PENDING",
            imageSource: item.imageSource ?? null,
            imageLicense: item.imageLicense ?? null,
            imageAttribution: item.imageAttribution ?? null,
            imageSourceUrl: item.imageSourceUrl ?? null,
            imageWidth: item.imageWidth ?? null,
            imageHeight: item.imageHeight ?? null,
            barcode: safeBarcode,
            sku: item.sku ?? null,
            packSize: item.packSize ?? null,
            unit: item.unit || "item",
            mrp: item.mrp ?? null,
            aliases: item.aliases ?? null,
            variantsJson: JSON.stringify(item.variants ?? []),
            providerSource: "INTERNAL_CATALOG",
            isActive: computedIsActive,
          },
          create: {
            id: item.id,
            name: item.name,
            brand: item.brand ?? null,
            description: item.description ?? null,
            categoryName: item.categoryName,
            imageUrl: item.imageUrl ?? null,
            imageStatus: item.imageStatus || "IMAGE_PENDING",
            imageSource: item.imageSource ?? null,
            imageLicense: item.imageLicense ?? null,
            imageAttribution: item.imageAttribution ?? null,
            imageSourceUrl: item.imageSourceUrl ?? null,
            imageWidth: item.imageWidth ?? null,
            imageHeight: item.imageHeight ?? null,
            barcode: safeBarcode,
            sku: item.sku ?? null,
            packSize: item.packSize ?? null,
            unit: item.unit || "item",
            mrp: item.mrp ?? null,
            aliases: item.aliases ?? null,
            variantsJson: JSON.stringify(item.variants ?? []),
            providerSource: "INTERNAL_CATALOG",
            isActive: computedIsActive,
          },
        });
      }

      // Safely retire un-adopted legacy Phase 13 SVG/synthetic duplicates
      for (const legacyId of LEGACY_PLACEHOLDER_IDS) {
        const adoptedRefs = await prisma.product.count({
          where: { masterProductId: legacyId },
        });
        if (adoptedRefs === 0) {
          await prisma.universalProduct.deleteMany({ where: { id: legacyId } });
        } else {
          await prisma.universalProduct.updateMany({
            where: { id: legacyId },
            data: { isActive: false },
          });
        }
      }

      // Hide any stale unphotographed master rows that are not active verified assets
      await prisma.universalProduct.updateMany({
        where: {
          imageStatus: { not: "VERIFIED" },
          isActive: true,
        },
        data: { isActive: false },
      });
    }

    universalSeeded = true;
  };

  universalSeedPromise = run().finally(() => {
    universalSeedPromise = null;
  });
  return universalSeedPromise;
}
