import { requireApiSession } from "@/lib/auth";
import {
  checkBackendAiEntitlement,
  getMembershipUsageSummary,
} from "@/lib/membership";
import { serializeShop } from "@/lib/serializers";
import { SUBSCRIPTION_PLANS } from "@/lib/subscriptions";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const [entitlementRes, summary] = await Promise.all([
    checkBackendAiEntitlement(shopId),
    getMembershipUsageSummary(shopId),
  ]);

  if (!entitlementRes.shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const { shop, ...entitlement } = entitlementRes;

  return Response.json({
    shop: serializeShop(shop),
    entitlement,
    plans: SUBSCRIPTION_PLANS,
    transactions: summary.transactions,
    usage: summary.usage,
  });
}
