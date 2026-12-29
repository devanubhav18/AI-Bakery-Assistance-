"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AuthScreen } from "@/components/auth/AuthScreen";
import {
  CategoriesView,
  type CategoryFormValues,
} from "@/components/dashboard/CategoriesView";
import {
  CustomCakesView,
  type CreateCustomCakeValues,
} from "@/components/dashboard/CustomCakesView";
import { CustomersView, type CustomerFormValues } from "@/components/dashboard/CustomersView";
import { HelpSupportView } from "@/components/dashboard/HelpSupportView";
import {
  IntegrationsView,
  type IntegrationsTabId,
} from "@/components/dashboard/IntegrationsView";
import { InstagramIntegrationView } from "@/components/dashboard/InstagramIntegrationView";
import { ManageAssistantView } from "@/components/dashboard/ManageAssistantView";
import { OrdersView, type CreateOrderValues } from "@/components/dashboard/OrdersView";
import { OverviewView } from "@/components/dashboard/OverviewView";
import { PosBillingView, type PosBillSubmitPayload } from "@/components/dashboard/PosBillingView";
import { PrintersView } from "@/components/dashboard/PrintersView";
import type { ProductFormValues } from "@/components/dashboard/ProductModals";
import { ProductsView } from "@/components/dashboard/ProductsView";
import { SettingsView } from "@/components/dashboard/SettingsView";
import { SubscriptionView } from "@/components/dashboard/SubscriptionView";
import { UnifiedInboxView } from "@/components/dashboard/UnifiedInboxView";
import { WebsiteIntegrationView } from "@/components/dashboard/WebsiteIntegrationView";
import { WhatsAppInboxView } from "@/components/dashboard/WhatsAppInboxView";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  buildKitchenTicketPayload,
  buildPackingSlipPayload,
  buildReceiptPrintPayload,
  buildTestPagePayload,
  extractOrderItemsForTicket,
  resolvePrinterForDocument,
} from "@/lib/printTemplates";
import {
  type BleSessionHandle,
  type UsbSessionHandle,
  dispatchPrintToTarget,
  pairBleThermalPrinter,
  pairWebUsbThermalPrinter,
} from "@/lib/printerDispatch";
import type {
  AiProviderDescriptor,
  AiUsageSummaryView,
  BillingCounter,
  Category,
  CostBreakdownView,
  CouponOfferView,
  CustomAuthMethod,
  CustomCakeRequest,
  Customer,
  InstagramCategoryTag,
  InstagramComment,
  InstagramConnectionView,
  InstagramConversation,
  InstagramConversationStatus,
  InstagramOAuthProvider,
  IntegrationStatusView,
  Invoice,
  InvoiceStatus,
  MembershipEntitlementView,
  MembershipTransactionView,
  MiniSiteTheme,
  Order,
  OrderStatus,
  PaymentStatus,
  PlatformAiConfigView,
  PosAuditLogView,
  PosPaymentMethod,
  PosPrintMode,
  PrintDocumentType,
  PrintJobView,
  PrintTemplatesSettings,
  PrinterBridgeDeviceView,
  PrinterConnectionType,
  PrinterPaperSize,
  PrinterProfileView,
  PrinterRoleType,
  PrinterRoutingRuleView,
  Product,
  SaasNotificationLogView,
  SaasPlanView,
  SaasPlatformPolicyView,
  SecurityAuditLogView,
  Shop,
  StockMovementView,
  TeamMemberOption,
  UserRole,
  WebsiteIntegrationView as WebsiteIntegrationData,
  WebsiteLayout,
  WebsiteOrderFieldMap,
  WebsitePlatform,
  WebsiteProductFieldMap,
  WhatsAppConnectionView,
  WhatsAppConversation,
  WhatsAppOnboardingMode,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isPlatformAdmin?: boolean;
  activeShopId: string;
}

export function BakeryDashboard() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShop, setActiveShop] = useState<Shop | null>(null);

  const [activeSection, setActiveSection] =
    useState<DashboardSectionId>("overview");
  const [integrationsInitialTab, setIntegrationsInitialTab] =
    useState<IntegrationsTabId>("whatsapp");
  const [assistantInitialTab, setAssistantInitialTab] = useState<
    "membership" | "providers" | "channels" | "brain" | "knowledge" | "sandbox"
  >("membership");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [productCategoryFilter, setProductCategoryFilter] =
    useState<string>("ALL");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [focusedCakeId, setFocusedCakeId] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customCakes, setCustomCakes] = useState<CustomCakeRequest[]>([]);
  const [conversations, setConversations] = useState<WhatsAppConversation[]>(
    []
  );
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [counters, setCounters] = useState<BillingCounter[]>([]);
  const [websiteIntegration, setWebsiteIntegration] =
    useState<WebsiteIntegrationData | null>(null);
  const [whatsappConnection, setWhatsappConnection] =
    useState<WhatsAppConnectionView | null>(null);
  const [instagramConnection, setInstagramConnection] =
    useState<InstagramConnectionView | null>(null);
  const [membershipEntitlement, setMembershipEntitlement] =
    useState<MembershipEntitlementView | null>(null);
  const [membershipTransactions, setMembershipTransactions] = useState<
    MembershipTransactionView[]
  >([]);
  const [aiUsageSummary, setAiUsageSummary] =
    useState<AiUsageSummaryView | null>(null);
  const [aiProviderCatalog, setAiProviderCatalog] = useState<
    AiProviderDescriptor[]
  >([]);
  const [canManagePlatform, setCanManagePlatform] = useState(false);
  const [platformAiConfig, setPlatformAiConfig] =
    useState<PlatformAiConfigView | null>(null);
  const [costBreakdown, setCostBreakdown] = useState<CostBreakdownView | null>(
    null
  );
  const [securityAuditLogs, setSecurityAuditLogs] = useState<
    SecurityAuditLogView[]
  >([]);
  const [couponOffers, setCouponOffers] = useState<CouponOfferView[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovementView[]>([]);
  const [posAuditLogs, setPosAuditLogs] = useState<PosAuditLogView[]>([]);
  const [printers, setPrinters] = useState<PrinterProfileView[]>([]);
  const [printerRoutes, setPrinterRoutes] = useState<PrinterRoutingRuleView[]>(
    []
  );
  const [printerBridges, setPrinterBridges] = useState<
    PrinterBridgeDeviceView[]
  >([]);
  const [printJobs, setPrintJobs] = useState<PrintJobView[]>([]);
  const [usbHandles, setUsbHandles] = useState<
    Record<string, UsbSessionHandle>
  >({});
  const [bleHandles, setBleHandles] = useState<
    Record<string, BleSessionHandle>
  >({});
  const [saasPlans, setSaasPlans] = useState<SaasPlanView[]>([]);
  const [saasPolicy, setSaasPolicy] = useState<SaasPlatformPolicyView | null>(
    null
  );
  const [saasNotifications, setSaasNotifications] = useState<
    SaasNotificationLogView[]
  >([]);
  const [saasGatewayStatus, setSaasGatewayStatus] = useState<{
    razorpayConfigured?: boolean;
    razorpayMissingVars?: string[];
    stripeConfigured?: boolean;
  } | null>(null);
  const [instagramConversations, setInstagramConversations] = useState<
    InstagramConversation[]
  >([]);
  const [instagramComments, setInstagramComments] = useState<
    InstagramComment[]
  >([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberOption[]>([]);
  const [integrations, setIntegrations] =
    useState<IntegrationStatusView | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [todayIso, setTodayIso] = useState<string>("2026-12-03");
  const [nowMs, setNowMs] = useState<number>(1796280000000);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const loadDashboardData = useCallback(async () => {
    setLoadingData(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        setCurrentUser(null);
        return;
      }
      const data = (await res.json()) as {
        shop?: Shop;
        categories?: Category[];
        products?: Product[];
        customers?: Customer[];
        orders?: Order[];
        customCakes?: CustomCakeRequest[];
        conversations?: WhatsAppConversation[];
        invoices?: Invoice[];
        counters?: BillingCounter[];
        websiteIntegration?: WebsiteIntegrationData | null;
        whatsappConnection?: WhatsAppConnectionView | null;
        instagramConnection?: InstagramConnectionView | null;
        membershipEntitlement?: MembershipEntitlementView | null;
        membershipTransactions?: MembershipTransactionView[];
        aiUsageSummary?: AiUsageSummaryView | null;
        aiProviderCatalog?: AiProviderDescriptor[];
        canManagePlatform?: boolean;
        platformAiConfig?: PlatformAiConfigView | null;
        costBreakdown?: CostBreakdownView | null;
        securityAuditLogs?: SecurityAuditLogView[];
        couponOffers?: CouponOfferView[];
        stockMovements?: StockMovementView[];
        posAuditLogs?: PosAuditLogView[];
        printers?: PrinterProfileView[];
        printerRoutes?: PrinterRoutingRuleView[];
        printerBridges?: PrinterBridgeDeviceView[];
        printJobs?: PrintJobView[];
        saasPlans?: SaasPlanView[];
        saasPolicy?: SaasPlatformPolicyView | null;
        saasNotifications?: SaasNotificationLogView[];
        saasGatewayStatus?: {
          razorpayConfigured?: boolean;
          razorpayMissingVars?: string[];
          stripeConfigured?: boolean;
        } | null;
        instagramConversations?: InstagramConversation[];
        instagramComments?: InstagramComment[];
        teamMembers?: TeamMemberOption[];
        integrations?: IntegrationStatusView;
        error?: string;
      };
      if (!res.ok || !data.shop) {
        notify("error", data.error || "Failed to load dashboard data.");
        return;
      }
      setActiveShop(data.shop);
      setCategories(data.categories ?? []);
      setProducts(data.products ?? []);
      setCustomers(data.customers ?? []);
      setOrders(data.orders ?? []);
      setCustomCakes(data.customCakes ?? []);
      setConversations(data.conversations ?? []);
      setInvoices(data.invoices ?? []);
      setCounters(data.counters ?? []);
      setWebsiteIntegration(data.websiteIntegration ?? null);
      setWhatsappConnection(data.whatsappConnection ?? null);
      setInstagramConnection(data.instagramConnection ?? null);
      setMembershipEntitlement(data.membershipEntitlement ?? null);
      setMembershipTransactions(data.membershipTransactions ?? []);
      setAiUsageSummary(data.aiUsageSummary ?? null);
      setAiProviderCatalog(data.aiProviderCatalog ?? []);
      setCanManagePlatform(Boolean(data.canManagePlatform));
      setPlatformAiConfig(data.platformAiConfig ?? null);
      setCostBreakdown(data.costBreakdown ?? null);
      setSecurityAuditLogs(data.securityAuditLogs ?? []);
      setCouponOffers(data.couponOffers ?? []);
      setStockMovements(data.stockMovements ?? []);
      setPosAuditLogs(data.posAuditLogs ?? []);
      setPrinters(data.printers ?? []);
      setPrinterRoutes(data.printerRoutes ?? []);
      setPrinterBridges(data.printerBridges ?? []);
      setPrintJobs(data.printJobs ?? []);
      setSaasPlans(data.saasPlans ?? []);
      setSaasPolicy(data.saasPolicy ?? null);
      setSaasNotifications(data.saasNotifications ?? []);
      setSaasGatewayStatus(data.saasGatewayStatus ?? null);
      setInstagramConversations(data.instagramConversations ?? []);
      setInstagramComments(data.instagramComments ?? []);
      setTeamMembers(data.teamMembers ?? []);
      setIntegrations(data.integrations ?? null);
    } catch {
      notify("error", "Network error loading dashboard data.");
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshDashboardFromAuth = useCallback(async () => {
    const res = await fetch("/api/auth/session", { cache: "no-store" });
    const data = (await res.json()) as {
      authenticated: boolean;
      user?: SessionUser;
      shops?: Shop[];
      integrations?: IntegrationStatusView;
    };
    if (data.authenticated && data.user) {
      setCurrentUser(data.user);
      setShops(data.shops ?? []);
      setIntegrations(data.integrations ?? null);
      await loadDashboardData();
    } else {
      setCurrentUser(null);
      setShops([]);
    }
    setAuthChecked(true);
  }, [loadDashboardData]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        const data = (await res.json()) as {
          authenticated: boolean;
          user?: SessionUser;
          shops?: Shop[];
          integrations?: IntegrationStatusView;
        };
        if (!active) return;
        setTodayIso(
          new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
        );
        setNowMs(Date.now());
        if (typeof window !== "undefined") {
          const sp = new URLSearchParams(window.location.search);
          if (sp.get("section") === "instagram") {
            setActiveSection("instagram");
          }
          const igOauth = sp.get("ig_oauth");
          const igErr = sp.get("ig_error");
          if (igOauth === "connected") {
            notify("success", "Instagram Professional account connected via Meta OAuth.");
          } else if (igOauth === "error" && igErr) {
            notify("error", igErr);
          }
        }
        if (data.authenticated && data.user) {
          setCurrentUser(data.user);
          setShops(data.shops ?? []);
          setIntegrations(data.integrations ?? null);
          const dashRes = await fetch("/api/dashboard", { cache: "no-store" });
          if (dashRes.ok && active) {
            const dash = (await dashRes.json()) as {
              shop?: Shop;
              categories?: Category[];
              products?: Product[];
              customers?: Customer[];
              orders?: Order[];
              customCakes?: CustomCakeRequest[];
              conversations?: WhatsAppConversation[];
              invoices?: Invoice[];
              counters?: BillingCounter[];
              websiteIntegration?: WebsiteIntegrationData | null;
              whatsappConnection?: WhatsAppConnectionView | null;
              instagramConnection?: InstagramConnectionView | null;
              membershipEntitlement?: MembershipEntitlementView | null;
              membershipTransactions?: MembershipTransactionView[];
              aiUsageSummary?: AiUsageSummaryView | null;
              instagramConversations?: InstagramConversation[];
              integrations?: IntegrationStatusView;
            };
            if (dash.shop) {
              setActiveShop(dash.shop);
              setCategories(dash.categories ?? []);
              setProducts(dash.products ?? []);
              setCustomers(dash.customers ?? []);
              setOrders(dash.orders ?? []);
              setCustomCakes(dash.customCakes ?? []);
              setConversations(dash.conversations ?? []);
              setInvoices(dash.invoices ?? []);
              setCounters(dash.counters ?? []);
              setWebsiteIntegration(dash.websiteIntegration ?? null);
              setWhatsappConnection(dash.whatsappConnection ?? null);
              setInstagramConnection(dash.instagramConnection ?? null);
              setMembershipEntitlement(dash.membershipEntitlement ?? null);
              setMembershipTransactions(dash.membershipTransactions ?? []);
              setAiUsageSummary(dash.aiUsageSummary ?? null);
              setInstagramConversations(dash.instagramConversations ?? []);
              setIntegrations(dash.integrations ?? null);
            }
          }
        }
      } catch {
        if (active) setCurrentUser(null);
      } finally {
        if (active) setAuthChecked(true);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setCurrentUser(null);
    setActiveShop(null);
    setShops([]);
  };

  const handleSelectShop = async (shopId: string) => {
    const res = await fetch("/api/auth/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shopId }),
    });
    const data = (await res.json()) as {
      activeShopId?: string;
      role?: UserRole;
      error?: string;
    };
    if (!res.ok) {
      notify("error", data.error || "Unable to switch bakery tenant.");
      return;
    }
    setCurrentUser((prev) =>
      prev
        ? {
            ...prev,
            activeShopId: data.activeShopId ?? shopId,
            role: data.role ?? prev.role,
          }
        : prev
    );
    setProductCategoryFilter("ALL");
    setSelectedOrderId(null);
    setFocusedCakeId(null);
    await loadDashboardData();
  };

  const handleSelectSection = (section: DashboardSectionId) => {
    if (section === "whatsapp-inbox") {
      setActiveSection("unified-inbox");
    } else if (section === "instagram") {
      setIntegrationsInitialTab("instagram");
      setActiveSection("integrations");
    } else if (section === "website") {
      setIntegrationsInitialTab("website");
      setActiveSection("integrations");
    } else {
      if (section === "assistant") {
        setAssistantInitialTab("membership");
      }
      setActiveSection(section);
    }
    if (section !== "orders") setSelectedOrderId(null);
    if (section !== "custom-cakes") setFocusedCakeId(null);
  };

  const handleInspectOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    setActiveSection("orders");
  };

  const handleInspectCustomCake = (requestId: string) => {
    setFocusedCakeId(requestId);
    setActiveSection("custom-cakes");
  };

  // --- Products API Handlers ---
  const handleAddProduct = async (values: ProductFormValues) => {
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { product?: Product; error?: string };
    if (!res.ok || !data.product) {
      notify("error", data.error || "Failed to create product.");
      return;
    }
    setProducts((prev) => [data.product!, ...prev]);
    notify("success", `Saved "${data.product.name}" to database.`);
  };

  const handleUpdateProduct = async (
    productId: string,
    values: ProductFormValues
  ) => {
    const res = await fetch(`/api/products/${productId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { product?: Product; error?: string };
    if (!res.ok || !data.product) {
      notify("error", data.error || "Failed to update product.");
      return;
    }
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? data.product! : p))
    );
    notify("success", `Updated "${data.product.name}".`);
  };

  const handleDeleteProduct = async (productId: string) => {
    const res = await fetch(`/api/products/${productId}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      notify("error", data.error || "Failed to delete product.");
      return;
    }
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    notify("success", "Product deleted.");
  };

  const handleToggleProductAvailability = async (productId: string) => {
    const target = products.find((p) => p.id === productId);
    if (!target) return;
    const res = await fetch(`/api/products/${productId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: !target.isAvailable }),
    });
    const data = (await res.json()) as { product?: Product; error?: string };
    if (!res.ok || !data.product) {
      notify("error", data.error || "Failed to update availability.");
      return;
    }
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? data.product! : p))
    );
  };

  // --- Categories API Handlers ---
  const handleAddCategory = async (values: CategoryFormValues) => {
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { category?: Category; error?: string };
    if (!res.ok || !data.category) {
      notify("error", data.error || "Failed to create category.");
      return;
    }
    setCategories((prev) => [...prev, data.category!]);
    notify("success", `Category "${data.category.name}" created.`);
  };

  const handleUpdateCategory = async (
    categoryId: string,
    values: CategoryFormValues
  ) => {
    const res = await fetch(`/api/categories/${categoryId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { category?: Category; error?: string };
    if (!res.ok || !data.category) {
      notify("error", data.error || "Failed to update category.");
      return;
    }
    setCategories((prev) =>
      prev.map((c) => (c.id === categoryId ? data.category! : c))
    );
    notify("success", `Category "${data.category.name}" updated.`);
  };

  const handleDeleteCategory = async (categoryId: string) => {
    const res = await fetch(`/api/categories/${categoryId}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      notify("error", data.error || "Failed to delete category.");
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== categoryId));
    notify("success", "Category deleted.");
  };

  const handleViewCategoryProducts = (categoryId: string) => {
    setProductCategoryFilter(categoryId);
    setActiveSection("products");
  };

  // --- Orders & Payments API Handlers ---
  const handleCreateOrder = async (values: CreateOrderValues) => {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { order?: Order; error?: string };
    if (!res.ok || !data.order) {
      throw new Error(data.error || "Failed to create order.");
    }
    await loadDashboardData();
    notify("success", `Order ${data.order.orderNumber} saved.`);
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    status: OrderStatus,
    notifyCustomer: boolean
  ) => {
    const res = await fetch(`/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, notifyCustomer }),
    });
    const data = (await res.json()) as {
      order?: Order;
      notification?: { attempted: boolean; sent: boolean; message?: string };
      error?: string;
    };
    if (!res.ok || !data.order) {
      notify("error", data.error || "Failed to update order status.");
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
    if (data.notification?.attempted) {
      notify(
        data.notification.sent ? "success" : "error",
        data.notification.message || "Status updated."
      );
    } else {
      notify("success", `Order ${data.order.orderNumber} updated.`);
    }
    if (status === "CONFIRMED" && activeShop?.autoPrintKitchenTicket) {
      void handlePrintOrderDocument(data.order, "KITCHEN_TICKET", `AUTO_KOT_ORD:${data.order.id}`);
    }
  };

  const handleUpdatePaymentStatus = async (
    orderId: string,
    paymentStatus: PaymentStatus
  ) => {
    const res = await fetch(`/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentStatus }),
    });
    const data = (await res.json()) as { order?: Order; error?: string };
    if (!res.ok || !data.order) {
      notify("error", data.error || "Failed to update payment status.");
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
    notify("success", `Payment status updated to ${paymentStatus}.`);
  };

  const handleStartStripeCheckout = async (orderId: string) => {
    const res = await fetch("/api/payments/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId }),
    });
    const data = (await res.json()) as {
      checkoutUrl?: string;
      error?: string;
    };
    if (!res.ok) {
      return { error: data.error || "Unable to create Stripe checkout." };
    }
    return { checkoutUrl: data.checkoutUrl };
  };

  // --- Custom Cake API Handlers ---
  const handleCreateCustomCake = async (values: CreateCustomCakeValues) => {
    const res = await fetch("/api/custom-cakes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as {
      customCake?: CustomCakeRequest;
      error?: string;
    };
    if (!res.ok || !data.customCake) {
      throw new Error(data.error || "Failed to submit custom cake request.");
    }
    await loadDashboardData();
    notify("success", `Custom cake ${data.customCake.requestNumber} saved.`);
  };

  const handleApproveQuotation = async (
    requestId: string,
    quotedPrice: number,
    depositRequired: number,
    ownerNotes: string,
    notifyCustomer: boolean
  ) => {
    const res = await fetch(`/api/custom-cakes/${requestId}/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quotedPrice,
        depositRequired,
        ownerNotes,
        notifyCustomer,
      }),
    });
    const data = (await res.json()) as {
      customCake?: CustomCakeRequest;
      notification?: { message?: string };
      error?: string;
    };
    if (!res.ok || !data.customCake) {
      throw new Error(data.error || "Failed to approve quotation.");
    }
    setCustomCakes((prev) =>
      prev.map((c) => (c.id === requestId ? data.customCake! : c))
    );
    notify("success", "Owner quotation approved and saved.");
    return { notificationMessage: data.notification?.message };
  };

  // --- Customer API Handlers ---
  const handleAddCustomer = async (values: CustomerFormValues) => {
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { customer?: Customer; error?: string };
    if (!res.ok || !data.customer) {
      notify("error", data.error || "Failed to add customer.");
      return;
    }
    setCustomers((prev) => [data.customer!, ...prev]);
    notify("success", `Customer "${data.customer.fullName}" saved.`);
    return data.customer;
  };

  const handleUpdateCustomerNotes = async (
    customerId: string,
    notes: string
  ) => {
    const res = await fetch(`/api/customers/${customerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
    const data = (await res.json()) as { customer?: Customer; error?: string };
    if (!res.ok || !data.customer) {
      notify("error", data.error || "Failed to save customer notes.");
      return;
    }
    setCustomers((prev) =>
      prev.map((c) => (c.id === customerId ? data.customer! : c))
    );
  };

  // --- WhatsApp Inbox & AI Assistant API Handlers ---
  const handleToggleAiPaused = async (conversationId: string) => {
    const target = conversations.find((c) => c.id === conversationId);
    if (!target) return;
    const res = await fetch(`/api/inbox/${conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aiPaused: !target.aiPaused }),
    });
    const data = (await res.json()) as {
      conversation?: WhatsAppConversation;
      error?: string;
    };
    if (!res.ok || !data.conversation) {
      notify("error", data.error || "Failed to update conversation.");
      return;
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? data.conversation! : c))
    );
  };

  const handleAssignWhatsAppConversation = async (
    conversationId: string,
    assignedUserId: string | null
  ) => {
    const res = await fetch(`/api/inbox/${conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedUserId }),
    });
    const data = (await res.json()) as {
      conversation?: WhatsAppConversation;
      error?: string;
    };
    if (!res.ok || !data.conversation) {
      notify("error", data.error || "Failed to assign conversation.");
      return;
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? data.conversation! : c))
    );
  };

  const handleSendWhatsAppMessage = async (
    conversationId: string,
    body: string,
    options?: { approveAiDraft?: boolean }
  ) => {
    const res = await fetch(`/api/inbox/${conversationId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body,
        approveAiDraft: Boolean(options?.approveAiDraft),
      }),
    });
    const data = (await res.json()) as {
      conversation?: WhatsAppConversation;
      error?: string;
    };
    if (!res.ok || !data.conversation) {
      return { ok: false, error: data.error || "Failed to send message." };
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? data.conversation! : c))
    );
    return { ok: true };
  };

  const handleGenerateWhatsAppAiDraft = async (conversationId: string) => {
    const res = await fetch(`/api/inbox/${conversationId}/ai-draft`, {
      method: "POST",
    });
    const data = (await res.json()) as {
      draft?: string;
      conversation?: WhatsAppConversation;
      error?: string;
    };
    if (data.conversation) {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? data.conversation! : c))
      );
    }
    if (!res.ok || !data.draft) {
      return { ok: false, error: data.error || "Failed to generate draft." };
    }
    return { ok: true, draft: data.draft };
  };

  const handleClearWhatsAppAiDraft = async (conversationId: string) => {
    const res = await fetch(`/api/inbox/${conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearDraft: true }),
    });
    const data = (await res.json()) as {
      conversation?: WhatsAppConversation;
    };
    if (res.ok && data.conversation) {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? data.conversation! : c))
      );
    }
  };

  const handleStartMembershipCheckout = async (payload: {
    planTier: "STARTER" | "PRO_SAAS" | "ENTERPRISE";
    mode: "STRIPE" | "TEST_ACTIVATION";
    testOutcome?: "PAID" | "FAILED";
  }) => {
    const res = await fetch("/api/membership/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      paid?: boolean;
      checkoutUrl?: string;
      shop?: Shop;
      entitlement?: MembershipEntitlementView;
      transactions?: MembershipTransactionView[];
      error?: string;
    };
    if (data.shop) {
      setActiveShop(data.shop);
      setShops((prev) =>
        prev.map((s) => (s.id === data.shop!.id ? data.shop! : s))
      );
    }
    if (data.entitlement) setMembershipEntitlement(data.entitlement);
    if (data.transactions) setMembershipTransactions(data.transactions);
    if (!res.ok) {
      return { ok: false, error: data.error || "Membership checkout failed." };
    }
    return { ok: true, checkoutUrl: data.checkoutUrl };
  };

  const handleManageMembership = async (
    action: "CANCEL" | "SIMULATE_EXPIRED" | "SIMULATE_GRACE"
  ) => {
    const res = await fetch("/api/membership/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await res.json()) as {
      shop?: Shop;
      entitlement?: MembershipEntitlementView;
      transactions?: MembershipTransactionView[];
      usage?: AiUsageSummaryView;
      error?: string;
    };
    if (!res.ok) {
      notify("error", data.error || "Membership update failed.");
      return;
    }
    if (data.shop) {
      setActiveShop(data.shop);
      setShops((prev) =>
        prev.map((s) => (s.id === data.shop!.id ? data.shop! : s))
      );
    }
    if (data.entitlement) setMembershipEntitlement(data.entitlement);
    if (data.transactions) setMembershipTransactions(data.transactions);
    if (data.usage) setAiUsageSummary(data.usage);
    notify("success", `Membership status updated (${action}).`);
  };

  const handleStartWhatsAppOnboarding = async (
    mode: WhatsAppOnboardingMode
  ) => {
    const res = await fetch("/api/whatsapp/embedded-signup/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    return (await res.json()) as {
      configured: boolean;
      appId?: string;
      configId?: string;
      graphVersion?: string;
      state?: string;
      featureType?: string;
      prerequisites?: string[];
      error?: string;
    };
  };

  const handleCompleteWhatsAppOnboarding = async (payload: {
    code: string;
    state?: string;
    wabaId?: string;
    phoneNumberId?: string;
    businessId?: string;
    mode: WhatsAppOnboardingMode;
  }) => {
    const res = await fetch("/api/whatsapp/embedded-signup/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      connection?: WhatsAppConnectionView | null;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || "WhatsApp onboarding failed." };
    }
    setWhatsappConnection(data.connection ?? null);
    await loadDashboardData();
    return { ok: true };
  };

  const handleDisconnectWhatsApp = async () => {
    const res = await fetch("/api/whatsapp", { method: "DELETE" });
    if (!res.ok) {
      notify("error", "Failed to disconnect WhatsApp.");
      return;
    }
    setWhatsappConnection(null);
    await loadDashboardData();
    notify("success", "WhatsApp connection disconnected.");
  };

  const handleTestAiAssistant = async (message: string) => {
    const res = await fetch("/api/ai/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    const data = (await res.json()) as {
      configured?: boolean;
      entitled?: boolean;
      reply?: string;
      customCakeIntentDetected?: boolean;
      humanHandoverRequested?: boolean;
      priceApprovalRequired?: boolean;
      providerUsed?: string;
      configMode?: string;
      modelUsed?: string;
      visionSupported?: boolean;
      toolCallingSupported?: boolean;
      usedFallback?: boolean;
      usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
      error?: string;
    };
    await loadDashboardData();
    return data;
  };

  const handleSaveAiProviderConfig = async (payload: {
    scope: "PLATFORM" | "TENANT";
    provider?: string;
    model?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    customEndpoint?: string;
    enabled?: boolean;
    aiConfigMode?: "PLATFORM_MANAGED" | "BYOK";
    allowFallback?: boolean;
    fallbackProvider?: string | null;
    fallbackModel?: string | null;
    aiMonthlyBudgetInr?: number;
    aiBudgetAlertPercent?: number;
    aiPauseOnBudgetLimit?: boolean;
  }) => {
    const res = await fetch("/api/ai/providers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      shop?: Shop;
      platformConfig?: PlatformAiConfigView;
      costBreakdown?: CostBreakdownView;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: data.error || "Failed to save AI provider settings." };
    }
    if (data.shop) {
      setActiveShop(data.shop);
      setShops((prev) => prev.map((s) => (s.id === data.shop!.id ? data.shop! : s)));
    }
    if (data.platformConfig) setPlatformAiConfig(data.platformConfig);
    if (data.costBreakdown) setCostBreakdown(data.costBreakdown);
    await loadDashboardData();
    return { ok: true };
  };

  const handleTestAiProviderConnection = async (payload: {
    scope: "PLATFORM" | "TENANT";
    provider?: string;
    model?: string;
    apiKey?: string;
    customEndpoint?: string;
  }) => {
    const res = await fetch("/api/ai/providers/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      ok: boolean;
      statusCategory?: string;
      latencyMs?: number;
      supportsTools?: boolean;
      supportsVision?: boolean;
      replyPreview?: string;
      platformConfig?: PlatformAiConfigView;
      shop?: Shop;
      error?: string;
    };
    if (data.platformConfig) setPlatformAiConfig(data.platformConfig);
    if (data.shop) setActiveShop(data.shop);
    return data;
  };

  // --- Shop Settings & Billing API Handlers ---
  const handleUpdateShop = async (_shopId: string, updates: Partial<Shop>) => {
    const res = await fetch("/api/shop", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    const data = (await res.json()) as { shop?: Shop; error?: string };
    if (!res.ok || !data.shop) {
      throw new Error(data.error || "Failed to update shop.");
    }
    setActiveShop(data.shop);
    setShops((prev) =>
      prev.map((s) => (s.id === data.shop!.id ? data.shop! : s))
    );
    notify("success", "Bakery settings saved.");
  };

  const handleCreateInvoice = async (payload: {
    orderId?: string;
    invoiceType?: "ORDER_INVOICE" | "SUBSCRIPTION_INVOICE";
    title?: string;
    subtotal?: number;
    taxAmount?: number;
    dueDate?: string;
  }) => {
    const res = await fetch("/api/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { invoice?: Invoice; error?: string };
    if (!res.ok || !data.invoice) {
      throw new Error(data.error || "Failed to create invoice.");
    }
    setInvoices((prev) => [data.invoice!, ...prev]);
    notify("success", `Invoice ${data.invoice.invoiceNumber} issued.`);
  };

  const handleUpdateInvoiceStatus = async (
    invoiceId: string,
    status: InvoiceStatus,
    extra?: { refundReason?: string; paymentMethod?: PosPaymentMethod }
  ) => {
    const res = await fetch(`/api/billing/${invoiceId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(extra?.refundReason ? { refundReason: extra.refundReason } : {}),
        ...(extra?.paymentMethod ? { paymentMethod: extra.paymentMethod } : {}),
      }),
    });
    const data = (await res.json()) as { invoice?: Invoice; error?: string };
    if (!res.ok || !data.invoice) {
      notify("error", data.error || "Failed to update invoice.");
      throw new Error(data.error || "Failed to update invoice.");
    }
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === invoiceId ? data.invoice! : inv))
    );
    notify("success", `Invoice ${data.invoice.invoiceNumber} marked ${status}.`);
  };

  const handleCreatePosBill = async (payload: PosBillSubmitPayload) => {
    const res = await fetch("/api/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { invoice?: Invoice; error?: string };
    if (!res.ok || !data.invoice) {
      throw new Error(data.error || "Failed to save POS bill.");
    }
    await loadDashboardData();
    notify(
      "success",
      payload.mode === "DRAFT"
        ? `Draft ${data.invoice.invoiceNumber} saved.`
        : `Bill ${data.invoice.invoiceNumber} recorded (${data.invoice.status}).`
    );
    return data.invoice;
  };

  const handleRecordInvoicePayment = async (
    invoiceId: string,
    payload: {
      paymentMethod: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "OTHER";
      paymentAmount: number;
      paymentReference?: string;
    }
  ) => {
    const res = await fetch(`/api/billing/${invoiceId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RECORD_PAYMENT",
        ...payload,
      }),
    });
    const data = (await res.json()) as { invoice?: Invoice; error?: string };
    if (!res.ok || !data.invoice) {
      throw new Error(data.error || "Failed to record payment.");
    }
    await loadDashboardData();
    notify(
      "success",
      `Payment recorded for ${data.invoice.invoiceNumber} (${data.invoice.status}).`
    );
  };

  const handleAdjustInventory = async (payload: {
    productId: string;
    variantId?: string;
    changeQty: number;
    setStockQty?: number;
    reason: "RESTOCK" | "MANUAL_ADJUST";
    note?: string;
    trackStock?: boolean;
    lowStockThreshold?: number;
    costPrice?: number | null;
    price?: number;
  }) => {
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Inventory update failed.");
    }
    await loadDashboardData();
    notify("success", "Inventory stock updated.");
  };

  const handleSaveCouponOffer = async (payload: {
    code: string;
    description?: string;
    discountType: "PERCENT" | "FIXED";
    discountValue: number;
    maxDiscountInr?: number;
    minOrderInr?: number;
  }) => {
    const res = await fetch("/api/billing/offers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Failed to save offer.");
    }
    await loadDashboardData();
    notify("success", `Offer code ${payload.code.toUpperCase()} saved.`);
  };

  const handleDeleteCouponOffer = async (id: string) => {
    const res = await fetch(`/api/billing/offers?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      notify("error", "Failed to delete offer.");
      return;
    }
    await loadDashboardData();
    notify("success", "Offer removed.");
  };

  // Phase 7: Universal Printer & Print Queue Handlers
  const hasOnlineBridge = printerBridges.some((b) => b.status === "ONLINE");

  const submitAndDispatchPrint = async (opts: {
    documentType: PrintDocumentType;
    printer: PrinterProfileView | null;
    paperSize: PrinterPaperSize;
    title: string;
    html: string;
    escPosBase64?: string;
    invoiceId?: string;
    orderId?: string;
    isReprint?: boolean;
    dedupeKey?: string;
    copies?: number;
  }) => {
    if (
      opts.dedupeKey &&
      !opts.isReprint &&
      printJobs.some((j) => j.dedupeKey === opts.dedupeKey)
    ) {
      notify("success", "Duplicate auto-print skipped (already printed once).");
      return;
    }

    const disp = await dispatchPrintToTarget({
      printer: opts.printer,
      paperSize: opts.paperSize,
      title: opts.title,
      html: opts.html,
      escPosBase64: opts.escPosBase64,
      copies: opts.copies ?? opts.printer?.copies ?? 1,
      hasOnlineBridge,
      usbHandle: opts.printer ? usbHandles[opts.printer.id] : undefined,
      bleHandle: opts.printer ? bleHandles[opts.printer.id] : undefined,
    });

    const res = await fetch("/api/print-jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        printerId: opts.printer?.id,
        printerName: opts.printer?.name || "Browser / OS Print",
        invoiceId: opts.invoiceId,
        orderId: opts.orderId,
        documentType: opts.documentType,
        paperSize: opts.paperSize,
        connectionType: opts.printer?.connectionType || "BROWSER",
        title: opts.title,
        status: disp.finalStatus,
        isReprint: Boolean(opts.isReprint),
        dedupeKey: opts.dedupeKey,
        errorMessage: disp.errorMessage,
        printableHtml: opts.html,
        escPosBase64: opts.escPosBase64,
      }),
    });
    const data = (await res.json()) as {
      job?: PrintJobView;
      deduplicated?: boolean;
      error?: string;
    };
    await loadDashboardData();
    if (!res.ok) {
      notify("error", data.error || "Failed to log print job.");
      return;
    }
    if (disp.finalStatus === "FAILED") {
      notify("error", disp.errorMessage || "Print failed (saved in Print Queue for retry).");
    } else if (disp.finalStatus === "QUEUED_FOR_BRIDGE") {
      notify("success", `Queued for Local Print Bridge (${opts.printer?.name}).`);
    } else {
      notify("success", `Printed: ${opts.title}`);
    }
  };

  const handleDispatchInvoicePrint = async (
    invoice: Invoice,
    opts?: {
      paperSize?: PrinterPaperSize;
      isReprint?: boolean;
      dedupeKey?: string;
    }
  ) => {
    if (!activeShop) return;
    const catIds = invoice.items
      .map((it) => products.find((p) => p.id === it.productId)?.categoryId)
      .filter((x): x is string => Boolean(x));
    const resolved = resolvePrinterForDocument({
      printers,
      routes: printerRoutes,
      documentType: "INVOICE_RECEIPT",
      orderSource: invoice.orderSource,
      categoryIds: catIds,
    });
    const paperSize = opts?.paperSize || resolved.printer?.paperSize || "80MM";
    const payload = buildReceiptPrintPayload({
      invoice,
      shop: activeShop,
      paperSize,
      isReprint: opts?.isReprint,
    });
    await submitAndDispatchPrint({
      documentType: "INVOICE_RECEIPT",
      printer: resolved.printer,
      paperSize,
      title: payload.title,
      html: payload.html,
      escPosBase64: payload.escPosBase64,
      invoiceId: invoice.id,
      orderId: invoice.orderId,
      isReprint: opts?.isReprint,
      dedupeKey: opts?.dedupeKey,
      copies: resolved.copies,
    });
  };

  const handlePrintKitchenForInvoice = async (invoice: Invoice) => {
    if (!activeShop) return;
    const catIds = invoice.items
      .map((it) => products.find((p) => p.id === it.productId)?.categoryId)
      .filter((x): x is string => Boolean(x));
    const resolved = resolvePrinterForDocument({
      printers,
      routes: printerRoutes,
      documentType: "KITCHEN_TICKET",
      orderSource: invoice.orderSource,
      categoryIds: catIds,
    });
    const paperSize = resolved.printer?.paperSize || "80MM";
    const linkedOrder = invoice.orderId
      ? orders.find((o) => o.id === invoice.orderId)
      : undefined;
    const payload = buildKitchenTicketPayload({
      shop: activeShop,
      orderNumber: linkedOrder?.orderNumber || invoice.invoiceNumber,
      customerName: invoice.customerName || "Walk-in Customer",
      fulfillmentType: linkedOrder?.fulfillmentType || "COUNTER",
      scheduledFor: linkedOrder?.scheduledFor,
      specialInstructions: linkedOrder?.customerNotes || invoice.notes,
      source: invoice.orderSource || "POS",
      items: invoice.items.map((it) => ({
        title: it.title,
        quantity: it.quantity,
        weight: it.weight,
        customNotes: it.notes,
        unitPrice: it.unitPrice,
      })),
      paperSize,
      printerName: resolved.printer?.name,
    });
    await submitAndDispatchPrint({
      documentType: "KITCHEN_TICKET",
      printer: resolved.printer,
      paperSize,
      title: payload.title,
      html: payload.html,
      escPosBase64: payload.escPosBase64,
      invoiceId: invoice.id,
      orderId: invoice.orderId,
      dedupeKey: `AUTO_KOT:${invoice.id}`,
      copies: resolved.copies,
    });
  };

  const handlePrintPackingForInvoice = async (invoice: Invoice) => {
    if (!activeShop) return;
    const catIds = invoice.items
      .map((it) => products.find((p) => p.id === it.productId)?.categoryId)
      .filter((x): x is string => Boolean(x));
    const resolved = resolvePrinterForDocument({
      printers,
      routes: printerRoutes,
      documentType: "PACKING_SLIP",
      orderSource: invoice.orderSource,
      categoryIds: catIds,
    });
    const paperSize = resolved.printer?.paperSize || "80MM";
    const linkedOrder = invoice.orderId
      ? orders.find((o) => o.id === invoice.orderId)
      : undefined;
    const payload = buildPackingSlipPayload({
      shop: activeShop,
      refNumber: invoice.invoiceNumber,
      customerName: invoice.customerName || "Walk-in Customer",
      customerPhone: invoice.customerPhone,
      fulfillmentType: linkedOrder?.fulfillmentType || "PICKUP",
      deliveryAddress: linkedOrder?.deliveryAddress,
      scheduledFor: linkedOrder?.scheduledFor,
      specialInstructions: linkedOrder?.customerNotes || invoice.notes,
      items: invoice.items.map((it) => ({
        title: it.title,
        quantity: it.quantity,
        weight: it.weight,
        customNotes: it.notes,
      })),
      paperSize,
    });
    await submitAndDispatchPrint({
      documentType: "PACKING_SLIP",
      printer: resolved.printer,
      paperSize,
      title: payload.title,
      html: payload.html,
      escPosBase64: payload.escPosBase64,
      invoiceId: invoice.id,
      orderId: invoice.orderId,
      dedupeKey: `AUTO_PACK:${invoice.id}`,
      copies: resolved.copies,
    });
  };

  const handlePrintOrderDocument = async (
    order: Order,
    documentType: "KITCHEN_TICKET" | "PACKING_SLIP",
    dedupeKey?: string
  ) => {
    if (!activeShop) return;
    const catIds = order.items
      .map((it) => products.find((p) => p.id === it.productId)?.categoryId)
      .filter((x): x is string => Boolean(x));
    const resolved = resolvePrinterForDocument({
      printers,
      routes: printerRoutes,
      documentType,
      orderSource: order.source,
      categoryIds: catIds,
    });
    const paperSize = resolved.printer?.paperSize || "80MM";
    const cust = customers.find((c) => c.id === order.customerId);
    const items = extractOrderItemsForTicket(order);

    const payload =
      documentType === "KITCHEN_TICKET"
        ? buildKitchenTicketPayload({
            shop: activeShop,
            orderNumber: order.orderNumber,
            customerName: order.customerName,
            fulfillmentType: order.fulfillmentType,
            scheduledFor: order.scheduledFor,
            specialInstructions: order.customerNotes,
            source: order.source,
            items,
            paperSize,
            printerName: resolved.printer?.name,
          })
        : buildPackingSlipPayload({
            shop: activeShop,
            refNumber: order.orderNumber,
            customerName: order.customerName,
            customerPhone: cust?.phone,
            fulfillmentType: order.fulfillmentType,
            deliveryAddress: order.deliveryAddress,
            scheduledFor: order.scheduledFor,
            specialInstructions: order.customerNotes,
            items,
            paperSize,
          });

    await submitAndDispatchPrint({
      documentType,
      printer: resolved.printer,
      paperSize,
      title: payload.title,
      html: payload.html,
      escPosBase64: payload.escPosBase64,
      orderId: order.id,
      dedupeKey,
      copies: resolved.copies,
    });
  };

  const handlePairWebUsb = async (printerId: string) => {
    try {
      const handle = await pairWebUsbThermalPrinter();
      setUsbHandles((prev) => ({ ...prev, [printerId]: handle }));
      notify(
        "success",
        `WebUSB paired: ${handle.productName || "Thermal Printer"}`
      );
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to pair WebUSB printer."
      );
    }
  };

  const handlePairBle = async (printerId: string) => {
    try {
      const handle = await pairBleThermalPrinter();
      setBleHandles((prev) => ({ ...prev, [printerId]: handle }));
      notify("success", `BLE paired: ${handle.name || "Thermal Printer"}`);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to pair BLE printer."
      );
    }
  };

  const handleAddPrinter = async (values: {
    name: string;
    printerRole: PrinterRoleType;
    connectionType: PrinterConnectionType;
    paperSize: PrinterPaperSize;
    ipAddress?: string;
    port?: number;
    driverOrAppNote?: string;
    isDefault?: boolean;
    copies?: number;
  }) => {
    const res = await fetch("/api/printers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      notify("error", data.error || "Failed to add printer.");
      return;
    }
    await loadDashboardData();
    notify("success", `Added printer: ${values.name}`);
  };

  const handleUpdatePrinter = async (
    id: string,
    updates: Partial<{
      name: string;
      printerRole: PrinterRoleType;
      connectionType: PrinterConnectionType;
      paperSize: PrinterPaperSize;
      ipAddress: string;
      port: number;
      driverOrAppNote: string;
      isDefault: boolean;
      isActive: boolean;
      copies: number;
    }>
  ) => {
    const res = await fetch(`/api/printers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      notify("error", data.error || "Failed to update printer.");
      return;
    }
    await loadDashboardData();
    notify("success", "Printer profile updated.");
  };

  const handleDeletePrinter = async (id: string) => {
    const res = await fetch(`/api/printers/${id}`, { method: "DELETE" });
    if (!res.ok) {
      notify("error", "Failed to remove printer.");
      return;
    }
    await loadDashboardData();
    notify("success", "Printer profile removed.");
  };

  const handleTestPrint = async (printer: PrinterProfileView) => {
    if (!activeShop) return;
    const payload = buildTestPagePayload({ shop: activeShop, printer });
    await submitAndDispatchPrint({
      documentType: "TEST_PAGE",
      printer,
      paperSize: printer.paperSize,
      title: payload.title,
      html: payload.html,
      escPosBase64: payload.escPosBase64,
      copies: 1,
    });
  };

  const handleAddPrinterRoute = async (values: {
    printerId: string;
    documentType: Exclude<PrintDocumentType, "TEST_PAGE">;
    orderSource: "ALL" | "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM";
    categoryId?: string;
    priority: number;
    copies: number;
  }) => {
    const res = await fetch("/api/printers/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      notify("error", data.error || "Failed to save routing rule.");
      return;
    }
    await loadDashboardData();
    notify("success", "Printer routing rule saved.");
  };

  const handleDeletePrinterRoute = async (id: string) => {
    const res = await fetch(`/api/printers/routes?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      notify("error", "Failed to remove routing rule.");
      return;
    }
    await loadDashboardData();
    notify("success", "Routing rule removed.");
  };

  const handleSavePrintPrefs = async (updates: {
    posPrintMode: PosPrintMode;
    autoPrintKitchenTicket: boolean;
    autoPrintPackingSlip: boolean;
    printTemplates: PrintTemplatesSettings;
  }) => {
    if (!activeShop) return;
    await handleUpdateShop(activeShop.id, updates);
  };

  const handlePairBridge = async (name: string) => {
    const res = await fetch("/api/printers/bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = (await res.json()) as {
      pairingSecret?: string;
      error?: string;
    };
    if (!res.ok) {
      notify("error", data.error || "Failed to create bridge token.");
      return {};
    }
    await loadDashboardData();
    notify("success", `Paired bridge token created for ${name}.`);
    return { pairingSecret: data.pairingSecret };
  };

  const handleDeleteBridge = async (id: string) => {
    const res = await fetch(`/api/printers/bridge?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      notify("error", "Failed to revoke bridge device.");
      return;
    }
    await loadDashboardData();
    notify("success", "Bridge device revoked.");
  };

  const handleRetryPrintJob = async (job: PrintJobView) => {
    const targetPrinter =
      printers.find((p) => p.id === job.printerId) || null;
    const disp = await dispatchPrintToTarget({
      printer: targetPrinter,
      paperSize: job.paperSize,
      title: job.title,
      html: job.printableHtml || `<div>${job.title}</div>`,
      escPosBase64: job.escPosBase64,
      copies: targetPrinter?.copies || 1,
      hasOnlineBridge,
      usbHandle: targetPrinter ? usbHandles[targetPrinter.id] : undefined,
      bleHandle: targetPrinter ? bleHandles[targetPrinter.id] : undefined,
    });
    const res = await fetch(`/api/print-jobs/${job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RETRY",
        nextStatus: disp.finalStatus,
        errorMessage: disp.errorMessage,
      }),
    });
    await loadDashboardData();
    if (!res.ok || disp.finalStatus === "FAILED") {
      notify("error", disp.errorMessage || "Retry failed.");
      return;
    }
    notify("success", `Retried print job: ${job.title}`);
  };

  const handleCancelPrintJob = async (jobId: string) => {
    const res = await fetch(`/api/print-jobs/${jobId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CANCEL" }),
    });
    if (!res.ok) {
      notify("error", "Failed to cancel print job.");
      return;
    }
    await loadDashboardData();
    notify("success", "Print job cancelled.");
  };

  const handleDeleteDraftInvoice = async (invoiceId: string) => {
    const res = await fetch(`/api/billing/${invoiceId}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      notify("error", data.error || "Failed to delete draft invoice.");
      throw new Error(data.error || "Failed to delete draft invoice.");
    }
    setInvoices((prev) => prev.filter((inv) => inv.id !== invoiceId));
    notify("success", "Draft invoice deleted.");
  };

  const handleShareInvoiceWhatsApp = async (
    invoiceId: string,
    phone?: string
  ) => {
    const res = await fetch(`/api/billing/${invoiceId}/share-whatsapp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    const data = (await res.json()) as {
      sent?: boolean;
      error?: string;
      waMeUrl?: string;
    };
    if (res.ok && data.sent) {
      notify("success", "Invoice sent via WhatsApp Business API.");
      return { sent: true, waMeUrl: data.waMeUrl };
    }
    return {
      sent: false,
      error: data.error || "WhatsApp API send failed.",
      waMeUrl: data.waMeUrl,
    };
  };

  const handleAddCounter = async (values: {
    name: string;
    registerCode: string;
    printerName: string;
    paperWidthMm: number;
    autoPrintReceipt: boolean;
  }) => {
    const res = await fetch("/api/billing/counters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = (await res.json()) as {
      counter?: BillingCounter;
      error?: string;
    };
    if (!res.ok || !data.counter) {
      throw new Error(data.error || "Failed to create billing counter.");
    }
    setCounters((prev) => [...prev, data.counter!]);
    notify("success", `Counter "${data.counter.name}" added.`);
  };

  const handleToggleCounterActive = async (
    counterId: string,
    isActive: boolean
  ) => {
    const res = await fetch(`/api/billing/counters/${counterId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive }),
    });
    const data = (await res.json()) as {
      counter?: BillingCounter;
      error?: string;
    };
    if (!res.ok || !data.counter) {
      notify("error", data.error || "Failed to update counter.");
      return;
    }
    setCounters((prev) =>
      prev.map((c) => (c.id === counterId ? data.counter! : c))
    );
    notify("success", `Counter "${data.counter.name}" updated.`);
  };

  const handleDeleteCounter = async (counterId: string) => {
    const res = await fetch(`/api/billing/counters/${counterId}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      notify("error", data.error || "Failed to delete counter.");
      return;
    }
    setCounters((prev) => prev.filter((c) => c.id !== counterId));
    notify("success", "Billing counter removed.");
  };

  // --- Website Integration & Mini Website Builder Handlers ---
  const handleSaveWebsiteConfig = async (payload: {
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
  }) => {
    const res = await fetch("/api/website", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      integration?: WebsiteIntegrationData;
      error?: string;
    };
    if (!res.ok || !data.integration) {
      throw new Error(data.error || "Failed to save website settings.");
    }
    setWebsiteIntegration(data.integration);
    return data.integration;
  };

  const handleTestAndSyncWebsite = async () => {
    const res = await fetch("/api/website/sync", { method: "POST" });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      productsSynced?: number;
      ordersSynced?: number;
      integration?: WebsiteIntegrationData | null;
    };
    if (data.integration !== undefined) {
      setWebsiteIntegration(data.integration);
    }
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || "Website connection test failed.",
      };
    }
    await loadDashboardData();
    notify(
      "success",
      `Website verified & synced (${data.productsSynced ?? 0} products, ${data.ordersSynced ?? 0} orders).`
    );
    return {
      ok: true,
      productsSynced: data.productsSynced,
      ordersSynced: data.ordersSynced,
    };
  };

  const handleStartShopifyOAuth = async (siteUrl: string) => {
    const res = await fetch("/api/website/shopify/oauth/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteUrl }),
    });
    const data = (await res.json()) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      return { error: data.error || "Shopify OAuth unavailable." };
    }
    return { url: data.url };
  };

  const handleDisconnectWebsite = async () => {
    const res = await fetch("/api/website", { method: "DELETE" });
    if (!res.ok) {
      notify("error", "Failed to disconnect website.");
      return;
    }
    setWebsiteIntegration(null);
    notify("success", "Website connection removed.");
  };

  const handleSaveMiniSite = async (updates: {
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
  }) => {
    const res = await fetch("/api/website/mini-site", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    const data = (await res.json()) as { shop?: Shop; error?: string };
    if (!res.ok || !data.shop) {
      throw new Error(data.error || "Failed to save mini website.");
    }
    setActiveShop(data.shop);
    setShops((prev) =>
      prev.map((s) => (s.id === data.shop!.id ? data.shop! : s))
    );
    notify("success", "Mini Website storefront settings saved.");
  };

  // --- Instagram Official Meta OAuth & Inbox Handlers ---
  const handleStartInstagramOAuth = async (provider: InstagramOAuthProvider) => {
    const res = await fetch("/api/instagram/oauth/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider }),
    });
    const data = (await res.json()) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      return { error: data.error || "Unable to initiate Meta OAuth." };
    }
    return { url: data.url };
  };

  const handleSyncInstagram = async () => {
    const res = await fetch("/api/instagram/sync", { method: "POST" });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      conversationsSynced?: number;
      connection?: InstagramConnectionView | null;
      conversations?: InstagramConversation[];
    };
    if (data.connection !== undefined) {
      setInstagramConnection(data.connection);
    }
    if (data.conversations) {
      setInstagramConversations(data.conversations);
    }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || "Instagram sync failed." };
    }
    return { ok: true, conversationsSynced: data.conversationsSynced };
  };

  const handleDisconnectInstagram = async () => {
    const res = await fetch("/api/instagram", { method: "DELETE" });
    if (!res.ok) {
      notify("error", "Failed to disconnect Instagram.");
      return;
    }
    setInstagramConnection(null);
    await loadDashboardData();
    notify("success", "Instagram Professional account disconnected.");
  };

  const handleUpdateInstagramConversation = async (
    conversationId: string,
    updates: {
      status?: InstagramConversationStatus;
      categoryTag?: InstagramCategoryTag;
      internalNotes?: string;
      markRead?: boolean;
      aiPaused?: boolean;
      assignedUserId?: string | null;
      clearDraft?: boolean;
      pendingAiDraft?: string;
    }
  ) => {
    const res = await fetch(`/api/instagram/conversations/${conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    const data = (await res.json()) as {
      conversation?: InstagramConversation;
      error?: string;
    };
    if (!res.ok || !data.conversation) {
      notify("error", data.error || "Failed to update conversation.");
      return;
    }
    setInstagramConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? data.conversation! : c))
    );
  };

  const handleSendInstagramReply = async (
    conversationId: string,
    body: string,
    options?: { useHumanAgentTag?: boolean; approveAiDraft?: boolean }
  ) => {
    const res = await fetch(
      `/api/instagram/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body,
          useHumanAgentTag: Boolean(options?.useHumanAgentTag),
          approveAiDraft: Boolean(options?.approveAiDraft),
        }),
      }
    );
    const data = (await res.json()) as {
      sent?: boolean;
      conversation?: InstagramConversation;
      error?: string;
    };
    if (!res.ok || !data.sent || !data.conversation) {
      return { ok: false, error: data.error || "Failed to send Instagram DM." };
    }
    setInstagramConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? data.conversation! : c))
    );
    return { ok: true };
  };

  const handleRefreshInstagramToken = async () => {
    const res = await fetch("/api/instagram/refresh", { method: "POST" });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      connection?: InstagramConnectionView | null;
    };
    if (data.connection !== undefined) {
      setInstagramConnection(data.connection);
    }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || "Token refresh failed." };
    }
    notify("success", "Instagram 60-day OAuth token refreshed.");
    return { ok: true };
  };

  const handleGenerateInstagramAiDraft = async (conversationId: string) => {
    const res = await fetch(
      `/api/instagram/conversations/${conversationId}/ai-draft`,
      { method: "POST" }
    );
    const data = (await res.json()) as {
      configured?: boolean;
      draft?: string;
      conversation?: InstagramConversation;
      error?: string;
    };
    if (data.conversation) {
      setInstagramConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? data.conversation! : c))
      );
    }
    if (!res.ok || !data.draft) {
      return { ok: false, error: data.error || "AI draft generation failed." };
    }
    return { ok: true, draft: data.draft };
  };

  const handleSyncInstagramComments = async () => {
    const res = await fetch("/api/instagram/comments/sync", { method: "POST" });
    const data = (await res.json()) as {
      ok?: boolean;
      commentsSynced?: number;
      comments?: InstagramComment[];
      error?: string;
    };
    if (data.comments) {
      setInstagramComments(data.comments);
    }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || "Failed to sync comments." };
    }
    return { ok: true, commentsSynced: data.commentsSynced };
  };

  const handleReplyInstagramComment = async (
    commentId: string,
    mode: "PUBLIC" | "PRIVATE",
    text: string
  ) => {
    const res = await fetch(`/api/instagram/comments/${commentId}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, text }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      comment?: InstagramComment;
      error?: string;
    };
    if (data.comment) {
      setInstagramComments((prev) =>
        prev.map((c) => (c.id === commentId ? data.comment! : c))
      );
    }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || "Failed to send comment reply." };
    }
    notify(
      "success",
      mode === "PRIVATE"
        ? "One-time Private Reply DM sent to commenter."
        : "Public Instagram comment reply posted."
    );
    return { ok: true };
  };

  const handleConvertInstagramInquiryToOrder = async (
    conversationId: string,
    payload: {
      customerName: string;
      customerPhone: string;
      fulfillmentType: "PICKUP" | "DELIVERY";
      scheduledFor: string;
      customerNotes: string;
      items: { productId: string; quantity: number }[];
    }
  ) => {
    const res = await fetch(
      `/api/instagram/conversations/${conversationId}/create-order`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const data = (await res.json()) as {
      order?: Order;
      conversation?: InstagramConversation;
      error?: string;
    };
    if (!res.ok || !data.order) {
      return { error: data.error || "Failed to convert inquiry to order." };
    }
    await loadDashboardData();
    notify("success", `Order ${data.order.orderNumber} created from Instagram DM.`);
    return { orderId: data.order.id };
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-ink">
        <p className="font-serif text-lg">Loading AI Bakery Assistant Pro...</p>
      </div>
    );
  }

  if (!currentUser || !activeShop) {
    return (
      <AuthScreen onAuthenticated={() => void refreshDashboardFromAuth()} />
    );
  }

  const pendingQuotesCount = customCakes.filter(
    (c) => c.status === "NEEDS_OWNER_REVIEW" || c.status === "NEW"
  ).length;
  const unreadInboxCount = conversations.reduce(
    (sum, c) => sum + c.unreadCount,
    0
  );
  const unreadInstagramCount = instagramConversations.reduce(
    (sum, c) => sum + c.unreadCount,
    0
  );

  return (
    <DashboardShell
      activeSection={activeSection}
      onSelectSection={handleSelectSection}
      shops={shops.length > 0 ? shops : [activeShop]}
      activeShop={activeShop}
      onSelectShop={(id) => void handleSelectShop(id)}
      currentUser={currentUser}
      onSignOut={() => void handleSignOut()}
      pendingQuotesCount={pendingQuotesCount}
      unreadInboxCount={unreadInboxCount}
      unreadInstagramCount={unreadInstagramCount}
      membershipEntitlement={membershipEntitlement}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
    >
      {toast && (
        <div
          className={`mb-4 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loadingData && (
        <div className="mb-4 text-xs text-ink-muted">
          Syncing live bakery data...
        </div>
      )}

      {activeSection === "overview" && (
        <OverviewView
          shopName={activeShop.name}
          currency={activeShop.currency}
          orders={orders}
          products={products}
          categories={categories}
          customers={customers}
          customCakes={customCakes}
          conversations={conversations}
          instagramConversations={instagramConversations}
          onNavigate={handleSelectSection}
          onInspectOrder={handleInspectOrder}
          onInspectCustomCake={handleInspectCustomCake}
          todayIso={todayIso}
        />
      )}
      {activeSection === "assistant" && (
        <ManageAssistantView
          key={`${activeShop.id}:${assistantInitialTab}`}
          shop={activeShop}
          userRole={currentUser.role}
          integrations={integrations}
          entitlement={membershipEntitlement}
          transactions={membershipTransactions}
          usageSummary={aiUsageSummary}
          aiProviderCatalog={aiProviderCatalog}
          canManagePlatform={canManagePlatform}
          platformAiConfig={platformAiConfig}
          costBreakdown={costBreakdown}
          securityAuditLogs={securityAuditLogs}
          whatsappConnection={whatsappConnection}
          instagramConnection={instagramConnection}
          whatsappConversations={conversations}
          instagramConversations={instagramConversations}
          products={products}
          initialTab={assistantInitialTab}
          onStartMembershipCheckout={handleStartMembershipCheckout}
          onManageMembership={handleManageMembership}
          onUpdateShopSettings={(updates) =>
            handleUpdateShop(activeShop.id, updates)
          }
          onSaveAiProviderConfig={handleSaveAiProviderConfig}
          onTestAiProviderConnection={handleTestAiProviderConnection}
          onStartWhatsAppOnboarding={handleStartWhatsAppOnboarding}
          onCompleteWhatsAppOnboarding={handleCompleteWhatsAppOnboarding}
          onDisconnectWhatsApp={handleDisconnectWhatsApp}
          onStartInstagramOAuth={handleStartInstagramOAuth}
          onDisconnectInstagram={handleDisconnectInstagram}
          onTestAiAssistant={handleTestAiAssistant}
          onToggleWaAiPaused={handleToggleAiPaused}
          onToggleIgAiPaused={(id, aiPaused) =>
            handleUpdateInstagramConversation(id, { aiPaused })
          }
          onNavigate={handleSelectSection}
        />
      )}
      {activeSection === "unified-inbox" && (
        <UnifiedInboxView
          currency={activeShop.currency}
          waConversations={conversations}
          igConversations={instagramConversations}
          orders={orders}
          customCakes={customCakes}
          teamMembers={teamMembers}
          onToggleWaAiPaused={handleToggleAiPaused}
          onAssignWaConversation={handleAssignWhatsAppConversation}
          onSendWaMessage={handleSendWhatsAppMessage}
          onGenerateWaDraft={handleGenerateWhatsAppAiDraft}
          onUpdateIgConversation={(id, updates) =>
            handleUpdateInstagramConversation(id, {
              aiPaused: updates.aiPaused,
              assignedUserId: updates.assignedUserId,
              status: updates.status as InstagramConversationStatus | undefined,
            })
          }
          onSendIgReply={handleSendInstagramReply}
          onGenerateIgDraft={handleGenerateInstagramAiDraft}
          onNavigate={handleSelectSection}
        />
      )}
      {activeSection === "products" && (
        <ProductsView
          products={products}
          categories={categories}
          currency={activeShop.currency}
          searchQuery={searchQuery}
          selectedCategoryFilter={productCategoryFilter}
          onChangeCategoryFilter={setProductCategoryFilter}
          onAddProduct={(v) => void handleAddProduct(v)}
          onUpdateProduct={(id, v) => void handleUpdateProduct(id, v)}
          onDeleteProduct={(id) => void handleDeleteProduct(id)}
          onToggleAvailability={(id) =>
            void handleToggleProductAvailability(id)
          }
          onRefreshCatalog={loadDashboardData}
        />
      )}
      {activeSection === "categories" && (
        <CategoriesView
          categories={categories}
          products={products}
          currency={activeShop.currency}
          searchQuery={searchQuery}
          onAddCategory={(v) => void handleAddCategory(v)}
          onUpdateCategory={(id, v) => void handleUpdateCategory(id, v)}
          onDeleteCategory={(id) => void handleDeleteCategory(id)}
          onViewCategoryProducts={handleViewCategoryProducts}
          onOpenProductInCatalog={handleViewCategoryProducts}
        />
      )}
      {activeSection === "custom-cakes" && (
        <CustomCakesView
          key={focusedCakeId ?? "custom-cakes-list"}
          requests={customCakes}
          shopSlug={activeShop.slug}
          currency={activeShop.currency}
          userRole={currentUser.role}
          onCreateRequest={handleCreateCustomCake}
          onApproveQuotation={handleApproveQuotation}
          searchQuery={searchQuery}
          initialEditingRequestId={focusedCakeId}
        />
      )}
      {activeSection === "orders" && (
        <OrdersView
          orders={orders}
          customers={customers}
          products={products}
          currency={activeShop.currency}
          searchQuery={searchQuery}
          selectedOrderId={selectedOrderId}
          onSelectOrderId={setSelectedOrderId}
          onCreateOrder={handleCreateOrder}
          onUpdateOrderStatus={handleUpdateOrderStatus}
          onUpdatePaymentStatus={handleUpdatePaymentStatus}
          onStartStripeCheckout={handleStartStripeCheckout}
          onPrintOrderDocument={(ord, docType) =>
            handlePrintOrderDocument(ord, docType)
          }
        />
      )}
      {activeSection === "billing" && (
        <PosBillingView
          shop={activeShop}
          userRole={currentUser.role}
          products={products}
          categories={categories}
          customers={customers}
          orders={orders}
          invoices={invoices}
          counters={counters}
          couponOffers={couponOffers}
          stockMovements={stockMovements}
          posAuditLogs={posAuditLogs}
          todayIso={todayIso}
          onCreatePosBill={handleCreatePosBill}
          onRecordInvoicePayment={handleRecordInvoicePayment}
          onUpdateInvoiceStatus={handleUpdateInvoiceStatus}
          onDeleteDraftInvoice={handleDeleteDraftInvoice}
          onShareInvoiceWhatsApp={handleShareInvoiceWhatsApp}
          onStartStripeCheckout={handleStartStripeCheckout}
          onAddCounter={handleAddCounter}
          onToggleCounterActive={handleToggleCounterActive}
          onDeleteCounter={handleDeleteCounter}
          onAdjustInventory={handleAdjustInventory}
          onSaveCouponOffer={handleSaveCouponOffer}
          onDeleteCouponOffer={handleDeleteCouponOffer}
          onAddCustomer={handleAddCustomer}
          printers={printers}
          onNavigatePrinters={() => handleSelectSection("printers")}
          onDispatchInvoicePrint={handleDispatchInvoicePrint}
          onPrintKitchenForInvoice={handlePrintKitchenForInvoice}
          onPrintPackingForInvoice={handlePrintPackingForInvoice}
          onRefreshCatalog={loadDashboardData}
          onQuickCreateProduct={handleAddProduct}
        />
      )}
      {activeSection === "printers" && (
        <PrintersView
          shop={activeShop}
          userRole={currentUser.role}
          categories={categories}
          printers={printers}
          routes={printerRoutes}
          bridges={printerBridges}
          printJobs={printJobs}
          usbHandles={usbHandles}
          bleHandles={bleHandles}
          onPairWebUsb={handlePairWebUsb}
          onPairBle={handlePairBle}
          onAddPrinter={handleAddPrinter}
          onUpdatePrinter={handleUpdatePrinter}
          onDeletePrinter={handleDeletePrinter}
          onTestPrint={handleTestPrint}
          onAddRoute={handleAddPrinterRoute}
          onDeleteRoute={handleDeletePrinterRoute}
          onSavePrintPrefs={handleSavePrintPrefs}
          onPairBridge={handlePairBridge}
          onDeleteBridge={handleDeleteBridge}
          onRetryJob={handleRetryPrintJob}
          onCancelJob={handleCancelPrintJob}
        />
      )}
      {activeSection === "customers" && (
        <CustomersView
          customers={customers}
          orders={orders}
          customCakes={customCakes}
          currency={activeShop.currency}
          searchQuery={searchQuery}
          onAddCustomer={(v) => void handleAddCustomer(v)}
          onUpdateCustomerNotes={(id, notes) =>
            void handleUpdateCustomerNotes(id, notes)
          }
        />
      )}
      {activeSection === "whatsapp-inbox" && (
        <WhatsAppInboxView
          conversations={conversations}
          integrations={integrations}
          onToggleAiPaused={handleToggleAiPaused}
          onSendMessage={handleSendWhatsAppMessage}
          onGenerateAiDraft={handleGenerateWhatsAppAiDraft}
          onClearAiDraft={handleClearWhatsAppAiDraft}
          onTestAiAssistant={handleTestAiAssistant}
          onNavigate={handleSelectSection}
        />
      )}
      {activeSection === "website" && (
        <WebsiteIntegrationView
          key={activeShop.id}
          shop={activeShop}
          userRole={currentUser.role}
          integration={websiteIntegration}
          integrations={integrations}
          products={products}
          orders={orders}
          onSaveWebsiteConfig={handleSaveWebsiteConfig}
          onTestAndSyncWebsite={handleTestAndSyncWebsite}
          onStartShopifyOAuth={handleStartShopifyOAuth}
          onDisconnectWebsite={handleDisconnectWebsite}
          onSaveMiniSite={handleSaveMiniSite}
          onUpdateOrderStatus={handleUpdateOrderStatus}
          onToggleProductAvailability={(id) =>
            void handleToggleProductAvailability(id)
          }
          onNavigate={handleSelectSection}
          onInspectOrder={handleInspectOrder}
        />
      )}
      {activeSection === "instagram" && (
        <InstagramIntegrationView
          key={activeShop.id}
          shop={activeShop}
          userRole={currentUser.role}
          connection={instagramConnection}
          conversations={instagramConversations}
          comments={instagramComments}
          teamMembers={teamMembers}
          products={products}
          integrations={integrations}
          nowMs={nowMs}
          onStartOAuth={handleStartInstagramOAuth}
          onRefreshToken={handleRefreshInstagramToken}
          onSyncInstagram={handleSyncInstagram}
          onDisconnectInstagram={handleDisconnectInstagram}
          onUpdateConversation={handleUpdateInstagramConversation}
          onSendReply={handleSendInstagramReply}
          onGenerateAiDraft={handleGenerateInstagramAiDraft}
          onSyncComments={handleSyncInstagramComments}
          onReplyComment={handleReplyInstagramComment}
          onConvertInquiryToOrder={handleConvertInstagramInquiryToOrder}
          onUpdateShopSettings={(updates) =>
            handleUpdateShop(activeShop.id, updates)
          }
          onInspectOrder={handleInspectOrder}
          onNavigate={handleSelectSection}
        />
      )}
      {activeSection === "subscription" && (
        <SubscriptionView
          key={activeShop.id}
          shop={activeShop}
          userRole={currentUser.role}
          canManagePlatform={canManagePlatform}
          entitlement={membershipEntitlement}
          transactions={membershipTransactions}
          saasPlans={saasPlans}
          saasPolicy={saasPolicy}
          saasNotifications={saasNotifications}
          gatewayStatus={saasGatewayStatus}
          onRefreshDashboard={loadDashboardData}
        />
      )}
      {activeSection === "integrations" && (
        <IntegrationsView
          key={`${activeShop.id}:${integrationsInitialTab}`}
          shop={activeShop}
          userRole={currentUser.role}
          integrations={integrations}
          whatsappConnection={whatsappConnection}
          instagramConnection={instagramConnection}
          instagramConversations={instagramConversations}
          instagramComments={instagramComments}
          teamMembers={teamMembers}
          products={products}
          orders={orders}
          websiteIntegration={websiteIntegration}
          platformAiConfig={platformAiConfig}
          aiProviderCatalog={aiProviderCatalog}
          canManagePlatform={canManagePlatform}
          nowMs={nowMs}
          initialTab={integrationsInitialTab}
          onStartWhatsAppOnboarding={handleStartWhatsAppOnboarding}
          onCompleteWhatsAppOnboarding={handleCompleteWhatsAppOnboarding}
          onDisconnectWhatsApp={handleDisconnectWhatsApp}
          onStartInstagramOAuth={handleStartInstagramOAuth}
          onRefreshInstagramToken={handleRefreshInstagramToken}
          onSyncInstagram={handleSyncInstagram}
          onDisconnectInstagram={handleDisconnectInstagram}
          onUpdateInstagramConversation={handleUpdateInstagramConversation}
          onSendInstagramReply={handleSendInstagramReply}
          onGenerateInstagramAiDraft={handleGenerateInstagramAiDraft}
          onSyncInstagramComments={handleSyncInstagramComments}
          onReplyInstagramComment={handleReplyInstagramComment}
          onConvertInstagramInquiryToOrder={handleConvertInstagramInquiryToOrder}
          onSaveWebsiteConfig={handleSaveWebsiteConfig}
          onTestAndSyncWebsite={handleTestAndSyncWebsite}
          onStartShopifyOAuth={handleStartShopifyOAuth}
          onDisconnectWebsite={handleDisconnectWebsite}
          onSaveMiniSite={handleSaveMiniSite}
          onUpdateOrderStatus={handleUpdateOrderStatus}
          onToggleProductAvailability={(id) =>
            void handleToggleProductAvailability(id)
          }
          onUpdateShopSettings={(updates) =>
            handleUpdateShop(activeShop.id, updates)
          }
          onInspectOrder={handleInspectOrder}
          onOpenAiProviderConfig={() => {
            setAssistantInitialTab("providers");
            setActiveSection("assistant");
          }}
          onNavigate={handleSelectSection}
        />
      )}
      {activeSection === "support" && (
        <HelpSupportView
          shopName={activeShop.name}
          onNavigate={handleSelectSection}
        />
      )}
      {activeSection === "settings" && (
        <SettingsView
          key={activeShop.id}
          shop={activeShop}
          userRole={currentUser.role}
          integrations={integrations}
          invoices={invoices}
          orders={orders}
          onUpdateShop={handleUpdateShop}
          onCreateInvoice={handleCreateInvoice}
          onUpdateInvoiceStatus={handleUpdateInvoiceStatus}
        />
      )}
    </DashboardShell>
  );
}
