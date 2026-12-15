import { requireApiSession } from "@/lib/auth";
import {
  cancelShopMembership,
  checkBackendAiEntitlement,
  getMembershipUsageSummary,
  isTestSubscriptionModeAllowed,
} from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { serializeShop } from "@/lib/serializers";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    action?: "CANCEL" | "SIMULATE_EXPIRED" | "SIMULATE_GRACE";
  };

  if (body.action === "CANCEL") {
    await cancelShopMembership(shopId);
  } else if (
    body.action === "SIMULATE_EXPIRED" ||
    body.action === "SIMULATE_GRACE"
  ) {
    if (!isTestSubscriptionModeAllowed()) {
      return Response.json(
        { error: "Lifecycle simulation is disabled in live production mode." },
        { status: 403 }
      );
    }
    const now = Date.now();
    await prisma.shop.update({
      where: { id: shopId },
      data:
        body.action === "SIMULATE_EXPIRED"
          ? {
              membershipExpiresAt: new Date(now - 10 * 24 * 60 * 60 * 1000),
              membershipGraceEndsAt: new Date(now - 7 * 24 * 60 * 60 * 1000),
              membershipStatus: "EXPIRED",
              aiEntitlementActive: false,
              aiAutomationEnabled: false,
            }
          : {
              membershipExpiresAt: new Date(now - 60 * 60 * 1000),
              membershipGraceEndsAt: new Date(now + 2 * 24 * 60 * 60 * 1000),
              membershipStatus: "PAST_DUE_GRACE",
            },
    });
  } else {
    return Response.json({ error: "Unsupported membership action." }, { status: 400 });
  }

  const [entitlementRes, summary] = await Promise.all([
    checkBackendAiEntitlement(shopId),
    getMembershipUsageSummary(shopId),
  ]);

  return Response.json({
    shop: entitlementRes.shop ? serializeShop(entitlementRes.shop) : null,
    entitlement: entitlementRes,
    transactions: summary.transactions,
    usage: summary.usage,
  });
}
