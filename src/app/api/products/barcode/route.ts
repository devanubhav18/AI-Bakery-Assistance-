import { requireApiSession } from "@/lib/auth";
import {
  ensureUniversalCatalogSeeded,
  gs1DataKartAdapter,
} from "@/lib/catalog/universalCatalog";
import { prisma } from "@/lib/prisma";
import {
  serializeProduct,
  serializeProductVariant,
  serializeUniversalProduct,
} from "@/lib/serializers";

export async function GET(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const code = (searchParams.get("code") || "").trim();
  if (!code) {
    return Response.json(
      { error: "Barcode or SKU code query parameter is required." },
      { status: 400 }
    );
  }

  const shopId = auth.session.activeShopId;

  // 1. Check shop-specific variants first (exact barcode or SKU)
  const variantMatch = await prisma.productVariant.findFirst({
    where: {
      shopId,
      OR: [{ barcode: code }, { sku: code }],
    },
    include: {
      product: {
        include: {
          images: { orderBy: { sortOrder: "asc" } },
          variants: { orderBy: { sortOrder: "asc" } },
        },
      },
    },
  });

  if (variantMatch && variantMatch.product) {
    return Response.json({
      found: true,
      matchType: "VARIANT",
      product: serializeProduct(variantMatch.product),
      variant: serializeProductVariant(variantMatch),
    });
  }

  // 2. Check shop-specific products (exact barcode or SKU)
  const productMatch = await prisma.product.findFirst({
    where: {
      shopId,
      OR: [{ barcode: code }, { sku: code }],
    },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      variants: { orderBy: { sortOrder: "asc" } },
    },
  });

  if (productMatch) {
    return Response.json({
      found: true,
      matchType: "PRODUCT",
      product: serializeProduct(productMatch),
      variant: null,
    });
  }

  // 3. Not in shop catalog -> check internal Universal Catalogue & optional external adapter
  await ensureUniversalCatalogSeeded();
  const universalMatch = await prisma.universalProduct.findFirst({
    where: {
      isActive: true,
      OR: [
        { barcode: code },
        { sku: code },
        { variantsJson: { contains: code } },
      ],
    },
  });

  const externalLookup = universalMatch
    ? null
    : await gs1DataKartAdapter.lookupByBarcode(code);

  return Response.json({
    found: false,
    code,
    universalMatch: universalMatch
      ? serializeUniversalProduct(universalMatch)
      : null,
    externalLookup,
  });
}
