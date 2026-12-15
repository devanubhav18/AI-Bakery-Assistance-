"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Palette,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { formatCurrency } from "@/lib/currency";
import type {
  CustomAuthMethod,
  IntegrationStatusView,
  MiniSiteTheme,
  Order,
  OrderStatus,
  Product,
  Shop,
  UserRole,
  WebsiteIntegrationView as WebsiteIntegrationData,
  WebsiteLayout,
  WebsiteOrderFieldMap,
  WebsitePlatform,
  WebsiteProductFieldMap,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface WebsiteIntegrationViewProps {
  shop: Shop;
  userRole: UserRole;
  integration: WebsiteIntegrationData | null;
  integrations?: IntegrationStatusView | null;
  products: Product[];
  orders: Order[];
  onSaveWebsiteConfig: (payload: {
    platform: WebsitePlatform;
    siteUrl: string;
    customProductsPath: string;
    customOrdersPath: string;
    customAuthMethod: CustomAuthMethod;
    customAuthHeader: string;
    productsListKey: string;
    ordersListKey: string;
    productMapping: WebsiteProductFieldMap;
    orderMapping: WebsiteOrderFieldMap;
    apiVersion: string;
    consumerKey?: string;
    consumerSecret?: string;
    accessToken?: string;
    syncProducts: boolean;
    syncOrders: boolean;
  }) => Promise<WebsiteIntegrationData>;
  onTestAndSyncWebsite: () => Promise<{
    ok: boolean;
    error?: string;
    productsSynced?: number;
    ordersSynced?: number;
  }>;
  onStartShopifyOAuth: (siteUrl: string) => Promise<{
    url?: string;
    error?: string;
  }>;
  onDisconnectWebsite: () => Promise<void>;
  onSaveMiniSite: (updates: {
    name: string;
    slug?: string;
    phone?: string;
    whatsappPhoneNumber?: string;
    email?: string;
    address?: string;
    logoUrl?: string;
    instagramHandle?: string;
    facebookUrl?: string;
    youtubeUrl?: string;
    openingHours?: string;
    websiteLayout: WebsiteLayout;
    footerText?: string;
    miniSiteEnabled: boolean;
    miniSiteHeadline?: string;
    miniSiteAbout?: string;
    miniSiteHeroImageUrl?: string;
    miniSiteTheme: MiniSiteTheme;
    miniSitePrimaryColor: string;
    miniSiteAccentColor: string;
    miniSiteShowPrices: boolean;
    miniSiteAllowOrders: boolean;
  }) => Promise<void>;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    notifyCustomer: boolean
  ) => Promise<void>;
  onToggleProductAvailability: (productId: string) => void;
  onNavigate: (section: DashboardSectionId) => void;
  onInspectOrder: (orderId: string) => void;
}

const THEME_PRESETS: {
  id: MiniSiteTheme;
  label: string;
  desc: string;
  primary: string;
  accent: string;
}[] = [
  {
    id: "VELVET_ROSE",
    label: "Velvet Rose",
    desc: "Berry crimson & patisserie cream",
    primary: "#7C2D53",
    accent: "#D96B9D",
  },
  {
    id: "WARM_ARTISAN",
    label: "Warm Artisan",
    desc: "Espresso brown & golden crust",
    primary: "#5B3721",
    accent: "#C88A3B",
  },
  {
    id: "MIDNIGHT_GOLD",
    label: "Midnight Gold",
    desc: "Deep plum luxury & champagne gold",
    primary: "#2A2238",
    accent: "#C9A255",
  },
  {
    id: "SAGE_PATISSERIE",
    label: "Sage Botanical",
    desc: "Botanical forest & fresh ivory",
    primary: "#2D503C",
    accent: "#6EA381",
  },
];

export function WebsiteIntegrationView({
  shop,
  userRole,
  integration,
  integrations,
  products,
  orders,
  onSaveWebsiteConfig,
  onTestAndSyncWebsite,
  onStartShopifyOAuth,
  onDisconnectWebsite,
  onSaveMiniSite,
  onUpdateOrderStatus,
  onToggleProductAvailability,
  onNavigate,
  onInspectOrder,
}: WebsiteIntegrationViewProps) {
  const [tab, setTab] = useState<"connect" | "builder" | "orders">("connect");
  const canEdit = userRole === "OWNER" || userRole === "MANAGER";
  const isOwner = userRole === "OWNER";

  // Tab 1: External Website Connection State
  const [platform, setPlatform] = useState<WebsitePlatform>(
    integration?.platform ?? "WOOCOMMERCE"
  );
  const [siteUrl, setSiteUrl] = useState(
    integration?.siteUrl || shop.websiteUrl || ""
  );
  const [customProductsPath, setCustomProductsPath] = useState(
    integration?.customProductsPath || "/products"
  );
  const [customOrdersPath, setCustomOrdersPath] = useState(
    integration?.customOrdersPath || "/orders"
  );
  const [customAuthMethod, setCustomAuthMethod] = useState<CustomAuthMethod>(
    integration?.customAuthMethod ?? "BEARER_TOKEN"
  );
  const [customAuthHeader, setCustomAuthHeader] = useState(
    integration?.customAuthHeader || "Authorization"
  );
  const [productsListKey, setProductsListKey] = useState(
    integration?.productsListKey || "products"
  );
  const [ordersListKey, setOrdersListKey] = useState(
    integration?.ordersListKey || "orders"
  );
  const [prodNameKey, setProdNameKey] = useState(
    integration?.productMapping?.nameKey || "name"
  );
  const [prodPriceKey, setProdPriceKey] = useState(
    integration?.productMapping?.priceKey || "price"
  );
  const [ordTotalKey, setOrdTotalKey] = useState(
    integration?.orderMapping?.totalKey || "totalAmount"
  );
  const [showCustomDocs, setShowCustomDocs] = useState(false);

  const [apiVersion, setApiVersion] = useState(
    integration?.apiVersion || "2025-01"
  );
  const [consumerKey, setConsumerKey] = useState("");
  const [consumerSecret, setConsumerSecret] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [syncProducts, setSyncProducts] = useState(
    integration?.syncProducts ?? true
  );
  const [syncOrders, setSyncOrders] = useState(
    integration?.syncOrders ?? true
  );

  const [savingConfig, setSavingConfig] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);
  const [configErr, setConfigErr] = useState<string | null>(null);

  // Tab 2: Create Your Bakery Website (Mini Website Builder)
  const [miniName, setMiniName] = useState(shop.name);
  const [miniSlug, setMiniSlug] = useState(shop.slug);
  const [miniPhone, setMiniPhone] = useState(shop.phone ?? "");
  const [miniWhatsapp, setMiniWhatsapp] = useState(
    shop.whatsappPhoneNumber ?? ""
  );
  const [miniEmail, setMiniEmail] = useState(shop.email);
  const [miniAddress, setMiniAddress] = useState(shop.address ?? "");
  const [miniOpeningHours, setMiniOpeningHours] = useState(
    shop.openingHours ?? "Mon–Sun · 9:00 AM – 9:30 PM"
  );
  const [miniLogoUrl, setMiniLogoUrl] = useState(shop.logoUrl ?? "");
  const [miniHeroUrl, setMiniHeroUrl] = useState(
    shop.miniSiteHeroImageUrl ?? ""
  );
  const [miniIgHandle, setMiniIgHandle] = useState(shop.instagramHandle ?? "");
  const [miniFbUrl, setMiniFbUrl] = useState(shop.facebookUrl ?? "");
  const [miniYtUrl, setMiniYtUrl] = useState(shop.youtubeUrl ?? "");
  const [miniLayout, setMiniLayout] = useState<WebsiteLayout>(
    shop.websiteLayout ?? "CLASSIC_GRID"
  );
  const [miniFooter, setMiniFooter] = useState(
    shop.footerText ?? `© ${shop.name} · Freshly Baked Daily`
  );
  const [miniEnabled, setMiniEnabled] = useState(Boolean(shop.miniSiteEnabled));
  const [miniHeadline, setMiniHeadline] = useState(
    shop.miniSiteHeadline ?? "Handcrafted cakes, pastries & custom celebrations"
  );
  const [miniAbout, setMiniAbout] = useState(shop.miniSiteAbout ?? "");
  const [miniTheme, setMiniTheme] = useState<MiniSiteTheme>(
    shop.miniSiteTheme ?? "VELVET_ROSE"
  );
  const [miniPrimary, setMiniPrimary] = useState(
    shop.miniSitePrimaryColor ?? "#7C2D53"
  );
  const [miniAccent, setMiniAccent] = useState(
    shop.miniSiteAccentColor ?? "#D96B9D"
  );
  const [miniShowPrices, setMiniShowPrices] = useState(
    shop.miniSiteShowPrices ?? true
  );
  const [miniAllowOrders, setMiniAllowOrders] = useState(
    shop.miniSiteAllowOrders ?? true
  );
  const [savingBuilder, setSavingBuilder] = useState(false);
  const [builderMsg, setBuilderMsg] = useState<string | null>(null);
  const [builderErr, setBuilderErr] = useState<string | null>(null);
  const [uploadingField, setUploadingField] = useState<"logo" | "hero" | null>(
    null
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  const websiteOrders = orders.filter((o) =>
    ["WOOCOMMERCE", "SHOPIFY", "CUSTOM_WEBSITE", "MINI_WEBSITE"].includes(
      o.source || ""
    )
  );
  const websiteRevenue = websiteOrders
    .filter((o) => o.status !== "CANCELLED")
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const handleUploadImage = async (
    file: File | undefined,
    target: "logo" | "hero"
  ) => {
    if (!file) return;
    setUploadingField(target);
    setBuilderErr(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setBuilderErr(data.error || "Image upload failed (JPG/PNG/WebP max 4MB).");
        return;
      }
      if (target === "logo") setMiniLogoUrl(data.url);
      else setMiniHeroUrl(data.url);
    } catch {
      setBuilderErr("Network error uploading image.");
    } finally {
      setUploadingField(null);
    }
  };

  const handleSaveExternalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigErr(null);
    setConfigMsg(null);
    try {
      await onSaveWebsiteConfig({
        platform,
        siteUrl,
        customProductsPath,
        customOrdersPath,
        customAuthMethod,
        customAuthHeader,
        productsListKey,
        ordersListKey,
        productMapping: {
          nameKey: prodNameKey.trim() || "name",
          priceKey: prodPriceKey.trim() || "price",
        },
        orderMapping: {
          totalKey: ordTotalKey.trim() || "totalAmount",
        },
        apiVersion,
        consumerKey: consumerKey.trim() || undefined,
        consumerSecret: consumerSecret.trim() || undefined,
        accessToken: accessToken.trim() || undefined,
        syncProducts,
        syncOrders,
      });
      setConsumerKey("");
      setConsumerSecret("");
      setAccessToken("");
      setConfigMsg(
        "Credentials saved securely. Click 'Test Connection & Sync' to verify live connectivity."
      );
    } catch (err) {
      setConfigErr(
        err instanceof Error ? err.message : "Failed to save website settings."
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestAndSync = async () => {
    setSyncing(true);
    setConfigErr(null);
    setConfigMsg(null);
    const res = await onTestAndSyncWebsite();
    setSyncing(false);
    if (!res.ok) {
      setConfigErr(
        res.error ||
          "Connection test failed. Verify your store URL and API credentials."
      );
      return;
    }
    setConfigMsg(
      `Verified & synced ${res.productsSynced ?? 0} product(s) and ${res.ordersSynced ?? 0} order(s).`
    );
  };

  const handleShopifyOAuth = async () => {
    setOauthLoading(true);
    setConfigErr(null);
    const res = await onStartShopifyOAuth(siteUrl);
    setOauthLoading(false);
    if (!res.url) {
      setConfigErr(
        res.error || "Shopify OAuth credentials are missing in .env."
      );
      return;
    }
    window.location.href = res.url;
  };

  const persistMiniSite = async (override?: Partial<{ miniSiteEnabled: boolean; miniSiteAllowOrders: boolean }>) => {
    const nextEnabled = override?.miniSiteEnabled ?? miniEnabled;
    const nextAllowOrders = override?.miniSiteAllowOrders ?? miniAllowOrders;
    await onSaveMiniSite({
      name: miniName.trim() || shop.name,
      slug: miniSlug.trim() || undefined,
      phone: miniPhone.trim() || undefined,
      whatsappPhoneNumber: miniWhatsapp.trim() || undefined,
      email: miniEmail.trim() || shop.email,
      address: miniAddress.trim() || undefined,
      logoUrl: miniLogoUrl.trim() || undefined,
      instagramHandle: miniIgHandle.trim() || undefined,
      facebookUrl: miniFbUrl.trim() || undefined,
      youtubeUrl: miniYtUrl.trim() || undefined,
      openingHours: miniOpeningHours.trim() || undefined,
      websiteLayout: miniLayout,
      footerText: miniFooter.trim() || undefined,
      miniSiteEnabled: nextEnabled,
      miniSiteHeadline: miniHeadline.trim() || undefined,
      miniSiteAbout: miniAbout.trim() || undefined,
      miniSiteHeroImageUrl: miniHeroUrl.trim() || undefined,
      miniSiteTheme: miniTheme,
      miniSitePrimaryColor: miniPrimary,
      miniSiteAccentColor: miniAccent,
      miniSiteShowPrices: miniShowPrices,
      miniSiteAllowOrders: nextAllowOrders,
    });
  };

  const handleSaveBuilder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBuilder(true);
    setBuilderErr(null);
    setBuilderMsg(null);
    try {
      await persistMiniSite();
      setBuilderMsg(
        miniEnabled
          ? `Your Bakery Website is live at /store/${miniSlug}`
          : "Website customizations saved (currently unpublished)."
      );
    } catch (err) {
      setBuilderErr(
        err instanceof Error ? err.message : "Failed to save bakery website."
      );
    } finally {
      setSavingBuilder(false);
    }
  };

  const copyPublicUrl = () => {
    const relative = `/store/${shop.slug}`;
    const full =
      typeof window !== "undefined"
        ? `${window.location.origin}${relative}`
        : relative;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(full);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    }
  };

  const statusBadge = integration?.connectionVerified ? (
    <Badge variant="success">Connected & Verified</Badge>
  ) : integration?.lastSyncStatus === "ERROR" ? (
    <Badge variant="danger">Sync Error</Badge>
  ) : integration ? (
    <Badge variant="gold">Not Tested</Badge>
  ) : (
    <Badge variant="neutral">Not Configured</Badge>
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Website Integration & Bakery Website Builder"
        subtitle={`Connect WooCommerce, Shopify, or a Custom Website API, or publish your own online storefront for ${shop.name}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab("connect")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === "connect"
                  ? "bg-burgundy text-white shadow-xs"
                  : "border border-border-subtle bg-surface text-ink hover:border-burgundy"
              }`}
            >
              <Globe className="h-4 w-4" />
              External Website API
            </button>
            <button
              type="button"
              onClick={() => setTab("builder")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === "builder"
                  ? "bg-burgundy text-white shadow-xs"
                  : "border border-border-subtle bg-surface text-ink hover:border-burgundy"
              }`}
            >
              <Store className="h-4 w-4" />
              Create Your Bakery Website
            </button>
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === "orders"
                  ? "bg-burgundy text-white shadow-xs"
                  : "border border-border-subtle bg-surface text-ink hover:border-burgundy"
              }`}
            >
              <ShoppingBag className="h-4 w-4" />
              Website Management ({websiteOrders.length})
            </button>
          </div>
        }
      />

      {/* TAB 1: EXTERNAL WEBSITE INTEGRATION */}
      {tab === "connect" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <form
              onSubmit={handleSaveExternalConfig}
              className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
                <div>
                  <h2 className="font-serif text-lg font-semibold text-ink">
                    Website Connection Settings
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Status stays &quot;Not Tested&quot; until live API test &amp;
                    sync actually succeed.
                  </p>
                </div>
                {statusBadge}
              </div>

              {configErr && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{configErr}</span>
                </div>
              )}
              {configMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{configMsg}</span>
                </div>
              )}

              <div className="grid gap-2.5 sm:grid-cols-3">
                {(
                  [
                    {
                      id: "WOOCOMMERCE",
                      label: "WooCommerce",
                      sub: "Official WC REST v3",
                    },
                    {
                      id: "SHOPIFY",
                      label: "Shopify",
                      sub: "OAuth / Admin API",
                    },
                    {
                      id: "CUSTOM_API",
                      label: "Custom Website API",
                      sub: "Configurable REST JSON",
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setPlatform(item.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      platform === item.id
                        ? "border-burgundy bg-burgundy/10"
                        : "border-border-subtle bg-canvas hover:border-burgundy/50"
                    }`}
                  >
                    <p className="text-xs font-semibold text-ink">{item.label}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {item.sub}
                    </p>
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  {platform === "SHOPIFY"
                    ? "Shopify Store Domain *"
                    : "Store / API Base URL *"}
                </label>
                <input
                  type="text"
                  required
                  disabled={!canEdit}
                  value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)}
                  placeholder={
                    platform === "SHOPIFY"
                      ? "https://yourbakery.myshopify.com"
                      : "https://yourbakery.com"
                  }
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              {platform === "WOOCOMMERCE" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-ink">
                      Consumer Key {integration?.hasConsumerKey && "(saved)"}
                    </label>
                    <input
                      type="password"
                      disabled={!canEdit}
                      value={consumerKey}
                      onChange={(e) => setConsumerKey(e.target.value)}
                      placeholder={
                        integration?.hasConsumerKey
                          ? "Leave blank to keep saved key"
                          : "ck_..."
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink">
                      Consumer Secret{" "}
                      {integration?.hasConsumerSecret && "(saved)"}
                    </label>
                    <input
                      type="password"
                      disabled={!canEdit}
                      value={consumerSecret}
                      onChange={(e) => setConsumerSecret(e.target.value)}
                      placeholder={
                        integration?.hasConsumerSecret
                          ? "Leave blank to keep saved secret"
                          : "cs_..."
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                    />
                  </div>
                </div>
              )}

              {platform === "SHOPIFY" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
                    <div>
                      <p className="font-semibold text-ink">
                        Shopify OAuth App Installation
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {integrations?.shopifyOAuth?.configured
                          ? "Shopify OAuth app configured. Authorize your store directly."
                          : "SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET not configured in .env — or paste a Custom App Admin Token below."}
                      </p>
                    </div>
                    {isOwner && (
                      <button
                        type="button"
                        disabled={oauthLoading}
                        onClick={() => void handleShopifyOAuth()}
                        className="rounded-xl border border-burgundy px-3 py-1.5 font-semibold text-burgundy hover:bg-burgundy/10"
                      >
                        {oauthLoading
                          ? "Authorizing..."
                          : "Authorize via Shopify OAuth"}
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-ink">
                        Admin API Access Token{" "}
                        {integration?.hasAccessToken &&
                          `(${integration.credentialPreview})`}
                      </label>
                      <input
                        type="password"
                        disabled={!canEdit}
                        value={accessToken}
                        onChange={(e) => setAccessToken(e.target.value)}
                        placeholder={
                          integration?.hasAccessToken
                            ? "Leave blank to keep saved token"
                            : "shpat_..."
                        }
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink">
                        API Version
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={apiVersion}
                        onChange={(e) => setApiVersion(e.target.value)}
                        placeholder="2025-01"
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                    </div>
                  </div>
                </div>
              )}

              {platform === "CUSTOM_API" && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-ink">
                        Products Endpoint Path
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={customProductsPath}
                        onChange={(e) => setCustomProductsPath(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink">
                        Orders Endpoint Path
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={customOrdersPath}
                        onChange={(e) => setCustomOrdersPath(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink">
                        Authentication Method
                      </label>
                      <select
                        disabled={!canEdit}
                        value={customAuthMethod}
                        onChange={(e) =>
                          setCustomAuthMethod(e.target.value as CustomAuthMethod)
                        }
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      >
                        <option value="BEARER_TOKEN">Bearer Token</option>
                        <option value="API_KEY_HEADER">Custom API Key Header</option>
                        <option value="BASIC_AUTH">HTTP Basic Auth</option>
                        <option value="NONE">Public / No Auth</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink">
                        Header Name
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit || customAuthMethod === "NONE"}
                        value={customAuthHeader}
                        onChange={(e) => setCustomAuthHeader(e.target.value)}
                        placeholder="Authorization or x-api-key"
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                    </div>
                  </div>

                  {customAuthMethod === "BASIC_AUTH" ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={consumerKey}
                        onChange={(e) => setConsumerKey(e.target.value)}
                        placeholder="Basic Auth Username"
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                      <input
                        type="password"
                        disabled={!canEdit}
                        value={consumerSecret}
                        onChange={(e) => setConsumerSecret(e.target.value)}
                        placeholder="Basic Auth Password"
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                    </div>
                  ) : (
                    customAuthMethod !== "NONE" && (
                      <input
                        type="password"
                        disabled={!canEdit}
                        value={accessToken}
                        onChange={(e) => setAccessToken(e.target.value)}
                        placeholder={
                          integration?.hasAccessToken
                            ? `Saved (${integration.credentialPreview})`
                            : "Enter API key or Bearer token"
                        }
                        className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                      />
                    )
                  )}

                  {/* Field Mapping Config */}
                  <div className="rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-semibold text-ink">
                        JSON Sync Field Mapping
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCustomDocs((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-burgundy hover:underline"
                      >
                        <BookOpen className="h-3 w-3" />
                        {showCustomDocs ? "Hide API Format" : "Supported JSON Format"}
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-5">
                      <input
                        type="text"
                        value={productsListKey}
                        onChange={(e) => setProductsListKey(e.target.value)}
                        placeholder="products"
                        title="Products JSON array key"
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                      <input
                        type="text"
                        value={prodNameKey}
                        onChange={(e) => setProdNameKey(e.target.value)}
                        placeholder="name"
                        title="Product name field"
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                      <input
                        type="text"
                        value={prodPriceKey}
                        onChange={(e) => setProdPriceKey(e.target.value)}
                        placeholder="price"
                        title="Product price field"
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                      <input
                        type="text"
                        value={ordersListKey}
                        onChange={(e) => setOrdersListKey(e.target.value)}
                        placeholder="orders"
                        title="Orders JSON array key"
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                      <input
                        type="text"
                        value={ordTotalKey}
                        onChange={(e) => setOrdTotalKey(e.target.value)}
                        placeholder="totalAmount"
                        title="Order total field"
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                    </div>
                    {showCustomDocs && (
                      <pre className="mt-2 overflow-x-auto rounded-lg bg-surface p-2 text-[10px] text-ink-muted">
{`GET {base}${customProductsPath}: { "products": [{ "id": "p1", "name": "Truffle Cake", "price": 750, "category": "Cakes", "isAvailable": true, "imageUrl": "https://..." }] }
GET {base}${customOrdersPath}:   { "orders":   [{ "id": "o1", "orderNumber": "101", "customerName": "Riya", "customerPhone": "+9198...", "totalAmount": 750, "items": [{ "productId": "p1", "title": "Truffle Cake", "quantity": 1, "unitPrice": 750 }] }] }`}
                      </pre>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-5 pt-1 text-xs text-ink">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={syncProducts}
                    onChange={(e) => setSyncProducts(e.target.checked)}
                    className="h-4 w-4 accent-burgundy"
                  />
                  Sync Products, Prices, Images &amp; Stock
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={syncOrders}
                    onChange={(e) => setSyncOrders(e.target.checked)}
                    className="h-4 w-4 accent-burgundy"
                  />
                  Import Website Orders to Orders Section
                </label>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
                    >
                      {savingConfig ? "Saving..." : "Save Configuration"}
                    </button>
                    <button
                      type="button"
                      disabled={syncing || !integration}
                      onClick={() => void handleTestAndSync()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-burgundy bg-burgundy/10 px-4 py-2 text-xs font-semibold text-burgundy hover:bg-burgundy/20 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                      />
                      {syncing
                        ? "Verifying & Syncing..."
                        : "Test Connection & Sync"}
                    </button>
                  </div>
                  {isOwner && integration && (
                    <button
                      type="button"
                      onClick={() => void onDisconnectWebsite()}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Disconnect Store
                    </button>
                  )}
                </div>
              )}
            </form>
          </div>

          <div className="space-y-4 lg:col-span-5">
            {integration ? (
              <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
                <h3 className="font-serif text-base font-semibold text-ink">
                  Sync Diagnostics &amp; Push Webhook
                </h3>
                <div className="grid gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                    <p className="text-ink-muted">Status</p>
                    <p className="mt-1 font-semibold text-ink">
                      {integration.lastSyncStatus}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                    <p className="text-ink-muted">Products</p>
                    <p className="mt-1 font-semibold text-ink">
                      {integration.lastSyncedProductsCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                    <p className="text-ink-muted">Orders</p>
                    <p className="mt-1 font-semibold text-ink">
                      {integration.lastSyncedOrdersCount}
                    </p>
                  </div>
                </div>
                {integration.lastSyncAt && (
                  <p className="text-[11px] text-ink-muted">
                    Last Sync Attempt:{" "}
                    {new Date(integration.lastSyncAt).toLocaleString("en-IN", {
                      timeZone: shop.timezone || "Asia/Kolkata",
                    })}
                  </p>
                )}
                {integration.lastSyncError && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-200">
                    <strong>Sync Error:</strong> {integration.lastSyncError}
                  </div>
                )}
                {integration.webhookSecret && (
                  <div className="space-y-1.5 rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
                    <p className="font-semibold text-ink">
                      Real-Time Push Order Webhook
                    </p>
                    <code className="block truncate text-[11px] text-ink-muted">
                      POST /api/webhooks/website/{shop.slug}
                    </code>
                    <p className="text-[11px] text-ink-muted">
                      Header:{" "}
                      <code>
                        x-bakery-webhook-secret: {integration.webhookSecret}
                      </code>
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
                <EmptyState
                  icon={Globe}
                  title="No External Store Configured"
                  description="Choose WooCommerce, Shopify, or Custom API on the left to sync an existing website—or use Create Your Bakery Website for an instant online storefront."
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CREATE YOUR BAKERY WEBSITE (MINI WEBSITE BUILDER) */}
      {tab === "builder" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveBuilder}
            className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
              <div>
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Create Your Bakery Website
                </h2>
                <p className="text-xs text-ink-muted">
                  Public URL:{" "}
                  <code className="rounded bg-canvas px-1.5 py-0.5">
                    /store/{shop.slug}
                  </code>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={shop.miniSiteEnabled ? "success" : "neutral"}>
                  {shop.miniSiteEnabled ? "Published" : "Unpublished"}
                </Badge>
                <button
                  type="button"
                  onClick={copyPublicUrl}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedUrl ? "Copied!" : "Copy URL"}
                </button>
                <a
                  href={`/store/${shop.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-burgundy px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110"
                >
                  Preview Site <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {builderErr && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
                {builderErr}
              </div>
            )}
            {builderMsg && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                {builderMsg}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
                <div>
                  <p className="font-semibold text-ink">Publish Website Live</p>
                  <p className="text-[11px] text-ink-muted">
                    Temporarily unpublish anytime
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={miniEnabled}
                  onChange={(e) => setMiniEnabled(e.target.checked)}
                  className="h-4 w-4 accent-burgundy"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
                <div>
                  <p className="font-semibold text-ink">Enable Online Ordering</p>
                  <p className="text-[11px] text-ink-muted">
                    Accept cart orders into Orders
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={miniAllowOrders}
                  onChange={(e) => setMiniAllowOrders(e.target.checked)}
                  className="h-4 w-4 accent-burgundy"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Bakery Name
                </label>
                <input
                  type="text"
                  required
                  disabled={!canEdit}
                  value={miniName}
                  onChange={(e) => setMiniName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  Unique URL Slug (/store/...)
                </label>
                <input
                  type="text"
                  required
                  disabled={!canEdit}
                  value={miniSlug}
                  onChange={(e) => setMiniSlug(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  Bakery Logo URL
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={miniLogoUrl}
                    onChange={(e) => setMiniLogoUrl(e.target.value)}
                    placeholder="/uploads/logo.png"
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  {canEdit && (
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 text-xs font-semibold text-ink hover:border-burgundy">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingField === "logo" ? "..." : "Upload"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadImage(e.target.files?.[0], "logo")
                        }
                      />
                    </label>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  Cover / Banner Image URL
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={miniHeroUrl}
                    onChange={(e) => setMiniHeroUrl(e.target.value)}
                    placeholder="/uploads/banner.jpg"
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  {canEdit && (
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-2.5 text-xs font-semibold text-ink hover:border-burgundy">
                      <ImageIcon className="h-3.5 w-3.5" />
                      {uploadingField === "hero" ? "..." : "Upload"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadImage(e.target.files?.[0], "hero")
                        }
                      />
                    </label>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">
                  Hero Headline
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniHeadline}
                  onChange={(e) => setMiniHeadline(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">
                  Bakery Description / About
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={miniAbout}
                  onChange={(e) => setMiniAbout(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  Contact Number
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniPhone}
                  onChange={(e) => setMiniPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  WhatsApp Order Number
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniWhatsapp}
                  onChange={(e) => setMiniWhatsapp(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  Opening Hours
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniOpeningHours}
                  onChange={(e) => setMiniOpeningHours(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  Contact Email
                </label>
                <input
                  type="email"
                  disabled={!canEdit}
                  value={miniEmail}
                  onChange={(e) => setMiniEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink">
                  Bakery Address
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniAddress}
                  onChange={(e) => setMiniAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink">
                  Instagram Handle
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniIgHandle}
                  onChange={(e) => setMiniIgHandle(e.target.value)}
                  placeholder="@yourbakery"
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Facebook URL
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniFbUrl}
                  onChange={(e) => setMiniFbUrl(e.target.value)}
                  placeholder="https://facebook.com/..."
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  YouTube URL
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniYtUrl}
                  onChange={(e) => setMiniYtUrl(e.target.value)}
                  placeholder="https://youtube.com/..."
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Footer Information
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={miniFooter}
                  onChange={(e) => setMiniFooter(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                />
              </div>
            </div>

            {/* Layout & Theme */}
            <div className="space-y-3 border-t border-border-subtle pt-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <LayoutTemplate className="h-3.5 w-3.5 text-burgundy" />
                    Website Layout
                  </label>
                  <select
                    disabled={!canEdit}
                    value={miniLayout}
                    onChange={(e) =>
                      setMiniLayout(e.target.value as WebsiteLayout)
                    }
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  >
                    <option value="CLASSIC_GRID">Classic 2-Column Grid</option>
                    <option value="BOUTIQUE_CARDS">Boutique 3-Column Cards</option>
                    <option value="EDITORIAL_SHOWCASE">
                      Editorial Horizontal Showcase
                    </option>
                  </select>
                </div>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs">
                  <span>Show Prices in {shop.currency}</span>
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={miniShowPrices}
                    onChange={(e) => setMiniShowPrices(e.target.checked)}
                    className="h-4 w-4 accent-burgundy"
                  />
                </label>
              </div>

              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Palette className="h-4 w-4 text-burgundy" />
                Theme Presets &amp; Colors
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => {
                      setMiniTheme(preset.id);
                      setMiniPrimary(preset.primary);
                      setMiniAccent(preset.accent);
                    }}
                    className={`flex items-center justify-between rounded-xl border p-2.5 text-left text-xs ${
                      miniTheme === preset.id
                        ? "border-burgundy bg-burgundy/10"
                        : "border-border-subtle bg-canvas"
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-ink">{preset.label}</p>
                      <p className="text-[11px] text-ink-muted">{preset.desc}</p>
                    </div>
                    <div className="flex gap-1">
                      <span
                        className="h-4 w-4 rounded-full border border-white/40"
                        style={{ backgroundColor: preset.primary }}
                      />
                      <span
                        className="h-4 w-4 rounded-full border border-white/40"
                        style={{ backgroundColor: preset.accent }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end border-t border-border-subtle pt-3">
                <button
                  type="submit"
                  disabled={savingBuilder}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-burgundy px-5 py-2.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {savingBuilder ? "Saving Website..." : "Save Bakery Website"}
                </button>
              </div>
            )}
          </form>

          {/* Right Preview */}
          <div className="space-y-4 lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs">
              <div
                className="p-5 text-white"
                style={{
                  background: `linear-gradient(135deg, ${miniPrimary}, ${miniAccent})`,
                }}
              >
                <p className="text-[11px] uppercase tracking-wider opacity-80">
                  Live Storefront Preview · /store/{miniSlug}
                </p>
                <h3 className="mt-1 font-serif text-xl font-semibold">
                  {miniName || shop.name}
                </h3>
                <p className="mt-1 text-xs opacity-90">{miniHeadline}</p>
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                    <Layers className="h-4 w-4 text-burgundy" />
                    Catalog on Storefront ({products.filter((p) => p.isAvailable).length} active)
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate("products")}
                    className="inline-flex min-h-[32px] items-center rounded-lg px-2 py-1 font-semibold text-burgundy hover:underline"
                  >
                    Manage Products →
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {products
                    .filter((p) => p.isAvailable)
                    .slice(0, 4)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl border border-border-subtle bg-canvas p-2.5 text-xs"
                      >
                        <p className="truncate font-semibold text-ink">{p.name}</p>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
                          {miniShowPrices
                            ? formatCurrency(p.price, shop.currency)
                            : "Price hidden"}
                        </p>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WEBSITE ORDERS & MANAGEMENT (MODULE 5) */}
      {tab === "orders" && (
        <div className="space-y-6">
          {/* Analytics & Quick Publish Controls */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <p className="text-xs font-medium text-ink-muted">
                Recorded Website Visits
              </p>
              <p className="mt-1 flex items-center gap-2 font-serif text-2xl font-semibold text-ink">
                <Eye className="h-5 w-5 text-burgundy" />
                {shop.storefrontViews ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <p className="text-xs font-medium text-ink-muted">
                Website Orders
              </p>
              <p className="mt-1 font-serif text-2xl font-semibold text-ink">
                {websiteOrders.length}
              </p>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <p className="text-xs font-medium text-ink-muted">
                Website Order Value
              </p>
              <p className="mt-1 font-serif text-2xl font-semibold text-burgundy">
                {formatCurrency(websiteRevenue, shop.currency)}
              </p>
            </div>
            <div className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">Website Status</span>
                <Badge variant={shop.miniSiteEnabled ? "success" : "neutral"}>
                  {shop.miniSiteEnabled ? "Live" : "Paused"}
                </Badge>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() =>
                    void persistMiniSite({
                      miniSiteEnabled: !shop.miniSiteEnabled,
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-burgundy py-1.5 text-xs font-semibold text-burgundy hover:bg-burgundy/10"
                >
                  {shop.miniSiteEnabled
                    ? "Temporarily Unpublish Site"
                    : "Publish Website Live"}
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Website Orders Table with Inline Status Update */}
            <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs lg:col-span-7">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Website Orders &amp; Customer Details
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate("orders")}
                  className="text-xs font-semibold text-burgundy hover:underline"
                >
                  Open All Orders →
                </button>
              </div>

              {websiteOrders.length === 0 ? (
                <EmptyState
                  icon={ShoppingBag}
                  title="No Website Orders Yet"
                  description="Publish your website at /store/ or sync WooCommerce/Shopify to manage website orders here."
                />
              ) : (
                <div className="space-y-2.5">
                  {websiteOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onInspectOrder(ord.id)}
                          className="font-semibold text-burgundy hover:underline"
                        >
                          {ord.orderNumber} · {ord.customerName}
                        </button>
                        <div className="flex items-center gap-2">
                          <Badge variant="gold">
                            {ord.source === "MINI_WEBSITE" ||
                            ord.source === "CUSTOM_WEBSITE"
                              ? "Website"
                              : ord.source}
                          </Badge>
                          <select
                            value={ord.status}
                            onChange={(e) =>
                              void onUpdateOrderStatus(
                                ord.id,
                                e.target.value as OrderStatus,
                                false
                              )
                            }
                            className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-ink"
                          >
                            <option value="PENDING">Pending</option>
                            <option value="CONFIRMED">Confirmed</option>
                            <option value="IN_BAKING">In Baking</option>
                            <option value="READY_FOR_PICKUP">Ready</option>
                            <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                            <option value="COMPLETED">Completed</option>
                            <option value="CANCELLED">Cancelled</option>
                          </select>
                        </div>
                      </div>
                      <p className="mt-1 text-ink-muted">
                        {ord.fulfillmentType} ({ord.scheduledFor}) ·{" "}
                        {ord.items
                          .map((i) => `${i.quantity}x ${i.title}`)
                          .join(", ")}
                      </p>
                      {(ord.deliveryAddress || ord.customerNotes) && (
                        <p className="mt-1 text-[11px] text-ink-muted">
                          {ord.deliveryAddress || ord.customerNotes}
                        </p>
                      )}
                      <p className="mt-1 font-semibold text-ink">
                        Total: {formatCurrency(ord.totalAmount, shop.currency)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Product Availability Quick Manager */}
            <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Storefront Product Availability
                </h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      void persistMiniSite({
                        miniSiteAllowOrders: !shop.miniSiteAllowOrders,
                      })
                    }
                    className="inline-flex min-h-[34px] items-center rounded-lg px-2 py-1 text-xs font-semibold text-burgundy hover:underline"
                  >
                    {shop.miniSiteAllowOrders
                      ? "Disable Ordering"
                      : "Enable Ordering"}
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {products.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No products created yet.
                  </p>
                ) : (
                  products.map((prod) => (
                    <div
                      key={prod.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">
                          {prod.name}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {formatCurrency(prod.price, shop.currency)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleProductAvailability(prod.id)}
                        className={`inline-flex min-h-[34px] shrink-0 items-center rounded-lg px-3 py-1.5 text-[11px] font-semibold ${
                          prod.isAvailable
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {prod.isAvailable ? "In Stock" : "Paused"}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
