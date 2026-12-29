import { requireApiSession } from "@/lib/auth";
import {
  type ImportColumnMapping,
  validateBulkImportRows,
} from "@/lib/catalog/bulkImport";
import { checkBackendFeatureAccess, checkBackendUsageLimit } from "@/lib/membership";
import { prisma } from "@/lib/prisma";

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
      { error: "No rows supplied for import validation." },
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

  const remainingSlots =
    limitCheck.limit < 0
      ? null
      : Math.max(0, limitCheck.limit - existingProducts.length);

  return Response.json({
    ...validation,
    quota: {
      maxProducts: limitCheck.limit,
      currentProducts: existingProducts.length,
      remainingSlots,
      exceedsQuota:
        remainingSlots !== null && validation.summary.createCount > remainingSlots,
    },
  });
}
