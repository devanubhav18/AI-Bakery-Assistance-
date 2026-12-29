import { requireApiSession } from "@/lib/auth";
import {
  DEFAULT_UNIVERSAL_CATEGORIES,
  ensureUniversalCatalogSeeded,
  gs1DataKartAdapter,
} from "@/lib/catalog/universalCatalog";
import { prisma } from "@/lib/prisma";
import {
  serializeUniversalCategory,
  serializeUniversalProduct,
} from "@/lib/serializers";

export async function GET(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  await ensureUniversalCatalogSeeded();

  const { searchParams } = new URL(request.url);
  const rawQ = (searchParams.get("q") || "").trim().toLowerCase();
  const category = (searchParams.get("category") || "ALL").trim();
  const barcode = (searchParams.get("barcode") || "").trim();
  const imageStatusFilter = (searchParams.get("imageStatus") || "ALL")
    .trim()
    .toUpperCase();
  const includeInactive =
    searchParams.get("includeInactive") === "true" &&
    auth.session.isPlatformAdmin;

  const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
  const pageSize = Math.min(
    120,
    Math.max(12, Number.parseInt(searchParams.get("pageSize") || "48", 10) || 48)
  );

  const shopId = auth.session.activeShopId;

  const [allMaster, masterCategoryRows, shopAdopted] = await Promise.all([
    prisma.universalProduct.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ imageStatus: "desc" }, { categoryName: "asc" }, { name: "asc" }],
    }),
    prisma.universalCategory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.product.findMany({
      where: { shopId, masterProductId: { not: null } },
      select: { id: true, masterProductId: true },
    }),
  ]);

  const adoptedMap = new Map<string, string>();
  for (const sp of shopAdopted) {
    if (sp.masterProductId) adoptedMap.set(sp.masterProductId, sp.id);
  }

  const queryTokens = rawQ.split(/\s+/).filter(Boolean);

  const filtered = allMaster.filter((item) => {
    if (
      category !== "ALL" &&
      item.categoryName.toLowerCase() !== category.toLowerCase()
    ) {
      return false;
    }
    if (
      imageStatusFilter === "VERIFIED" &&
      (item.imageStatus !== "VERIFIED" || !item.imageUrl)
    ) {
      return false;
    }
    if (
      imageStatusFilter === "IMAGE_PENDING" &&
      item.imageStatus === "VERIFIED" &&
      Boolean(item.imageUrl)
    ) {
      return false;
    }
    if (barcode) {
      const bc = barcode.toLowerCase();
      const topMatch = (item.barcode || "").toLowerCase() === bc;
      const varMatch = (item.variantsJson || "").toLowerCase().includes(bc);
      if (!topMatch && !varMatch) return false;
    }
    if (queryTokens.length === 0) return true;
    const haystack = [
      item.name,
      item.brand || "",
      item.categoryName,
      item.barcode || "",
      item.sku || "",
      item.packSize || "",
      item.aliases || "",
      item.description || "",
      item.variantsJson || "",
    ]
      .join(" ")
      .toLowerCase();
    return queryTokens.every((tok) => haystack.includes(tok));
  });

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedItems = filtered.slice(startIdx, startIdx + pageSize);

  let externalLookup = null;
  if (barcode && filtered.length === 0) {
    externalLookup = await gs1DataKartAdapter.lookupByBarcode(barcode);
  }

  const categoryCounts = new Map<string, number>();
  let verifiedImages = 0;
  let pendingImages = 0;
  for (const item of allMaster) {
    categoryCounts.set(
      item.categoryName,
      (categoryCounts.get(item.categoryName) ?? 0) + 1
    );
    if (item.imageStatus === "VERIFIED" && item.imageUrl) {
      verifiedImages++;
    } else {
      pendingImages++;
    }
  }

  const categoryList = Array.from(
    new Set([
      ...masterCategoryRows.map((c) => c.name),
      ...DEFAULT_UNIVERSAL_CATEGORIES,
      ...categoryCounts.keys(),
    ])
  );

  return Response.json({
    items: pagedItems.map((u) =>
      serializeUniversalProduct(u, adoptedMap.get(u.id))
    ),
    categories: categoryList,
    categoryDetails: masterCategoryRows.map((c) =>
      serializeUniversalCategory(c, categoryCounts.get(c.name) ?? 0)
    ),
    pagination: {
      page: safePage,
      pageSize,
      totalItems,
      totalPages,
    },
    stats: {
      totalProducts: allMaster.length,
      verifiedImages,
      pendingImages,
    },
    canManageMaster: Boolean(auth.session.isPlatformAdmin),
    externalProvider: {
      id: gs1DataKartAdapter.id,
      configured: gs1DataKartAdapter.isConfigured(),
      status: gs1DataKartAdapter.isConfigured()
        ? "CONNECTED"
        : "PENDING_CREDENTIALS",
      note: gs1DataKartAdapter.isConfigured()
        ? "GS1 DataKart adapter active."
        : "GS1 DataKart integration pending external API licensing & credentials. Internal Universal Catalogue is active.",
    },
    externalLookup,
  });
}
