import { requireApiSession } from "@/lib/auth";
import { sanitizeProductImageUrl } from "@/lib/catalog/bulkImport";
import { ensureUniversalCatalogSeeded } from "@/lib/catalog/universalCatalog";
import { prisma } from "@/lib/prisma";
import {
  serializeUniversalCategory,
  serializeUniversalProduct,
  slugify,
} from "@/lib/serializers";
import type { UniversalProductVariantPreset } from "@/types/database";

function normalizeVariants(
  raw: unknown
): UniversalProductVariantPreset[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: UniversalProductVariantPreset[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name || "").trim();
    if (!name) continue;
    const mrpVal =
      obj.mrp !== undefined && obj.mrp !== null && obj.mrp !== ""
        ? Number(obj.mrp)
        : undefined;
    cleaned.push({
      name,
      packSize: obj.packSize ? String(obj.packSize).trim() : undefined,
      unit: obj.unit ? String(obj.unit).trim() : undefined,
      sku: obj.sku ? String(obj.sku).trim() : undefined,
      barcode: obj.barcode ? String(obj.barcode).trim() : undefined,
      mrp:
        mrpVal !== undefined && Number.isFinite(mrpVal) && mrpVal > 0
          ? mrpVal
          : undefined,
      imageUrl: sanitizeProductImageUrl(
        typeof obj.imageUrl === "string" ? obj.imageUrl : undefined
      ) ?? undefined,
    });
  }
  return cleaned;
}

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Platform Administrator permissions required." },
      { status: 403 }
    );
  }

  await ensureUniversalCatalogSeeded();

  const [categories, products] = await Promise.all([
    prisma.universalCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.universalProduct.findMany({
      orderBy: [{ categoryName: "asc" }, { name: "asc" }],
    }),
  ]);

  const catCounts = new Map<string, number>();
  let verifiedCount = 0;
  let pendingCount = 0;
  let inactiveCount = 0;
  let mrpPopulatedCount = 0;
  let variantCount = 0;
  const licenseBreakdown = new Map<string, number>();

  for (const p of products) {
    catCounts.set(p.categoryName, (catCounts.get(p.categoryName) ?? 0) + 1);
    if (!p.isActive) inactiveCount++;
    if (p.imageStatus === "VERIFIED" && p.imageUrl) {
      verifiedCount++;
      const key = `${p.imageSource || "Verified"} · ${p.imageLicense || "Commercial"}`;
      licenseBreakdown.set(key, (licenseBreakdown.get(key) ?? 0) + 1);
    } else {
      pendingCount++;
    }
    if (p.mrp !== null && p.mrp > 0) mrpPopulatedCount++;
    if (p.variantsJson) {
      try {
        const parsed = JSON.parse(p.variantsJson);
        if (Array.isArray(parsed)) variantCount += parsed.length;
      } catch {
        // ignore invalid json
      }
    }
  }

  return Response.json({
    summary: {
      totalCategories: categories.length,
      totalProducts: products.length,
      activeProducts: products.length - inactiveCount,
      inactiveProducts: inactiveCount,
      totalVariants: variantCount,
      verifiedImages: verifiedCount,
      pendingImages: pendingCount,
      mrpPopulatedCount,
      licenseBreakdown: Array.from(licenseBreakdown.entries()).map(
        ([sourceLicense, count]) => ({ sourceLicense, count })
      ),
    },
    categories: categories.map((c) =>
      serializeUniversalCategory(c, catCounts.get(c.name) ?? 0)
    ),
    products: products.map((p) => serializeUniversalProduct(p)),
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Platform Administrator permissions required." },
      { status: 403 }
    );
  }

  await ensureUniversalCatalogSeeded();
  const body = (await request.json()) as Record<string, unknown>;

  if (body.action === "CREATE_CATEGORY") {
    const name = String(body.name || "").trim();
    if (!name) {
      return Response.json(
        { error: "Category name is required." },
        { status: 400 }
      );
    }
    const existing = await prisma.universalCategory.findUnique({
      where: { name },
    });
    if (existing) {
      return Response.json(
        { error: `Universal category "${name}" already exists.` },
        { status: 409 }
      );
    }
    const count = await prisma.universalCategory.count();
    const cat = await prisma.universalCategory.create({
      data: {
        name,
        slug: slugify(name) || `cat-${Date.now().toString(36)}`,
        description: body.description ? String(body.description).trim() : null,
        sortOrder: count + 1,
        isActive: true,
      },
    });
    return Response.json({ category: serializeUniversalCategory(cat, 0) }, { status: 201 });
  }

  const name = String(body.name || "").trim();
  const categoryName = String(body.categoryName || "").trim();
  if (!name || !categoryName) {
    return Response.json(
      { error: "Product name and categoryName are required." },
      { status: 400 }
    );
  }

  const barcode = body.barcode ? String(body.barcode).trim() : null;
  if (barcode) {
    const dup = await prisma.universalProduct.findUnique({
      where: { barcode },
      select: { id: true, name: true },
    });
    if (dup) {
      return Response.json(
        { error: `Barcode "${barcode}" is already assigned to "${dup.name}".` },
        { status: 409 }
      );
    }
  }

  const safeImageUrl = sanitizeProductImageUrl(
    typeof body.imageUrl === "string" ? body.imageUrl : undefined
  );
  const mrpNum =
    body.mrp !== undefined && body.mrp !== null && body.mrp !== ""
      ? Number(body.mrp)
      : null;
  const variants = normalizeVariants(body.variants);

  // Ensure category exists in UniversalCategory table
  await prisma.universalCategory.upsert({
    where: { name: categoryName },
    update: { isActive: true },
    create: {
      name: categoryName,
      slug: slugify(categoryName) || `cat-${Date.now().toString(36)}`,
      sortOrder: (await prisma.universalCategory.count()) + 1,
      isActive: true,
    },
  });

  const created = await prisma.universalProduct.create({
    data: {
      name,
      brand: body.brand ? String(body.brand).trim() : null,
      description: body.description ? String(body.description).trim() : null,
      categoryName,
      imageUrl: safeImageUrl,
      imageStatus: safeImageUrl ? "VERIFIED" : "IMAGE_PENDING",
      imageSource: safeImageUrl
        ? String(body.imageSource || "Admin Verified").trim()
        : null,
      imageLicense: safeImageUrl
        ? String(body.imageLicense || "Commercial Permitted").trim()
        : null,
      imageAttribution: body.imageAttribution
        ? String(body.imageAttribution).trim()
        : null,
      imageSourceUrl: body.imageSourceUrl
        ? String(body.imageSourceUrl).trim()
        : null,
      barcode,
      sku: body.sku ? String(body.sku).trim() : null,
      packSize: body.packSize ? String(body.packSize).trim() : null,
      unit: body.unit ? String(body.unit).trim() : "item",
      mrp:
        mrpNum !== null && Number.isFinite(mrpNum) && mrpNum > 0
          ? mrpNum
          : null,
      aliases: body.aliases ? String(body.aliases).trim() : null,
      variantsJson: variants.length > 0 ? JSON.stringify(variants) : null,
      providerSource: "CUSTOM_MASTER",
      isActive: true,
    },
  });

  return Response.json(
    { product: serializeUniversalProduct(created) },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;
  if (!auth.session.isPlatformAdmin) {
    return Response.json(
      { error: "Platform Administrator permissions required." },
      { status: 403 }
    );
  }

  const body = (await request.json()) as Record<string, unknown>;
  const id = String(body.id || "").trim();
  if (!id) {
    return Response.json({ error: "id is required." }, { status: 400 });
  }

  const existing = await prisma.universalProduct.findUnique({ where: { id } });
  if (!existing) {
    return Response.json(
      { error: "Universal product not found." },
      { status: 404 }
    );
  }

  const nextImageUrl =
    body.imageUrl !== undefined
      ? sanitizeProductImageUrl(
          typeof body.imageUrl === "string" ? body.imageUrl : undefined
        )
      : existing.imageUrl;

  const nextImageStatus =
    body.imageStatus === "VERIFIED" && nextImageUrl
      ? "VERIFIED"
      : body.imageStatus === "IMAGE_PENDING" || !nextImageUrl
        ? "IMAGE_PENDING"
        : existing.imageUrl !== nextImageUrl && nextImageUrl
          ? "VERIFIED"
          : existing.imageStatus;

  const mrpNum =
    body.mrp === null || body.mrp === ""
      ? null
      : body.mrp !== undefined
        ? Number(body.mrp)
        : existing.mrp;

  const nextBarcode =
    body.barcode === null || body.barcode === ""
      ? null
      : body.barcode !== undefined
        ? String(body.barcode).trim()
        : existing.barcode;

  if (nextBarcode && nextBarcode !== existing.barcode) {
    const dup = await prisma.universalProduct.findUnique({
      where: { barcode: nextBarcode },
      select: { id: true },
    });
    if (dup && dup.id !== id) {
      return Response.json(
        { error: `Barcode "${nextBarcode}" belongs to another universal product.` },
        { status: 409 }
      );
    }
  }

  const nextVariantsJson =
    body.variants !== undefined
      ? JSON.stringify(normalizeVariants(body.variants))
      : existing.variantsJson;

  const nextCategoryName = body.categoryName
    ? String(body.categoryName).trim()
    : existing.categoryName;

  if (nextCategoryName !== existing.categoryName) {
    await prisma.universalCategory.upsert({
      where: { name: nextCategoryName },
      update: { isActive: true },
      create: {
        name: nextCategoryName,
        slug: slugify(nextCategoryName) || `cat-${Date.now().toString(36)}`,
        sortOrder: (await prisma.universalCategory.count()) + 1,
        isActive: true,
      },
    });
  }

  const updated = await prisma.universalProduct.update({
    where: { id },
    data: {
      name: body.name ? String(body.name).trim() : existing.name,
      brand:
        body.brand !== undefined
          ? body.brand
            ? String(body.brand).trim()
            : null
          : existing.brand,
      description:
        body.description !== undefined
          ? body.description
            ? String(body.description).trim()
            : null
          : existing.description,
      categoryName: nextCategoryName,
      imageUrl: nextImageUrl,
      imageStatus: nextImageStatus,
      imageSource:
        body.imageSource !== undefined
          ? body.imageSource
            ? String(body.imageSource).trim()
            : null
          : nextImageUrl
            ? existing.imageSource || "Admin Verified"
            : null,
      imageLicense:
        body.imageLicense !== undefined
          ? body.imageLicense
            ? String(body.imageLicense).trim()
            : null
          : nextImageUrl
            ? existing.imageLicense || "Commercial Permitted"
            : null,
      imageAttribution:
        body.imageAttribution !== undefined
          ? body.imageAttribution
            ? String(body.imageAttribution).trim()
            : null
          : existing.imageAttribution,
      imageSourceUrl:
        body.imageSourceUrl !== undefined
          ? body.imageSourceUrl
            ? String(body.imageSourceUrl).trim()
            : null
          : existing.imageSourceUrl,
      barcode: nextBarcode,
      sku:
        body.sku !== undefined
          ? body.sku
            ? String(body.sku).trim()
            : null
          : existing.sku,
      packSize:
        body.packSize !== undefined
          ? body.packSize
            ? String(body.packSize).trim()
            : null
          : existing.packSize,
      unit: body.unit ? String(body.unit).trim() : existing.unit,
      mrp:
        mrpNum !== null && Number.isFinite(mrpNum) && mrpNum > 0
          ? mrpNum
          : null,
      aliases:
        body.aliases !== undefined
          ? body.aliases
            ? String(body.aliases).trim()
            : null
          : existing.aliases,
      variantsJson: nextVariantsJson,
      isActive:
        body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
    },
  });

  return Response.json({ product: serializeUniversalProduct(updated) });
}
