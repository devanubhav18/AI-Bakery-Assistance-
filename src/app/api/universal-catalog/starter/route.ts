import { invalidateStaleAiDraftsForShop } from "@/lib/ai/catalogSync";
import { requireApiSession } from "@/lib/auth";
import { provisionStarterCatalogForShop } from "@/lib/catalog/starterCatalog";
import { checkBackendFeatureAccess } from "@/lib/membership";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;

  const featCheck = await checkBackendFeatureAccess(shopId, "productCatalog");
  if (!featCheck.allowed) {
    return Response.json(
      { error: featCheck.reason, upgradeRequired: true },
      { status: 403 }
    );
  }

  let defaultStockQty = 25;
  try {
    const body = (await request.json()) as { defaultStockQty?: number };
    if (body.defaultStockQty !== undefined) {
      defaultStockQty = Math.max(
        0,
        Math.round(Number(body.defaultStockQty) || 0)
      );
    }
  } catch {
    // Allow empty POST body
  }

  const result = await provisionStarterCatalogForShop(shopId, {
    actorUserId: auth.session.userId,
    actorName: auth.session.fullName,
    actorRole: auth.session.role,
    defaultStockQty,
  });

  if (result.createdProducts > 0) {
    await invalidateStaleAiDraftsForShop(shopId);
  }

  return Response.json(result);
}
