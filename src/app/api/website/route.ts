import crypto from "node:crypto";
import { requireApiSession } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { serializeWebsiteIntegration } from "@/lib/serializers";
import { normalizeWebsiteOrigin } from "@/lib/services/website-sync";
import type {
  CustomAuthMethod,
  WebsiteOrderFieldMap,
  WebsitePlatform,
  WebsiteProductFieldMap,
} from "@/types/database";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const integration = await prisma.websiteIntegration.findUnique({
    where: { shopId: auth.session.activeShopId },
  });

  return Response.json({
    integration: integration ? serializeWebsiteIntegration(integration) : null,
  });
}

export async function PUT(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    platform?: WebsitePlatform;
    siteUrl?: string;
    customProductsPath?: string;
    customOrdersPath?: string;
    customAuthMethod?: CustomAuthMethod;
    customAuthHeader?: string;
    productsListKey?: string;
    ordersListKey?: string;
    productMapping?: WebsiteProductFieldMap;
    orderMapping?: WebsiteOrderFieldMap;
    apiVersion?: string;
    consumerKey?: string;
    consumerSecret?: string;
    accessToken?: string;
    regenerateWebhookSecret?: boolean;
    syncProducts?: boolean;
    syncOrders?: boolean;
  };

  const platform: WebsitePlatform =
    body.platform === "SHOPIFY" || body.platform === "CUSTOM_API"
      ? body.platform
      : "WOOCOMMERCE";

  let normalizedUrl = "";
  try {
    normalizedUrl = normalizeWebsiteOrigin(body.siteUrl || "", platform);
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "A valid website URL is required.",
      },
      { status: 400 }
    );
  }

  const existing = await prisma.websiteIntegration.findUnique({
    where: { shopId },
  });

  const nextKeyEnc = body.consumerKey?.trim()
    ? encryptSecret(body.consumerKey.trim())
    : existing?.consumerKeyEnc ?? null;

  const nextSecretEnc = body.consumerSecret?.trim()
    ? encryptSecret(body.consumerSecret.trim())
    : existing?.consumerSecretEnc ?? null;

  const nextTokenEnc = body.accessToken?.trim()
    ? encryptSecret(body.accessToken.trim())
    : existing?.accessTokenEnc ?? null;

  const webhookSecret =
    body.regenerateWebhookSecret || !existing?.webhookSecret
      ? `bk_wh_${crypto.randomBytes(18).toString("hex")}`
      : existing.webhookSecret;

  const authMethod: CustomAuthMethod =
    body.customAuthMethod === "NONE" ||
    body.customAuthMethod === "API_KEY_HEADER" ||
    body.customAuthMethod === "BASIC_AUTH"
      ? body.customAuthMethod
      : "BEARER_TOKEN";

  const productMappingJson = body.productMapping
    ? JSON.stringify(body.productMapping)
    : existing?.productMappingJson ?? null;
  const orderMappingJson = body.orderMapping
    ? JSON.stringify(body.orderMapping)
    : existing?.orderMappingJson ?? null;

  // Never mark connectionVerified = true on save; requires live test & sync.
  const saved = await prisma.websiteIntegration.upsert({
    where: { shopId },
    update: {
      platform,
      siteUrl: normalizedUrl,
      customProductsPath: body.customProductsPath?.trim() || "/products",
      customOrdersPath: body.customOrdersPath?.trim() || "/orders",
      customAuthMethod: authMethod,
      customAuthHeader: body.customAuthHeader?.trim() || "Authorization",
      productsListKey: body.productsListKey?.trim() || "products",
      ordersListKey: body.ordersListKey?.trim() || "orders",
      productMappingJson,
      orderMappingJson,
      apiVersion: body.apiVersion?.trim() || "2025-01",
      consumerKeyEnc: nextKeyEnc,
      consumerSecretEnc: nextSecretEnc,
      accessTokenEnc: nextTokenEnc,
      webhookSecret,
      syncProducts: body.syncProducts ?? true,
      syncOrders: body.syncOrders ?? true,
      connectionVerified: false,
      lastSyncStatus: "NOT_TESTED",
      lastSyncError: null,
    },
    create: {
      shopId,
      platform,
      siteUrl: normalizedUrl,
      customProductsPath: body.customProductsPath?.trim() || "/products",
      customOrdersPath: body.customOrdersPath?.trim() || "/orders",
      customAuthMethod: authMethod,
      customAuthHeader: body.customAuthHeader?.trim() || "Authorization",
      productsListKey: body.productsListKey?.trim() || "products",
      ordersListKey: body.ordersListKey?.trim() || "orders",
      productMappingJson,
      orderMappingJson,
      apiVersion: body.apiVersion?.trim() || "2025-01",
      consumerKeyEnc: nextKeyEnc,
      consumerSecretEnc: nextSecretEnc,
      accessTokenEnc: nextTokenEnc,
      webhookSecret,
      syncProducts: body.syncProducts ?? true,
      syncOrders: body.syncOrders ?? true,
      connectionVerified: false,
      lastSyncStatus: "NOT_TESTED",
    },
  });

  await prisma.shop.update({
    where: { id: shopId },
    data: { websiteUrl: normalizedUrl },
  });

  return Response.json({ integration: serializeWebsiteIntegration(saved) });
}

export async function DELETE() {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  await prisma.websiteIntegration.deleteMany({ where: { shopId } });
  await prisma.shop.update({
    where: { id: shopId },
    data: { websiteUrl: null },
  });

  return Response.json({ disconnected: true });
}
