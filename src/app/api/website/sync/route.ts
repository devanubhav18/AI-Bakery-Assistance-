import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeWebsiteIntegration } from "@/lib/serializers";
import { syncWebsiteForShop } from "@/lib/services/website-sync";

export async function POST() {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const result = await syncWebsiteForShop(shopId);

  const integration = await prisma.websiteIntegration.findUnique({
    where: { shopId },
  });

  if (!result.ok) {
    return Response.json(
      {
        ok: false,
        error: result.error,
        integration: integration
          ? serializeWebsiteIntegration(integration)
          : null,
      },
      { status: 502 }
    );
  }

  return Response.json({
    ok: true,
    productsSynced: result.productsSynced,
    ordersSynced: result.ordersSynced,
    integration: integration
      ? serializeWebsiteIntegration(integration)
      : null,
  });
}
