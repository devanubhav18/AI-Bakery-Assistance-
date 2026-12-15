"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  CakeSlice,
  ChefHat,
  DollarSign,
  Flame,
  FolderTree,
  IndianRupee,
  Inbox,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
} from "lucide-react";
import {
  OverviewCharts,
  type AnalyticsRange,
} from "@/components/dashboard/overview/OverviewCharts";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import type {
  Category,
  CustomCakeRequest,
  Customer,
  InstagramConversation,
  Order,
  Product,
  WhatsAppConversation,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface OverviewViewProps {
  shopName: string;
  currency?: string;
  orders: Order[];
  products: Product[];
  categories: Category[];
  customers: Customer[];
  customCakes: CustomCakeRequest[];
  conversations: WhatsAppConversation[];
  instagramConversations?: InstagramConversation[];
  onNavigate: (section: DashboardSectionId) => void;
  onInspectOrder: (orderId: string) => void;
  onInspectCustomCake: (requestId: string) => void;
  todayIso?: string;
}

function getOrderStatusStyle(status: Order["status"]): string {
  switch (status) {
    case "COMPLETED":
      return "border-sky-border bg-sky-soft text-sky-text";
    case "IN_BAKING":
      return "border-gold/40 bg-gold-soft text-[#96553E] dark:text-gold";
    case "READY_FOR_PICKUP":
    case "OUT_FOR_DELIVERY":
      return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
    case "CANCELLED":
      return "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300";
    default:
      return "border-border-subtle bg-surface-muted text-ink";
  }
}

export function OverviewView({
  shopName,
  currency = DEFAULT_CURRENCY,
  orders,
  products,
  categories,
  customers,
  customCakes,
  conversations,
  instagramConversations = [],
  onNavigate,
  onInspectOrder,
  onInspectCustomCake,
  todayIso,
}: OverviewViewProps) {
  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsRange>("WEEK");

  const todayDate = todayIso || new Date().toISOString().slice(0, 10);

  const todaysOrders = useMemo(
    () => orders.filter((o) => o.createdAt.slice(0, 10) === todayDate),
    [orders, todayDate]
  );
  const todaysRevenue = todaysOrders.reduce(
    (sum, o) => sum + o.totalAmount,
    0
  );
  const totalRevenue = orders.reduce((sum, o) => sum + o.totalAmount, 0);
  const pendingOrders = orders.filter(
    (o) => o.status !== "COMPLETED" && o.status !== "CANCELLED"
  );
  const pendingQuotes = customCakes.filter(
    (c) => c.status === "NEEDS_OWNER_REVIEW" || c.status === "NEW"
  );
  const totalEnquiries = conversations.length + instagramConversations.length;
  const unreadEnquiries =
    conversations.reduce((sum, c) => sum + c.unreadCount, 0) +
    instagramConversations.reduce((sum, c) => sum + c.unreadCount, 0);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const productSalesMap = useMemo(() => {
    const map = new Map<string, { units: number; revenue: number }>();
    for (const order of orders) {
      for (const item of order.items) {
        if (!item.productId) continue;
        const curr = map.get(item.productId) ?? { units: 0, revenue: 0 };
        map.set(item.productId, {
          units: curr.units + item.quantity,
          revenue: curr.revenue + item.lineTotal,
        });
      }
    }
    return map;
  }, [orders]);

  const trendingCakes = useMemo(() => {
    return [...products]
      .sort((a, b) => {
        const aUnits = productSalesMap.get(a.id)?.units ?? 0;
        const bUnits = productSalesMap.get(b.id)?.units ?? 0;
        if (bUnits !== aUnits) return bUnits - aUnits;
        return Number(b.isAvailable) - Number(a.isAvailable);
      })
      .slice(0, 4);
  }, [products, productSalesMap]);

  const bestSellingCakes = useMemo(() => {
    return products
      .map((product) => {
        const stats = productSalesMap.get(product.id) ?? {
          units: 0,
          revenue: 0,
        };
        return { product, ...stats };
      })
      .filter((entry) => entry.units > 0)
      .sort((a, b) => b.revenue - a.revenue || b.units - a.units)
      .slice(0, 4);
  }, [products, productSalesMap]);

  const maxBestUnits = Math.max(
    1,
    ...bestSellingCakes.map((item) => item.units)
  );

  const kitchenStages = useMemo(() => {
    const defs: {
      key: Order["status"];
      label: string;
      barColor: string;
    }[] = [
      { key: "PENDING", label: "Pending", barColor: "bg-[#83C5F2]" },
      { key: "IN_BAKING", label: "In Baking", barColor: "bg-[#C98268]" },
      {
        key: "READY_FOR_PICKUP",
        label: "Ready for Pickup",
        barColor: "bg-[#55A9E6]",
      },
      { key: "COMPLETED", label: "Completed", barColor: "bg-[#286C9F]" },
    ];
    return defs.map((d) => ({
      ...d,
      count: orders.filter((o) => o.status === d.key).length,
    }));
  }, [orders]);

  const recentCustomerActivity = useMemo(() => {
    return customers.slice(0, 4).map((cust) => {
      const latestOrder = orders.find((o) => o.customerId === cust.id);
      const latestWa = conversations.find((c) => c.customerId === cust.id);
      const latestIg = instagramConversations.find(
        (c) => c.customerId === cust.id
      );
      return {
        customer: cust,
        activityText: latestOrder
          ? `Order ${latestOrder.orderNumber} (${formatCurrency(latestOrder.totalAmount, currency)})`
          : latestWa
            ? "Active WhatsApp enquiry"
            : latestIg
              ? "Active Instagram enquiry"
              : `${cust.totalOrders} lifetime orders`,
        dateText: cust.lastOrderDate ?? "Recent",
      };
    });
  }, [customers, orders, conversations, instagramConversations, currency]);

  const workspaceShortcuts: {
    id: DashboardSectionId;
    label: string;
    meta: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: "unified-inbox",
      label: "Unified Inbox",
      meta: `${unreadEnquiries} unread`,
      icon: Inbox,
    },
    {
      id: "orders",
      label: "Orders",
      meta: `${orders.length} total`,
      icon: ShoppingBag,
    },
    {
      id: "billing",
      label: "POS Billing",
      meta: "Invoices & tax",
      icon: Receipt,
    },
    {
      id: "products",
      label: "Products",
      meta: `${products.length} items`,
      icon: Package,
    },
    {
      id: "categories",
      label: "Categories",
      meta: `${categories.length} groups`,
      icon: FolderTree,
    },
    {
      id: "custom-cakes",
      label: "Custom Cakes",
      meta: `${pendingQuotes.length} pending`,
      icon: CakeSlice,
    },
    {
      id: "customers",
      label: "Customers",
      meta: `${customers.length} profiles`,
      icon: Users,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Operations Center Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-sky-border bg-surface p-5 shadow-xs lg:flex-row lg:items-center lg:justify-between sm:p-6">
        <div className="min-w-0">
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-sky-border bg-sky-soft px-3 py-1 text-[11px] font-semibold tracking-wide text-sky-text">
            <ChefHat className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{shopName} · Operations Overview</span>
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Bakery Operations Center
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            Today&apos;s orders, revenue, pending cake quotes, and live customer
            enquiries at a glance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate("unified-inbox")}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border-subtle bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-sky-border hover:bg-sky-soft hover:text-sky-text"
          >
            <Inbox className="h-4 w-4 text-sky-text" />
            Customer Inbox ({unreadEnquiries})
          </button>
          <button
            type="button"
            onClick={() => onNavigate("custom-cakes")}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-burgundy-hover"
          >
            <CakeSlice className="h-4 w-4" />
            Review Custom Quotes ({pendingQuotes.length})
          </button>
        </div>
      </div>

      {/* 1. Primary Business KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <button
          type="button"
          onClick={() => onNavigate("orders")}
          className="flex h-full w-full cursor-pointer flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-sky-strong"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Today&apos;s Orders
              </p>
              <p className="mt-2 font-serif text-3xl font-semibold text-ink">
                {todaysOrders.length}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-border bg-sky-soft text-sky-text">
              <ShoppingBag className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs text-ink-muted">
            <span>{orders.length} total DB</span>
            <span className="inline-flex items-center gap-1 font-semibold text-sky-text">
              Orders <ArrowRight className="h-3 w-3" />
            </span>
          </div>
        </button>

        <div className="flex h-full flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Today&apos;s Revenue
              </p>
              <p className="mt-2 font-serif text-3xl font-semibold text-ink">
                {formatCurrency(todaysRevenue, currency)}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-border bg-sky-soft text-sky-text">
              {currency === "INR" ? (
                <IndianRupee className="h-5 w-5" />
              ) : (
                <DollarSign className="h-5 w-5" />
              )}
            </div>
          </div>
          <p className="mt-4 text-xs text-ink-muted">
            {formatCurrency(totalRevenue, currency)} lifetime recorded
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("orders")}
          className="flex h-full w-full cursor-pointer flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-sky-strong"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Pending Orders
              </p>
              <p className="mt-2 font-serif text-3xl font-semibold text-ink">
                {pendingOrders.length}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-border bg-sky-soft text-sky-text">
              <ChefHat className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs text-ink-muted">
            <span>Awaiting baking or pickup</span>
            <span className="inline-flex items-center gap-1 font-semibold text-sky-text">
              Kitchen <ArrowRight className="h-3 w-3" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("custom-cakes")}
          className="flex h-full w-full cursor-pointer flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-gold"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Custom Cake Requests
              </p>
              <p className="mt-2 font-serif text-3xl font-semibold text-ink">
                {pendingQuotes.length}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold-soft text-[#96553E] dark:text-gold">
              <CakeSlice className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs text-ink-muted">
            <span>{customCakes.length} total · Owner quote</span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#96553E] dark:text-gold">
              Quote <ArrowRight className="h-3 w-3" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("unified-inbox")}
          className="flex h-full w-full cursor-pointer flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-sky-strong sm:col-span-2 lg:col-span-1"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Customer Enquiries
              </p>
              <p className="mt-2 font-serif text-3xl font-semibold text-ink">
                {totalEnquiries}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-border bg-sky-soft text-sky-text">
              <Inbox className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs text-ink-muted">
            <span>{unreadEnquiries} unread messages</span>
            <span className="inline-flex items-center gap-1 font-semibold text-sky-text">
              Inbox <ArrowRight className="h-3 w-3" />
            </span>
          </div>
        </button>
      </div>

      {/* Quick Workspace Shortcuts */}
      <div className="rounded-2xl border border-border-subtle bg-section-soft/75 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Quick Workspace Shortcuts
          </p>
          <span className="text-[11px] text-ink-muted">
            Jump directly to daily bakery tools
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {workspaceShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="flex min-h-[56px] items-center gap-2.5 rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-left shadow-2xs transition hover:border-sky-strong hover:bg-sky-soft/40"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-border bg-sky-soft text-sky-text">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold leading-snug text-ink">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {item.meta}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Sales Analytics Section with Time Filters */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              Sales &amp; Order Analytics
            </h2>
            <p className="text-xs text-ink-muted">
              Computed from live database orders &amp; owner catalog items.
            </p>
          </div>

          <div
            className="inline-flex rounded-xl border border-border-subtle bg-surface p-1 shadow-xs"
            role="group"
            aria-label="Analytics timeframe filter"
          >
            {(
              [
                { id: "TODAY", label: "Today" },
                { id: "WEEK", label: "This Week" },
                { id: "MONTH", label: "This Month" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAnalyticsRange(tab.id)}
                className={`min-h-[34px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  analyticsRange === tab.id
                    ? "bg-burgundy text-white shadow-xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <OverviewCharts
          orders={orders}
          products={products}
          categories={categories}
          range={analyticsRange}
          todayIso={todayDate}
          currency={currency}
        />
      </section>

      {/* 3. Recent Activity + Kitchen & Best Sellers */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* Trending Cakes (2 cols) */}
        <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs xl:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-soft text-[#96553E] dark:text-gold">
                <Flame className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Trending Cakes &amp; Pastries
                </h2>
                <p className="text-xs text-ink-muted">
                  Actual product images &amp; owner-configured selling prices
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("products")}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-burgundy transition hover:border-burgundy"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {trendingCakes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-subtle bg-canvas p-8 text-center">
              <p className="font-serif text-base font-semibold text-ink">
                No products in this tenant yet
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Add bakery items with owner-controlled prices in Products.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("products")}
                className="mt-4 min-h-[38px] rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white hover:bg-burgundy-hover"
              >
                Open Products
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {trendingCakes.map((product) => {
                const img =
                  product.images?.find((i) => i.isPrimary) ??
                  product.images?.[0];
                const sales = productSalesMap.get(product.id);
                const isBestSeller = (sales?.units ?? 0) > 0;
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => onNavigate("products")}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-canvas text-left transition hover:-translate-y-0.5 hover:border-burgundy"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border-subtle bg-surface-muted">
                      {img ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={img.url}
                          alt={img.altText || product.name}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-ink-muted">
                          <Package className="h-6 w-6" />
                        </div>
                      )}
                      {isBestSeller && (
                        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface/95 px-2.5 py-1 text-[10px] font-semibold text-burgundy shadow-xs">
                          <Sparkles className="h-3 w-3 text-gold" />
                          Best Seller · {sales?.units} sold
                        </span>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <p className="text-[11px] font-medium text-ink-muted">
                          {categoryMap.get(product.categoryId) ?? "Bakery"}
                        </p>
                        <h3 className="mt-0.5 font-serif text-base font-semibold text-ink group-hover:text-burgundy">
                          {product.name}
                        </h3>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-border-subtle pt-2.5">
                        <span className="font-serif text-lg font-semibold text-burgundy">
                          {formatCurrency(product.price, currency)}
                          <span className="font-sans text-[11px] font-normal text-ink-muted">
                            {" "}
                            / {product.unit}
                          </span>
                        </span>
                        <span className="text-[11px] font-semibold text-ink-muted">
                          {product.isAvailable ? "Available" : "Paused"}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Best Selling + Kitchen Order Status */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-gold" />
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Best Selling Cakes
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("products")}
                className="inline-flex min-h-[32px] items-center rounded-lg px-2 py-1 text-xs font-semibold text-burgundy hover:underline"
              >
                Catalog
              </button>
            </div>

            {bestSellingCakes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-subtle p-4 text-center text-xs text-ink-muted">
                No order line-items recorded yet for this bakery tenant.
              </p>
            ) : (
              <div className="space-y-3.5">
                {bestSellingCakes.map(({ product, units, revenue }, index) => {
                  const pct = Math.round((units / maxBestUnits) * 100);
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => onNavigate("products")}
                      className="block w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-ink">
                          {index + 1}. {product.name}
                        </span>
                        <span className="shrink-0 font-semibold text-burgundy">
                          {units} sold · {formatCurrency(revenue, currency)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-burgundy"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ChefHat className="h-4 w-4 text-burgundy" />
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Kitchen Order Status
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("orders")}
                className="inline-flex min-h-[32px] items-center rounded-lg px-2 py-1 text-xs font-semibold text-burgundy hover:underline"
              >
                Manage
              </button>
            </div>

            <div className="space-y-3">
              {kitchenStages.map((stage) => {
                const pct =
                  orders.length > 0
                    ? Math.round((stage.count / orders.length) * 100)
                    : 0;
                return (
                  <div key={stage.key}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-muted">{stage.label}</span>
                      <span className="font-semibold text-ink">
                        {stage.count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className={`h-full rounded-full ${stage.barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* 4. Recent Orders Table */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold text-ink">
              Recent Orders
            </h2>
            <p className="text-xs text-ink-muted">
              Click any order row to inspect line items or update kitchen status
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("orders")}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-burgundy transition hover:border-burgundy"
          >
            View All <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-subtle bg-canvas p-8 text-center">
            <p className="text-sm text-ink-muted">
              No orders recorded for this bakery tenant yet.
            </p>
            <button
              type="button"
              onClick={() => onNavigate("orders")}
              className="mt-3 inline-flex min-h-[34px] items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-burgundy hover:underline"
            >
              Create First Order
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="py-3 pr-4 font-semibold">Order ID</th>
                  <th className="px-4 py-3 font-semibold">Customer Name</th>
                  <th className="px-4 py-3 font-semibold">Cake / Product</th>
                  <th className="px-4 py-3 font-semibold">Order Amount</th>
                  <th className="px-4 py-3 font-semibold">Order Status</th>
                  <th className="py-3 pl-4 text-right font-semibold">
                    Order Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {orders.slice(0, 5).map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => onInspectOrder(order.id)}
                    className="cursor-pointer transition hover:bg-canvas"
                  >
                    <td className="py-3.5 pr-4 font-semibold text-burgundy">
                      {order.orderNumber}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-ink">
                      {order.customerName}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink-muted">
                      {order.items
                        .map((i) => `${i.quantity}x ${i.title}`)
                        .join(", ")}
                    </td>
                    <td className="px-4 py-3.5 font-serif text-base font-semibold text-ink">
                      {formatCurrency(order.totalAmount, currency)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${getOrderStatusStyle(
                          order.status
                        )}`}
                      >
                        {order.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="py-3.5 pl-4 text-right text-xs text-ink-muted">
                      {order.scheduledFor}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. Pending Custom Cake Requests + Recent Activity + Governance */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-semibold text-ink">
                Pending Custom Cake Requests
              </h2>
              <p className="text-xs text-ink-muted">
                AI collects design details only — only the bakery owner can set
                and approve prices.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("custom-cakes")}
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-burgundy hover:underline"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {pendingQuotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-subtle bg-canvas p-6 text-center">
              <p className="font-serif text-base font-semibold text-ink">
                All custom cake requests are priced
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                No unquoted custom cake requests are waiting for owner review.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("custom-cakes")}
                className="mt-3 inline-flex min-h-[34px] items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-burgundy hover:underline"
              >
                Open Custom Cake Requests
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingQuotes.map((cake) => (
                <div
                  key={cake.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onInspectCustomCake(cake.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onInspectCustomCake(cake.id);
                    }
                  }}
                  className="flex cursor-pointer flex-col justify-between gap-3 rounded-xl border border-border-subtle bg-canvas p-4 transition hover:border-burgundy sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-burgundy">
                        {cake.requestNumber}
                      </span>
                      <span className="font-medium text-ink">
                        {cake.customerName}
                      </span>
                      <span className="rounded-full border border-gold/40 bg-gold-soft px-2.5 py-0.5 text-[10px] font-semibold text-[#96553E] dark:text-gold">
                        Needs Owner Quote
                      </span>
                    </div>
                    <p className="text-sm text-ink">
                      {cake.occasion} · {cake.tiers} tiers · {cake.servings}{" "}
                      servings
                    </p>
                    <p className="text-xs text-ink-muted">
                      {cake.flavorProfile} · Event: {cake.eventDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectCustomCake(cake.id);
                    }}
                    className="min-h-[36px] shrink-0 rounded-xl bg-burgundy px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-burgundy-hover"
                  >
                    Set Owner Price
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-burgundy" />
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Recent Activity
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("customers")}
                className="inline-flex min-h-[32px] items-center rounded-lg px-2 py-1 text-xs font-semibold text-burgundy hover:underline"
              >
                View All
              </button>
            </div>

            {recentCustomerActivity.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-subtle p-4 text-center text-xs text-ink-muted">
                No customer activity recorded for this tenant yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentCustomerActivity.map(
                  ({ customer, activityText, dateText }) => (
                    <button
                      key={customer.id}
                      type="button"
                      onClick={() => onNavigate("customers")}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-left transition hover:border-burgundy"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-burgundy-soft font-serif text-xs font-semibold text-burgundy">
                          {customer.fullName
                            .split(" ")
                            .map((n) => n[0])
                            .join("")}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-ink">
                            {customer.fullName}
                          </p>
                          <p className="truncate text-[11px] text-ink-muted">
                            {activityText}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] text-ink-muted">
                        {dateText}
                      </span>
                    </button>
                  )
                )}
              </div>
            )}
          </section>

          <div className="rounded-2xl border border-burgundy/25 bg-surface p-5 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-burgundy">
              <ShieldCheck className="h-4 w-4" />
              <span>Catalog &amp; Pricing Integrity</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {products.length} catalog items configured with fixed
              owner-managed prices. Strict tenant isolation is active via{" "}
              <code className="rounded bg-canvas px-1.5 py-0.5 text-[11px] text-burgundy">
                shopId
              </code>{" "}
              scoping.
            </p>
            <div className="mt-3 flex flex-wrap gap-3 border-t border-border-subtle pt-3">
              <button
                type="button"
                onClick={() => onNavigate("products")}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg py-1 text-xs font-semibold text-burgundy hover:underline"
              >
                Manage Products <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg py-1 text-xs font-semibold text-ink hover:underline"
              >
                <Settings className="h-3 w-3" />
                Settings
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
