import { getSeparatedCostBreakdown } from "@/lib/ai/cost-analytics";
import {
  AI_PROVIDER_CATALOG,
  getOrInitPlatformAiConfig,
} from "@/lib/ai/providers";
import { getRecentSecurityAuditLogs } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { getIntegrationStatus } from "@/lib/env";
import {
  checkBackendAiEntitlement,
  getMembershipUsageSummary,
} from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import {
  getPlatformPolicy,
  listCatalogPlans,
} from "@/lib/saasPlans";
import { getActiveSaasGatewayStatus } from "@/lib/services/saasPayments";
import {
  serializeBillingCounter,
  serializeCategory,
  serializeConversation,
  serializeCouponOffer,
  serializeCustomCake,
  serializeCustomer,
  serializeInstagramComment,
  serializeInstagramConnection,
  serializeInstagramConversation,
  serializeInvoice,
  serializeOrder,
  serializePlatformAiConfig,
  serializePosAuditLog,
  serializePrintJob,
  serializePrinterBridgeDevice,
  serializePrinterProfile,
  serializePrinterRoutingRule,
  serializeProduct,
  serializeSaasNotificationLog,
  serializeShop,
  serializeStockMovement,
  serializeWebsiteIntegration,
  serializeWhatsAppConnection,
} from "@/lib/serializers";

export async function GET() {
  await ensureDatabaseSeeded();
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const checkedEnt = await checkBackendAiEntitlement(shopId);
  if (!checkedEnt.shop) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }
  const shop = checkedEnt.shop;

  const [
    categories,
    products,
    customers,
    orders,
    customCakes,
    conversations,
    invoices,
    billingCounters,
    websiteIntegration,
    whatsappConnection,
    instagramConnection,
    instagramConversations,
    instagramComments,
    memberships,
    membershipSummary,
    platformAiRow,
    costBreakdown,
    securityAuditLogs,
    couponOffers,
    stockMovements,
    posAuditLogs,
    printers,
    printerRoutes,
    printerBridges,
    printJobs,
    saasPlans,
    saasPolicy,
    saasNotifications,
  ] = await Promise.all([
    prisma.category.findMany({
      where: { shopId },
      include: { _count: { select: { products: true } } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.product.findMany({
      where: { shopId },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: { orderBy: { sortOrder: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.customer.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.order.findMany({
      where: { shopId },
      include: {
        customer: true,
        items: true,
        payments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.customCakeRequest.findMany({
      where: { shopId },
      include: {
        customer: true,
        quotations: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
    prisma.whatsAppConversation.findMany({
      where: { shopId },
      include: {
        customer: true,
        assignedUser: { select: { id: true, fullName: true } },
        messages: { orderBy: { sentAt: "asc" } },
      },
      orderBy: { lastMessageAt: "desc" },
      take: 150,
    }),
    prisma.invoice.findMany({
      where: { shopId },
      include: {
        counter: true,
        items: true,
        payments: { orderBy: { paidAt: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.billingCounter.findMany({
      where: { shopId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.websiteIntegration.findUnique({ where: { shopId } }),
    prisma.whatsAppConnection.findUnique({ where: { shopId } }),
    prisma.instagramConnection.findUnique({ where: { shopId } }),
    prisma.instagramConversation.findMany({
      where: { shopId },
      include: {
        customer: true,
        assignedUser: { select: { id: true, fullName: true } },
        messages: { orderBy: { sentAt: "asc" } },
      },
      orderBy: { lastMessageAt: "desc" },
    }),
    prisma.instagramComment.findMany({
      where: { shopId },
      orderBy: { timestamp: "desc" },
    }),
    prisma.userShopMembership.findMany({
      where: { shopId },
      include: {
        user: { select: { id: true, fullName: true, isActive: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    getMembershipUsageSummary(shopId),
    getOrInitPlatformAiConfig(),
    getSeparatedCostBreakdown(shopId),
    getRecentSecurityAuditLogs(shopId),
    prisma.couponOffer.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.stockMovement.findMany({
      where: { shopId },
      include: { product: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.posAuditLog.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.printerProfile.findMany({
      where: { shopId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
    prisma.printerRoutingRule.findMany({
      where: { shopId },
      include: { printer: { select: { name: true } } },
      orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
    }),
    prisma.printerBridgeDevice.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.printJob.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    listCatalogPlans({
      includeDisabled: Boolean(auth.session.isPlatformAdmin),
      includeArchived: false,
    }),
    getPlatformPolicy(),
    prisma.saasNotificationLog.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  return Response.json({
    shop: serializeShop(shop),
    categories: categories.map(serializeCategory),
    products: products.map(serializeProduct),
    customers: customers.map(serializeCustomer),
    orders: orders.map(serializeOrder),
    customCakes: customCakes.map(serializeCustomCake),
    conversations: conversations.map(serializeConversation),
    invoices: invoices.map(serializeInvoice),
    counters: billingCounters.map(serializeBillingCounter),
    websiteIntegration: websiteIntegration
      ? serializeWebsiteIntegration(websiteIntegration)
      : null,
    whatsappConnection: whatsappConnection
      ? serializeWhatsAppConnection(whatsappConnection)
      : null,
    instagramConnection: instagramConnection
      ? serializeInstagramConnection(instagramConnection)
      : null,
    membershipEntitlement: checkedEnt,
    membershipTransactions: membershipSummary.transactions,
    saasPlans,
    saasPolicy,
    saasGatewayStatus: getActiveSaasGatewayStatus(),
    saasNotifications: saasNotifications.map(serializeSaasNotificationLog),
    aiUsageSummary: membershipSummary.usage,
    aiProviderCatalog: AI_PROVIDER_CATALOG,
    canManagePlatform: auth.session.isPlatformAdmin,
    platformAiConfig: serializePlatformAiConfig(platformAiRow),
    costBreakdown,
    securityAuditLogs,
    couponOffers: couponOffers.map(serializeCouponOffer),
    stockMovements: stockMovements.map(serializeStockMovement),
    posAuditLogs: posAuditLogs.map(serializePosAuditLog),
    printers: printers.map(serializePrinterProfile),
    printerRoutes: printerRoutes.map(serializePrinterRoutingRule),
    printerBridges: printerBridges.map(serializePrinterBridgeDevice),
    printJobs: printJobs.map(serializePrintJob),
    instagramConversations: instagramConversations.map(
      serializeInstagramConversation
    ),
    instagramComments: instagramComments.map(serializeInstagramComment),
    teamMembers: memberships
      .filter((m) => m.user.isActive)
      .map((m) => ({
        id: m.user.id,
        fullName: m.user.fullName,
        role: m.role,
      })),
    integrations: getIntegrationStatus(),
  });
}
