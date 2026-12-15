"use client";

import React, { useState } from "react";
import {
  Bot,
  CakeSlice,
  ChefHat,
  Crown,
  FolderTree,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Printer,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useTheme } from "@/components/providers/ThemeProvider";
import type { MembershipEntitlementView, Shop } from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface DashboardShellProps {
  activeSection: DashboardSectionId;
  onSelectSection: (section: DashboardSectionId) => void;
  shops: Shop[];
  activeShop: Shop;
  onSelectShop: (shopId: string) => void;
  currentUser: {
    fullName: string;
    email: string;
    role: string;
  };
  onSignOut: () => void;
  pendingQuotesCount: number;
  unreadInboxCount: number;
  unreadInstagramCount?: number;
  membershipEntitlement?: MembershipEntitlementView | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  children: React.ReactNode;
}

interface SidebarNavItem {
  id: DashboardSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: { title: string; items: SidebarNavItem[] }[] = [
  {
    title: "MAIN MENU",
    items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "unified-inbox", label: "Unified Inbox", icon: Inbox },
      { id: "orders", label: "Orders", icon: ShoppingBag },
      { id: "custom-cakes", label: "Custom Cake Requests", icon: CakeSlice },
      { id: "billing", label: "POS Billing", icon: Receipt },
      { id: "printers", label: "Printers & Queue", icon: Printer },
      { id: "products", label: "Products", icon: Package },
      { id: "categories", label: "Categories", icon: FolderTree },
      { id: "customers", label: "Customers", icon: Users },
    ],
  },
  {
    title: "MANAGEMENT",
    items: [
      { id: "assistant", label: "Manage Assistant", icon: Bot },
      { id: "integrations", label: "Integrations", icon: Plug },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
  {
    title: "ACCOUNT",
    items: [
      { id: "subscription", label: "Subscription & Billing", icon: Crown },
      { id: "support", label: "Help & Support", icon: LifeBuoy },
    ],
  },
];

function getSubscriptionStatusChip(status?: string): {
  label: string;
  dotClass: string;
  pillClass: string;
} {
  const s = (status || "").toUpperCase();
  if (s === "ACTIVE" || s === "TRIALING") {
    return {
      label: s === "TRIALING" ? "Trial Active" : "Active",
      dotClass: "bg-[#55A9E6]",
      pillClass:
        "border-sky-border bg-sky-soft text-sky-text dark:border-sky-border dark:bg-sky-soft dark:text-sky",
    };
  }
  if (s === "PAST_DUE_GRACE") {
    return {
      label: "Grace Period",
      dotClass: "bg-gold",
      pillClass:
        "border-gold/40 bg-gold-soft text-[#96553E] dark:text-gold",
    };
  }
  return {
    label: s === "PENDING_PAYMENT" ? "Pending" : s ? s.replaceAll("_", " ") : "Plan",
    dotClass: "bg-gold",
    pillClass: "border-border-subtle bg-surface-muted text-ink",
  };
}

export function DashboardShell({
  activeSection,
  onSelectSection,
  shops,
  activeShop,
  onSelectShop,
  currentUser,
  onSignOut,
  pendingQuotesCount,
  unreadInboxCount,
  unreadInstagramCount = 0,
  membershipEntitlement,
  searchQuery,
  onSearchChange,
  children,
}: DashboardShellProps) {
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);

  const normalizedActiveSection: DashboardSectionId =
    activeSection === "whatsapp-inbox"
      ? "unified-inbox"
      : activeSection === "website" || activeSection === "instagram"
        ? "integrations"
        : activeSection;

  const handleNav = (id: DashboardSectionId) => {
    onSelectSection(id);
    setMobileOpen(false);
  };

  const planLabel =
    membershipEntitlement?.planName ||
    activeShop.activePlanCode ||
    activeShop.planTier ||
    "Plan";
  const subChip = getSubscriptionStatusChip(
    membershipEntitlement?.membershipStatus || activeShop.membershipStatus
  );
  const totalUnreadInbox = unreadInboxCount + unreadInstagramCount;

  const renderSidebarContent = (collapsed: boolean) => (
    <div
      className={`flex min-h-full flex-col justify-between bg-[var(--nav-bg)] text-[var(--nav-text)] py-5 ${
        collapsed ? "px-2.5" : "px-4"
      }`}
    >
      <div>
        {/* Zone A: Refined Midnight Navy Brand Header */}
        <div
          className={`flex items-center border-b border-white/10 pb-4 mb-4 ${
            collapsed ? "flex-col gap-3 px-0" : "justify-between px-1"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#83C5F2]/30 bg-[#20354A] text-[#83C5F2]">
              <ChefHat className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div>
                <p className="font-serif text-[17px] font-semibold leading-tight tracking-tight text-white">
                  Bakery Pro
                </p>
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#83C5F2]">
                  Bakery SaaS Suite
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDesktopCollapsed((c) => !c)}
            className="hidden min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/10 bg-[var(--nav-surface)] p-1.5 text-[var(--nav-text)] transition hover:border-[#83C5F2]/60 hover:bg-[var(--nav-hover)] hover:text-white lg:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-[var(--nav-text)] hover:bg-[var(--nav-hover)] hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Multi-tenant Shop Switcher */}
        {!collapsed && (
          <div className="mb-5 rounded-xl border border-white/10 bg-[var(--nav-surface)] p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--nav-label)]">
                <Store className="h-3.5 w-3.5 text-[#83C5F2]" />
                Active Bakery
              </span>
            </div>
            <select
              aria-label="Select bakery tenant"
              value={activeShop.id}
              onChange={(e) => onSelectShop(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#172638] px-2.5 py-1.5 text-xs font-medium text-white focus:border-[#83C5F2] focus:outline-none"
            >
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation Groups */}
        <nav className="space-y-5" aria-label="Dashboard sections">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              {!collapsed && (
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--nav-label)]">
                  {group.title}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = normalizedActiveSection === item.id;
                const badge =
                  item.id === "unified-inbox" && totalUnreadInbox > 0
                    ? totalUnreadInbox
                    : item.id === "custom-cakes" && pendingQuotesCount > 0
                      ? pendingQuotesCount
                      : undefined;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    aria-label={item.label}
                    title={collapsed ? item.label : undefined}
                    className={`flex min-h-[38px] w-full items-center rounded-xl transition ${
                      collapsed
                        ? "justify-center px-2 py-2.5"
                        : "justify-between px-3 py-2 text-left text-[13px]"
                    } ${
                      isActive
                        ? "bg-[var(--nav-active-bg)] font-semibold text-[var(--nav-active-text)]"
                        : "font-medium text-[var(--nav-text)] hover:bg-[var(--nav-hover)] hover:text-white"
                    }`}
                  >
                    <span
                      className={`flex items-center ${
                        collapsed ? "relative justify-center" : "gap-3"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive
                            ? "text-[#286C9F]"
                            : "text-[#91A5BA]"
                        }`}
                      />
                      {!collapsed && <span>{item.label}</span>}
                      {collapsed && badge !== undefined && (
                        <span className="absolute -top-1.5 -right-2 rounded-full bg-[#83C5F2] px-1.5 text-[9px] font-bold text-[#173B59]">
                          {badge}
                        </span>
                      )}
                    </span>
                    {!collapsed && badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isActive
                            ? "bg-[#83C5F2]/40 text-[#173B59]"
                            : item.id === "custom-cakes"
                              ? "bg-[#C98268]/25 text-[#F4CFC1]"
                              : "bg-white/10 text-[#D9EEFF]"
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Business Rule Reminder Footer */}
      {!collapsed && (
        <div className="mt-6 rounded-xl border border-white/10 bg-[var(--nav-surface)] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#83C5F2]">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Owner Pricing Guard</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--nav-text)]/85">
            AI never decides custom cake prices. Only the bakery owner approves
            quotations.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop Midnight Navy Navigation Rail */}
      <aside
        className={`hidden shrink-0 border-r border-border-subtle transition-[width] duration-200 lg:block ${
          desktopCollapsed ? "w-20" : "w-68"
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto bg-[var(--nav-bg)]">
          {renderSidebarContent(desktopCollapsed)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#172638]/55 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] overflow-y-auto overscroll-contain bg-[var(--nav-bg)] shadow-xl">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Zone B: Clean Crisp White Top Header */}
        <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-border-subtle bg-surface-muted p-2 text-ink hover:border-sky-border hover:bg-sky-soft lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="relative hidden sm:block">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <input
                  type="search"
                  aria-label="Global workspace search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search orders, cakes, customers..."
                  className="w-56 rounded-xl border border-border-subtle bg-canvas py-1.5 pr-3 pl-9 text-sm text-ink placeholder:text-ink-subtle focus:border-sky-strong focus:outline-none md:w-72"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              {/* Restrained Header Subscription Shortcut */}
              <button
                type="button"
                onClick={() => handleNav("subscription")}
                className={`inline-flex min-h-[36px] items-center gap-2 rounded-xl border px-2.5 py-1 text-xs font-medium transition hover:border-sky-strong ${subChip.pillClass}`}
                title="Open Subscription & Billing"
                aria-label={`Subscription & Billing: ${planLabel} (${subChip.label})`}
              >
                <Crown className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[92px] truncate font-semibold sm:max-w-[136px]">
                  {planLabel}
                </span>
                <span className="hidden items-center gap-1 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink sm:inline-flex">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${subChip.dotClass}`}
                  />
                  {subChip.label}
                </span>
              </button>

              <span className="hidden h-5 w-px bg-border-subtle sm:block" aria-hidden="true" />

              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-sky-border hover:bg-surface-muted sm:px-3"
                aria-label="Toggle light and dark theme"
              >
                {theme === "dark" ? (
                  <>
                    <Sun className="h-4 w-4 text-[#83C5F2]" />
                    <span className="hidden md:inline">Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4 text-[#286C9F]" />
                    <span className="hidden md:inline">Dark</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1">
                <div className="flex h-7 w-7 items-center justify-center rounded-full border border-sky-border bg-sky-soft text-xs font-semibold text-[#173B59]">
                  {currentUser.fullName
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="hidden text-left md:block">
                  <p className="text-xs font-semibold leading-none text-ink">
                    {currentUser.fullName}
                  </p>
                  <p className="mt-0.5 text-[10px] text-ink-muted">
                    {currentUser.role}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:border-sky-border hover:text-sky-text"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Soft Blue-Tinted Active Bakery Context Strip */}
        <div className="border-b border-border-subtle bg-section-soft/70 px-4 py-2 text-xs text-ink sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="font-semibold text-sky-text">
                Active Bakery:
              </strong>{" "}
              <span className="font-medium text-ink">{activeShop.name}</span>{" "}
              <span className="text-ink-muted">· Persistent database · Role:</span>{" "}
              <span className="font-semibold text-ink">{currentUser.role}</span>
            </span>
          </div>
        </div>

        {/* Zone C: Bright & Spacious Main Workspace */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
