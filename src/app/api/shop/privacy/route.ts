import { requireApiSession } from "@/lib/auth";
import { recordSystemEvent } from "@/lib/logger";
import { checkBackendAiEntitlement } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { getPlatformPolicy } from "@/lib/saasPlans";
import { serializeShop } from "@/lib/serializers";

/**
 * Per-tenant Data Export & Account Deletion Request API.
 * Strictly strips encrypted API secrets / internal tokens cleanly from exports
 * and scopes all exported records solely to auth.session.activeShopId.
 */
export async function GET() {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const [ent, policy] = await Promise.all([
    checkBackendAiEntitlement(shopId),
    getPlatformPolicy(),
  ]);
  if (!ent.shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }
  if (ent.membershipStatus === "PAST_DUE_GRACE" && !policy.graceAllowExport) {
    return Response.json(
      { error: "Grace policy temporarily restricts data export until renewal." },
      { status: 403 }
    );
  }

  const [
    categories,
    products,
    customers,
    orders,
    customCakes,
    invoices,
    stockMovements,
    printers,
    transactions,
  ] = await Promise.all([
    prisma.category.findMany({ where: { shopId } }),
    prisma.product.findMany({ where: { shopId } }),
    prisma.customer.findMany({ where: { shopId } }),
    prisma.order.findMany({ where: { shopId }, include: { items: true } }),
    prisma.customCakeRequest.findMany({
      where: { shopId },
      include: { quotations: true },
    }),
    prisma.invoice.findMany({
      where: { shopId },
      include: { items: true, payments: true },
    }),
    prisma.stockMovement.findMany({ where: { shopId } }),
    prisma.printerProfile.findMany({ where: { shopId } }),
    prisma.membershipTransaction.findMany({
      where: { shopId },
      select: {
        id: true,
        planTier: true,
        planCode: true,
        amount: true,
        currency: true,
        status: true,
        gateway: true,
        invoiceNumber: true,
        createdAt: true,
      },
    }),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    shop: serializeShop(ent.shop), // Already masks secrets cleanly!
    categories,
    products,
    customers,
    orders,
    customCakes,
    invoices,
    stockMovements,
    printers,
    saasTransactions: transactions,
  };

  await recordSystemEvent({
    level: "INFO",
    category: "API",
    shopId,
    summary: `Tenant data archive exported (${invoices.length} invoices, ${customers.length} customers)`,
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${ent.shop.slug}-export-${dateTag}.json"`,
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as { reason?: string };

  const reqRow = await prisma.dataDeletionRequest.create({
    data: {
      shopId,
      shopName: shop.name,
      requestedByUserId: auth.session.userId,
      requestedByEmail: auth.session.email,
      reason: body.reason?.trim() || "Owner requested account & data deletion",
      status: "PENDING",
    },
  });

  await recordSystemEvent({
    level: "WARN",
    category: "AUTH",
    shopId,
    summary: `Account data deletion requested by owner (${shop.slug})`,
  });

  return Response.json({ deletionRequest: reqRow }, { status: 201 });
}
