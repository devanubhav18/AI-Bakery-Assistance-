import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/serializers";
import type {
  CustomAuthMethod,
  WebsiteOrderFieldMap,
  WebsitePlatform,
  WebsiteProductFieldMap,
} from "@/types/database";

interface RemoteProductPayload {
  externalId: string;
  name: string;
  description?: string;
  price: number;
  sku?: string;
  categoryName: string;
  isAvailable: boolean;
  imageUrl?: string;
  unit?: string;
}

interface RemoteOrderLineItem {
  externalProductId?: string;
  title: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

interface RemoteOrderPayload {
  externalOrderId: string;
  orderNumberHint?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  status:
    | "PENDING"
    | "CONFIRMED"
    | "IN_BAKING"
    | "READY_FOR_PICKUP"
    | "OUT_FOR_DELIVERY"
    | "COMPLETED"
    | "CANCELLED";
  paymentStatus: "PENDING" | "PAID" | "PARTIALLY_PAID" | "FAILED" | "REFUNDED";
  fulfillmentType: "PICKUP" | "DELIVERY";
  scheduledFor: string;
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  totalAmount: number;
  customerNotes?: string;
  items: RemoteOrderLineItem[];
}

export interface WebsiteSyncResult {
  ok: boolean;
  status: "CONNECTED" | "ERROR";
  productsSynced: number;
  ordersSynced: number;
  error?: string;
}

function stripHtml(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || undefined;
}

export function normalizeWebsiteOrigin(
  rawUrl: string,
  platform: WebsitePlatform
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Website URL or store domain is required.");
  }
  const withScheme =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error("Invalid website URL format.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// website URLs are supported.");
  }
  if (parsed.hostname === "169.254.169.254") {
    throw new Error("Disallowed destination host.");
  }

  if (platform === "SHOPIFY") {
    return parsed.origin;
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function mapExternalStatus(raw?: string): RemoteOrderPayload["status"] {
  const s = (raw || "").toLowerCase();
  if (s === "completed" || s === "fulfilled") return "COMPLETED";
  if (s === "processing" || s === "partial") return "IN_BAKING";
  if (s === "on-hold" || s === "confirmed" || s === "open") return "CONFIRMED";
  if (s === "cancelled" || s === "canceled" || s === "refunded")
    return "CANCELLED";
  return "PENDING";
}

function mapExternalPaymentStatus(
  raw?: string
): RemoteOrderPayload["paymentStatus"] {
  const s = (raw || "").toLowerCase();
  if (s === "paid" || s === "completed") return "PAID";
  if (s === "partially_paid") return "PARTIALLY_PAID";
  if (s === "refunded" || s === "voided") return "REFUNDED";
  if (s === "failed") return "FAILED";
  return "PENDING";
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  label: string
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", ...headers },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
  } catch (err) {
    throw new Error(
      `${label} connection failed: ${err instanceof Error ? err.message : "Network error or timeout"}`
    );
  }

  const text = await res.text();
  if (!res.ok) {
    let detail = "";
    try {
      const parsed = JSON.parse(text) as { message?: string; errors?: unknown };
      detail =
        parsed.message ||
        (typeof parsed.errors === "string"
          ? parsed.errors
          : parsed.errors
            ? JSON.stringify(parsed.errors)
            : "");
    } catch {
      detail = text.slice(0, 180);
    }
    throw new Error(
      `${label} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}`
    );
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${label} did not return valid JSON.`);
  }
}

async function pullWooCommerce(integration: {
  siteUrl: string;
  consumerKey: string | null;
  consumerSecret: string | null;
  syncProducts: boolean;
  syncOrders: boolean;
}): Promise<{ products: RemoteProductPayload[]; orders: RemoteOrderPayload[] }> {
  if (!integration.consumerKey || !integration.consumerSecret) {
    throw new Error(
      "WooCommerce Consumer Key and Consumer Secret are required before testing connection."
    );
  }
  const base = normalizeWebsiteOrigin(integration.siteUrl, "WOOCOMMERCE");
  const authToken = Buffer.from(
    `${integration.consumerKey}:${integration.consumerSecret}`,
    "utf8"
  ).toString("base64");
  const headers = { Authorization: `Basic ${authToken}` };

  const products: RemoteProductPayload[] = [];
  const orders: RemoteOrderPayload[] = [];

  if (integration.syncProducts || !integration.syncOrders) {
    const raw = await fetchJsonWithTimeout(
      `${base}/wp-json/wc/v3/products?per_page=100`,
      headers,
      "WooCommerce Products API"
    );
    if (!Array.isArray(raw)) {
      throw new Error("WooCommerce Products API returned an unexpected payload.");
    }
    for (const item of raw as Record<string, unknown>[]) {
      const id = String(item.id ?? "");
      const name = String(item.name ?? "").trim();
      const price = Number(item.price || item.regular_price || 0);
      if (!id || !name || !Number.isFinite(price) || price <= 0) continue;
      const cats = Array.isArray(item.categories)
        ? (item.categories as { name?: string }[])
        : [];
      const imgs = Array.isArray(item.images)
        ? (item.images as { src?: string }[])
        : [];
      products.push({
        externalId: id,
        name,
        description: stripHtml(
          String(item.short_description || item.description || "")
        ),
        price,
        sku: item.sku ? String(item.sku) : undefined,
        categoryName: cats[0]?.name?.trim() || "Website Catalog",
        isAvailable:
          item.stock_status !== "outofstock" && item.status !== "draft",
        imageUrl: imgs[0]?.src,
      });
    }
  }

  if (integration.syncOrders) {
    const rawOrders = await fetchJsonWithTimeout(
      `${base}/wp-json/wc/v3/orders?per_page=50`,
      headers,
      "WooCommerce Orders API"
    );
    if (!Array.isArray(rawOrders)) {
      throw new Error("WooCommerce Orders API returned an unexpected payload.");
    }
    for (const ord of rawOrders as Record<string, unknown>[]) {
      const id = String(ord.id ?? "");
      if (!id) continue;
      const billing = (ord.billing ?? {}) as Record<string, unknown>;
      const fullName =
        `${billing.first_name ?? ""} ${billing.last_name ?? ""}`.trim() ||
        "Website Customer";
      const rawPhone = String(billing.phone ?? "").trim();
      const rawEmail = String(billing.email ?? "").trim();
      const phone = rawPhone || rawEmail || `wc-${id}`;
      const lineItemsRaw = Array.isArray(ord.line_items)
        ? (ord.line_items as Record<string, unknown>[])
        : [];
      const items: RemoteOrderLineItem[] = lineItemsRaw.map((li) => {
        const qty = Math.max(1, Math.round(Number(li.quantity ?? 1)));
        const lineTotal = Number(li.total ?? 0);
        const unitPrice = Number(li.price ?? (qty > 0 ? lineTotal / qty : 0));
        return {
          externalProductId: li.product_id ? String(li.product_id) : undefined,
          title: String(li.name ?? "Website Item"),
          quantity: qty,
          unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
          lineTotal: Number.isFinite(lineTotal) ? lineTotal : 0,
        };
      });
      const totalAmount = Number(ord.total ?? 0);
      const deliveryFee = Number(ord.shipping_total ?? 0);
      const discountAmount = Number(ord.discount_total ?? 0);
      const subtotal = Math.max(
        0,
        Number((totalAmount - deliveryFee + discountAmount).toFixed(2))
      );

      orders.push({
        externalOrderId: `wc_${id}`,
        orderNumberHint: ord.number ? `WC-${ord.number}` : `WC-${id}`,
        customerName: fullName,
        customerPhone: phone,
        customerEmail: rawEmail || undefined,
        status: mapExternalStatus(String(ord.status ?? "")),
        paymentStatus: ord.date_paid ? "PAID" : "PENDING",
        fulfillmentType: deliveryFee > 0 ? "DELIVERY" : "PICKUP",
        scheduledFor: String(ord.date_created ?? new Date().toISOString()).slice(
          0,
          10
        ),
        subtotal,
        deliveryFee,
        discountAmount,
        totalAmount,
        customerNotes: ord.customer_note
          ? String(ord.customer_note)
          : "Imported from WooCommerce",
        items,
      });
    }
  }

  return { products, orders };
}

async function pullShopify(integration: {
  siteUrl: string;
  accessToken: string | null;
  apiVersion: string;
  syncProducts: boolean;
  syncOrders: boolean;
}): Promise<{ products: RemoteProductPayload[]; orders: RemoteOrderPayload[] }> {
  if (!integration.accessToken) {
    throw new Error(
      "Shopify Admin API Access Token is required before testing connection."
    );
  }
  const base = normalizeWebsiteOrigin(integration.siteUrl, "SHOPIFY");
  const version = integration.apiVersion || "2025-01";
  const headers = { "X-Shopify-Access-Token": integration.accessToken };

  // Verify shop access first
  await fetchJsonWithTimeout(
    `${base}/admin/api/${version}/shop.json`,
    headers,
    "Shopify Storefront API"
  );

  const products: RemoteProductPayload[] = [];
  const orders: RemoteOrderPayload[] = [];

  if (integration.syncProducts) {
    const raw = (await fetchJsonWithTimeout(
      `${base}/admin/api/${version}/products.json?limit=100`,
      headers,
      "Shopify Products API"
    )) as { products?: Record<string, unknown>[] };

    for (const item of raw.products ?? []) {
      const id = String(item.id ?? "");
      const title = String(item.title ?? "").trim();
      const variants = Array.isArray(item.variants)
        ? (item.variants as Record<string, unknown>[])
        : [];
    const firstVariant = variants[0] ?? {};
    const price = Number(firstVariant.price ?? 0);
    if (!id || !title || !Number.isFinite(price) || price <= 0) continue;
    const imgObj = (item.image ?? {}) as { src?: string };
    const invQty = Number(firstVariant.inventory_quantity ?? 1);
    const hasManagedInv = firstVariant.inventory_management != null;
    products.push({
      externalId: id,
      name: title,
      description: stripHtml(String(item.body_html ?? "")),
      price,
      sku: firstVariant.sku ? String(firstVariant.sku) : undefined,
      categoryName:
        String(item.product_type ?? "").trim() || "Shopify Bakery",
      isAvailable:
        item.status === "active" && (!hasManagedInv || invQty > 0),
      imageUrl: imgObj.src,
    });
  }
}

  if (integration.syncOrders) {
    const rawOrd = (await fetchJsonWithTimeout(
      `${base}/admin/api/${version}/orders.json?status=any&limit=50`,
      headers,
      "Shopify Orders API"
    )) as { orders?: Record<string, unknown>[] };

    for (const ord of rawOrd.orders ?? []) {
      const id = String(ord.id ?? "");
      if (!id) continue;
      const cust = (ord.customer ?? {}) as Record<string, unknown>;
      const fullName =
        `${cust.first_name ?? ""} ${cust.last_name ?? ""}`.trim() ||
        "Shopify Customer";
      const rawPhone = String(cust.phone ?? ord.phone ?? "").trim();
      const rawEmail = String(cust.email ?? ord.email ?? "").trim();
      const phone = rawPhone || rawEmail || `sp-${id}`;
      const lineItemsRaw = Array.isArray(ord.line_items)
        ? (ord.line_items as Record<string, unknown>[])
        : [];
      const items: RemoteOrderLineItem[] = lineItemsRaw.map((li) => {
        const qty = Math.max(1, Math.round(Number(li.quantity ?? 1)));
        const unitPrice = Number(li.price ?? 0);
        return {
          externalProductId: li.product_id ? String(li.product_id) : undefined,
          title: String(li.title ?? li.name ?? "Shopify Item"),
          quantity: qty,
          unitPrice,
          lineTotal: Number((unitPrice * qty).toFixed(2)),
        };
      });
      const totalAmount = Number(ord.total_price ?? 0);
      const discountAmount = Number(ord.total_discounts ?? 0);
      const subtotal = Number(ord.subtotal_price ?? totalAmount);

      orders.push({
        externalOrderId: `sp_${id}`,
        orderNumberHint: ord.name ? `SP-${String(ord.name).replace("#", "")}` : `SP-${id}`,
        customerName: fullName,
        customerPhone: phone,
        customerEmail: rawEmail || undefined,
        status: mapExternalStatus(String(ord.fulfillment_status || "open")),
        paymentStatus: mapExternalPaymentStatus(
          String(ord.financial_status ?? "")
        ),
        fulfillmentType: "PICKUP",
        scheduledFor: String(ord.created_at ?? new Date().toISOString()).slice(
          0,
          10
        ),
        subtotal,
        deliveryFee: 0,
        discountAmount,
        totalAmount,
        customerNotes: ord.note ? String(ord.note) : "Imported from Shopify",
        items,
      });
    }
  }

  return { products, orders };
}

function extractArray(payload: unknown, keys: string[]): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload as Record<string, unknown>[];
  }
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const k of keys) {
      if (Array.isArray(obj[k])) {
        return obj[k] as Record<string, unknown>[];
      }
    }
  }
  throw new Error(
    `Expected JSON array or object containing one of [${keys.join(", ")}].`
  );
}

async function pullCustomApi(integration: {
  siteUrl: string;
  consumerKey: string | null;
  consumerSecret: string | null;
  accessToken: string | null;
  customProductsPath: string;
  customOrdersPath: string;
  customAuthMethod: CustomAuthMethod;
  customAuthHeader: string;
  productsListKey: string;
  ordersListKey: string;
  productMappingJson: string | null;
  orderMappingJson: string | null;
  syncProducts: boolean;
  syncOrders: boolean;
}): Promise<{ products: RemoteProductPayload[]; orders: RemoteOrderPayload[] }> {
  const base = normalizeWebsiteOrigin(integration.siteUrl, "CUSTOM_API");
  const headers: Record<string, string> = {};

  if (integration.customAuthMethod === "BASIC_AUTH") {
    const basicUser = integration.consumerKey || "";
    const basicPass =
      integration.consumerSecret || integration.accessToken || "";
    if (basicUser || basicPass) {
      headers.Authorization = `Basic ${Buffer.from(`${basicUser}:${basicPass}`, "utf8").toString("base64")}`;
    }
  } else if (
    integration.customAuthMethod !== "NONE" &&
    integration.accessToken
  ) {
    const headerName =
      integration.customAuthMethod === "API_KEY_HEADER"
        ? integration.customAuthHeader || "x-api-key"
        : integration.customAuthHeader || "Authorization";
    headers[headerName] =
      headerName.toLowerCase() === "authorization" &&
      !integration.accessToken.toLowerCase().startsWith("bearer ")
        ? `Bearer ${integration.accessToken}`
        : integration.accessToken;
  }

  let prodMap: WebsiteProductFieldMap = {};
  let ordMap: WebsiteOrderFieldMap = {};
  try {
    if (integration.productMappingJson) {
      prodMap = JSON.parse(
        integration.productMappingJson
      ) as WebsiteProductFieldMap;
    }
  } catch {
    prodMap = {};
  }
  try {
    if (integration.orderMappingJson) {
      ordMap = JSON.parse(
        integration.orderMappingJson
      ) as WebsiteOrderFieldMap;
    }
  } catch {
    ordMap = {};
  }

  const pick = (obj: Record<string, unknown>, ...keys: (string | undefined)[]) => {
    for (const k of keys) {
      if (k && obj[k] !== undefined && obj[k] !== null) return obj[k];
    }
    return undefined;
  };

  const products: RemoteProductPayload[] = [];
  const orders: RemoteOrderPayload[] = [];

  if (integration.syncProducts || !integration.syncOrders) {
    const prodPath = integration.customProductsPath.startsWith("/")
      ? integration.customProductsPath
      : `/${integration.customProductsPath}`;
    const raw = await fetchJsonWithTimeout(
      `${base}${prodPath}`,
      headers,
      "Custom Website Products API"
    );
    const list = extractArray(raw, [
      integration.productsListKey || "products",
      "products",
      "items",
      "data",
    ]);
    for (const item of list) {
      const id = String(
        pick(item, prodMap.idKey, "id", "sku", "slug") ?? ""
      ).trim();
      const name = String(
        pick(item, prodMap.nameKey, "name", "title") ?? ""
      ).trim();
      const price = Number(
        pick(item, prodMap.priceKey, "price", "unitPrice") ?? 0
      );
      if (!id || !name || !Number.isFinite(price) || price <= 0) continue;
      const catVal = pick(item, prodMap.categoryKey, "category");
      const availVal = pick(
        item,
        prodMap.availableKey,
        "isAvailable",
        "available",
        "inStock"
      );
      const descVal = pick(item, prodMap.descriptionKey, "description");
      const imgVal = pick(item, prodMap.imageUrlKey, "imageUrl", "image");
      products.push({
        externalId: id,
        name,
        description: stripHtml(
          typeof descVal === "string" ? descVal : undefined
        ),
        price,
        sku: typeof item.sku === "string" ? item.sku : undefined,
        categoryName:
          typeof catVal === "string" && catVal.trim()
            ? catVal.trim()
            : "Website Catalog",
        isAvailable: availVal !== false && availVal !== "outofstock",
        imageUrl: typeof imgVal === "string" ? imgVal : undefined,
        unit: typeof item.unit === "string" ? item.unit : undefined,
      });
    }
  }

  if (integration.syncOrders && integration.customOrdersPath.trim()) {
    const ordPath = integration.customOrdersPath.startsWith("/")
      ? integration.customOrdersPath
      : `/${integration.customOrdersPath}`;
    const rawOrd = await fetchJsonWithTimeout(
      `${base}${ordPath}`,
      headers,
      "Custom Website Orders API"
    );
    const list = extractArray(rawOrd, [
      integration.ordersListKey || "orders",
      "orders",
      "items",
      "data",
    ]);
    for (const ord of list) {
      const id = String(
        pick(ord, ordMap.idKey, "id", "orderNumber") ?? ""
      ).trim();
      if (!id) continue;
      const itemsRaw = pick(ord, ordMap.itemsKey, "items");
      const rawItems = Array.isArray(itemsRaw)
        ? (itemsRaw as Record<string, unknown>[])
        : [];
      const items: RemoteOrderLineItem[] = rawItems.map((li) => {
        const qty = Math.max(1, Math.round(Number(li.quantity ?? 1)));
        const unitPrice = Number(li.unitPrice ?? li.price ?? 0);
        const lineTotal = Number(li.lineTotal ?? unitPrice * qty);
        return {
          externalProductId: li.productId ? String(li.productId) : undefined,
          title: String(li.title ?? li.name ?? "Website Item"),
          quantity: qty,
          unitPrice,
          lineTotal,
        };
      });
      const computedSub = items.reduce((s, i) => s + i.lineTotal, 0);
      const totalAmount = Number(
        pick(ord, ordMap.totalKey, "totalAmount", "total") ?? computedSub
      );
      const ordNum = pick(ord, ordMap.orderNumberKey, "orderNumber");
      const custName = pick(ord, ordMap.customerNameKey, "customerName");
      const custPhone = pick(ord, ordMap.customerPhoneKey, "customerPhone");
      const custEmail = pick(ord, ordMap.customerEmailKey, "customerEmail");
      const ordStatus = pick(ord, ordMap.statusKey, "status");

      orders.push({
        externalOrderId: `web_${id}`,
        orderNumberHint: ordNum ? `WEB-${String(ordNum)}` : `WEB-${id}`,
        customerName: String(custName ?? "Website Customer"),
        customerPhone: String(custPhone || custEmail || `web-${id}`),
        customerEmail:
          typeof custEmail === "string" ? custEmail : undefined,
        status: mapExternalStatus(
          typeof ordStatus === "string" ? ordStatus : undefined
        ),
        paymentStatus: mapExternalPaymentStatus(
          typeof ord.paymentStatus === "string" ? ord.paymentStatus : undefined
        ),
        fulfillmentType:
          ord.fulfillmentType === "DELIVERY" ? "DELIVERY" : "PICKUP",
        scheduledFor: String(
          ord.scheduledFor ?? new Date().toISOString()
        ).slice(0, 10),
        subtotal: Number(ord.subtotal ?? computedSub),
        deliveryFee: Number(ord.deliveryFee ?? 0),
        discountAmount: Number(ord.discountAmount ?? 0),
        totalAmount,
        customerNotes:
          typeof ord.customerNotes === "string"
            ? ord.customerNotes
            : "Imported from custom website API",
        items,
      });
    }
  }

  return { products, orders };
}

export async function upsertRemoteOrdersForShop(
  shopId: string,
  source: "WOOCOMMERCE" | "SHOPIFY" | "CUSTOM_WEBSITE",
  remoteOrders: RemoteOrderPayload[]
): Promise<number> {
  let count = 0;

  for (const ord of remoteOrders) {
    const existingOrder = await prisma.order.findFirst({
      where: { shopId, externalOrderId: ord.externalOrderId },
    });

    if (existingOrder) {
      await prisma.order.update({
        where: { id: existingOrder.id },
        data: {
          status: ord.status,
          paymentStatus: ord.paymentStatus,
        },
      });
      count += 1;
      continue;
    }

    const customer = await prisma.customer.upsert({
      where: {
        shopId_phone: {
          shopId,
          phone: ord.customerPhone.slice(0, 64),
        },
      },
      update: {
        fullName: ord.customerName,
        ...(ord.customerEmail ? { email: ord.customerEmail } : {}),
        totalOrders: { increment: 1 },
        lifetimeSpend: { increment: ord.totalAmount },
        lastOrderDate: new Date().toISOString().slice(0, 10),
      },
      create: {
        shopId,
        fullName: ord.customerName,
        phone: ord.customerPhone.slice(0, 64),
        email: ord.customerEmail ?? null,
        totalOrders: 1,
        lifetimeSpend: ord.totalAmount,
        lastOrderDate: new Date().toISOString().slice(0, 10),
      },
    });

    const mappedItems: {
      shopId: string;
      productId: string | null;
      title: string;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
    }[] = [];

    for (const li of ord.items) {
      let matchedProdId: string | null = null;
      if (li.externalProductId) {
        const matched = await prisma.product.findFirst({
          where: { shopId, externalProductId: li.externalProductId },
          select: { id: true },
        });
        matchedProdId = matched?.id ?? null;
      }
      mappedItems.push({
        shopId,
        productId: matchedProdId,
        title: li.title,
        quantity: li.quantity,
        unitPrice: li.unitPrice,
        lineTotal: li.lineTotal,
      });
    }

    const existingCount = await prisma.order.count({ where: { shopId } });
    const baseNum = (ord.orderNumberHint || `WEB-${1001 + existingCount}`)
      .replace(/[^A-Za-z0-9-_]/g, "")
      .slice(0, 24);
    const uniqueNum = `${baseNum}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    await prisma.order.create({
      data: {
        shopId,
        customerId: customer.id,
        orderNumber: uniqueNum,
        source,
        externalOrderId: ord.externalOrderId,
        status: ord.status,
        fulfillmentType: ord.fulfillmentType,
        scheduledFor: ord.scheduledFor,
        subtotal: ord.subtotal,
        deliveryFee: ord.deliveryFee,
        discountAmount: ord.discountAmount,
        totalAmount: ord.totalAmount,
        paymentStatus: ord.paymentStatus,
        customerNotes: ord.customerNotes ?? null,
        items: mappedItems.length > 0 ? { create: mappedItems } : undefined,
      },
    });
    count += 1;
  }

  return count;
}

export async function syncWebsiteForShop(
  shopId: string
): Promise<WebsiteSyncResult> {
  const integration = await prisma.websiteIntegration.findUnique({
    where: { shopId },
  });

  if (!integration || !integration.siteUrl.trim()) {
    return {
      ok: false,
      status: "ERROR",
      productsSynced: 0,
      ordersSynced: 0,
      error: "Save a website URL and credentials before running sync.",
    };
  }

  const platform = integration.platform as WebsitePlatform;
  const consumerKey = decryptSecret(integration.consumerKeyEnc);
  const consumerSecret = decryptSecret(integration.consumerSecretEnc);
  const accessToken = decryptSecret(integration.accessTokenEnc);

  try {
    let pulled: {
      products: RemoteProductPayload[];
      orders: RemoteOrderPayload[];
    };

    if (platform === "WOOCOMMERCE") {
      pulled = await pullWooCommerce({
        siteUrl: integration.siteUrl,
        consumerKey,
        consumerSecret,
        syncProducts: integration.syncProducts,
        syncOrders: integration.syncOrders,
      });
    } else if (platform === "SHOPIFY") {
      pulled = await pullShopify({
        siteUrl: integration.siteUrl,
        accessToken,
        apiVersion: integration.apiVersion,
        syncProducts: integration.syncProducts,
        syncOrders: integration.syncOrders,
      });
    } else {
      pulled = await pullCustomApi({
        siteUrl: integration.siteUrl,
        consumerKey,
        consumerSecret,
        accessToken,
        customProductsPath: integration.customProductsPath || "/products",
        customOrdersPath: integration.customOrdersPath || "/orders",
        customAuthMethod:
          (integration.customAuthMethod as CustomAuthMethod) || "BEARER_TOKEN",
        customAuthHeader: integration.customAuthHeader || "Authorization",
        productsListKey: integration.productsListKey || "products",
        ordersListKey: integration.ordersListKey || "orders",
        productMappingJson: integration.productMappingJson,
        orderMappingJson: integration.orderMappingJson,
        syncProducts: integration.syncProducts,
        syncOrders: integration.syncOrders,
      });
    }

    // 1. Upsert pulled products into tenant catalog
    let productsSynced = 0;
    for (const rp of pulled.products) {
      const catSlug = slugify(rp.categoryName) || "website-catalog";
      const category = await prisma.category.upsert({
        where: { shopId_slug: { shopId, slug: catSlug } },
        update: {},
        create: {
          shopId,
          name: rp.categoryName,
          slug: catSlug,
          description: "Synced from connected bakery website",
          sortOrder: 10,
          isActive: true,
        },
      });

      const existing = await prisma.product.findFirst({
        where: {
          shopId,
          externalSource: platform,
          externalProductId: rp.externalId,
        },
        include: { images: true },
      });

      if (existing) {
        await prisma.product.update({
          where: { id: existing.id },
          data: {
            name: rp.name,
            price: rp.price,
            isAvailable: rp.isAvailable,
            ...(rp.description ? { description: rp.description } : {}),
            ...(rp.sku ? { sku: rp.sku } : {}),
          },
        });
        if (rp.imageUrl && existing.images.length === 0) {
          await prisma.productImage.create({
            data: {
              shopId,
              productId: existing.id,
              url: rp.imageUrl,
              altText: rp.name,
              isPrimary: true,
              sortOrder: 0,
            },
          });
        }
      } else {
        const baseSlug = slugify(rp.name) || "product";
        const uniqueSlug = `${baseSlug}-${rp.externalId.slice(-4)}-${Math.random().toString(36).slice(2, 5)}`;
        await prisma.product.create({
          data: {
            shopId,
            categoryId: category.id,
            name: rp.name,
            slug: uniqueSlug,
            sku: rp.sku ?? null,
            description: rp.description ?? null,
            price: rp.price,
            unit: rp.unit || "item",
            isAvailable: rp.isAvailable,
            isCustomOnly: false,
            externalSource: platform,
            externalProductId: rp.externalId,
            images: rp.imageUrl
              ? {
                  create: {
                    shopId,
                    url: rp.imageUrl,
                    altText: rp.name,
                    isPrimary: true,
                    sortOrder: 0,
                  },
                }
              : undefined,
          },
        });
      }
      productsSynced += 1;
    }

    // 2. Upsert pulled orders into tenant Orders queue
    const orderSource =
      platform === "WOOCOMMERCE"
        ? "WOOCOMMERCE"
        : platform === "SHOPIFY"
          ? "SHOPIFY"
          : "CUSTOM_WEBSITE";
    const ordersSynced = await upsertRemoteOrdersForShop(
      shopId,
      orderSource,
      pulled.orders
    );

    await prisma.websiteIntegration.update({
      where: { shopId },
      data: {
        connectionVerified: true,
        lastSyncStatus: "CONNECTED",
        lastSyncAt: new Date(),
        lastSyncError: null,
        lastSyncedProductsCount: productsSynced,
        lastSyncedOrdersCount: ordersSynced,
      },
    });

    await prisma.shop.update({
      where: { id: shopId },
      data: { websiteUrl: integration.siteUrl },
    });

    return {
      ok: true,
      status: "CONNECTED",
      productsSynced,
      ordersSynced,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Website synchronization failed.";

    await prisma.websiteIntegration.update({
      where: { shopId },
      data: {
        connectionVerified: false,
        lastSyncStatus: "ERROR",
        lastSyncAt: new Date(),
        lastSyncError: message,
      },
    });

    return {
      ok: false,
      status: "ERROR",
      productsSynced: 0,
      ordersSynced: 0,
      error: message,
    };
  }
}
