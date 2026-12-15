"use client";

import React, { useEffect, useState } from "react";
import {
  Camera,
  Database,
  Globe,
  KeyRound,
  Lock,
  Receipt,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { SectionHeader } from "@/components/ui/SectionHeader";
import {
  DEFAULT_COUNTRY,
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  formatCurrency,
} from "@/lib/currency";
import {
  SUBSCRIPTION_PLANS,
  formatPlanPrice,
  getPlanAmountForCurrency,
  getSubscriptionPlan,
} from "@/lib/subscriptions";
import type {
  IntegrationStatusView,
  Invoice,
  InvoiceStatus,
  Order,
  Shop,
  UserRole,
} from "@/types/database";

interface SettingsViewProps {
  shop: Shop;
  userRole: UserRole;
  integrations: IntegrationStatusView | null;
  invoices: Invoice[];
  orders: Order[];
  onUpdateShop: (shopId: string, updates: Partial<Shop>) => Promise<void>;
  onCreateInvoice: (payload: {
    orderId?: string;
    invoiceType?: "ORDER_INVOICE" | "SUBSCRIPTION_INVOICE";
    title?: string;
    subtotal?: number;
    taxAmount?: number;
    dueDate?: string;
  }) => Promise<void>;
  onUpdateInvoiceStatus: (
    invoiceId: string,
    status: InvoiceStatus
  ) => Promise<void>;
}

interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
}

export function SettingsView({
  shop,
  userRole,
  integrations,
  invoices,
  orders,
  onUpdateShop,
  onCreateInvoice,
  onUpdateInvoiceStatus,
}: SettingsViewProps) {
  // Business Settings
  const [name, setName] = useState(shop.name);
  const [email, setEmail] = useState(shop.email);
  const [phone, setPhone] = useState(shop.phone ?? "");
  const [country, setCountry] = useState(shop.country || DEFAULT_COUNTRY);
  const [currency, setCurrency] = useState(shop.currency || DEFAULT_CURRENCY);
  const [timezone, setTimezone] = useState(shop.timezone || DEFAULT_TIMEZONE);
  const [address, setAddress] = useState(shop.address ?? "");

  // Website Connection
  const [websiteUrl, setWebsiteUrl] = useState(shop.websiteUrl ?? "");
  const [websiteWidgetEnabled, setWebsiteWidgetEnabled] = useState(
    shop.websiteWidgetEnabled
  );
  const [publicIntakeEnabled, setPublicIntakeEnabled] = useState(
    shop.publicIntakeEnabled
  );

  // WhatsApp & Instagram Connections
  const [whatsappPhoneNumber, setWhatsappPhoneNumber] = useState(
    shop.whatsappPhoneNumber ?? ""
  );
  const [whatsappPhoneNumId, setWhatsappPhoneNumId] = useState(
    shop.whatsappPhoneNumId ?? ""
  );
  const [whatsappConnected, setWhatsappConnected] = useState(
    shop.whatsappConnected
  );

  // Billing Settings
  const [billingEmail, setBillingEmail] = useState(shop.billingEmail ?? "");
  const [taxId, setTaxId] = useState(shop.taxId ?? "");
  const [invoicePrefix, setInvoicePrefix] = useState(shop.invoicePrefix || "INV");
  const [defaultGstRate, setDefaultGstRate] = useState(
    String(shop.defaultGstRate ?? 5)
  );
  const [gstEnabled, setGstEnabled] = useState(shop.gstEnabled ?? true);
  const [gstInclusivePricing, setGstInclusivePricing] = useState(
    shop.gstInclusivePricing ?? false
  );
  const [defaultTaxType, setDefaultTaxType] = useState<"CGST_SGST" | "IGST">(
    shop.defaultTaxType || "CGST_SGST"
  );
  const [staffMaxDiscountPct, setStaffMaxDiscountPct] = useState(
    String(shop.staffMaxDiscountPct ?? 10)
  );
  const [invoiceFooterNote, setInvoiceFooterNote] = useState(
    shop.invoiceFooterNote ?? "Thank you for choosing our bakery! Visit again."
  );
  const [logoUrl, setLogoUrl] = useState(shop.logoUrl ?? "");

  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Billing Invoice Creator
  const [selectedOrderId, setSelectedOrderId] = useState(orders[0]?.id ?? "");
  const [customTitle, setCustomTitle] = useState("");
  const [customSubtotal, setCustomSubtotal] = useState("");
  const [taxAmount, setTaxAmount] = useState("0");
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

  // Team RBAC
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("STAFF");
  const [teamError, setTeamError] = useState<string | null>(null);
  const [curPassword, setCurPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [deletionReason, setDeletionReason] = useState("");
  const [privacyStatus, setPrivacyStatus] = useState<string | null>(null);

  const isOwner = userRole === "OWNER";
  const canManageBilling = userRole === "OWNER" || userRole === "MANAGER";

  useEffect(() => {
    if (!isOwner) return;
    fetch("/api/users")
      .then((r) => (r.ok ? r.json() : { users: [] }))
      .then((d: { users?: TeamMember[] }) => setTeam(d.users ?? []))
      .catch(() => {});
  }, [isOwner, shop.id]);

  const saveShopPatch = async (
    sectionLabel: string,
    updates: Partial<Shop>
  ) => {
    setSavingSection(sectionLabel);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      await onUpdateShop(shop.id, updates);
      setSavedMsg(`${sectionLabel} saved for ${shop.name}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Failed to save ${sectionLabel.toLowerCase()}.`
      );
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setErrorMsg("Bakery name and email are required.");
      return;
    }
    await saveShopPatch("Business settings", {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      country: country.trim() || DEFAULT_COUNTRY,
      currency: currency.trim() || DEFAULT_CURRENCY,
      timezone: timezone.trim() || DEFAULT_TIMEZONE,
      address: address.trim() || undefined,
      logoUrl: logoUrl.trim() || undefined,
    });
  };

  const handleSaveWebsiteAndChannels = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveShopPatch("Website & social channels", {
      websiteUrl: websiteUrl.trim() || undefined,
      websiteWidgetEnabled,
      publicIntakeEnabled,
      whatsappPhoneNumber: whatsappPhoneNumber.trim() || undefined,
      whatsappPhoneNumId: whatsappPhoneNumId.trim() || undefined,
      whatsappConnected,
    });
  };

  const handleSaveBillingSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedGst = Number.parseFloat(defaultGstRate);
    const parsedStaffDisc = Number.parseFloat(staffMaxDiscountPct);
    await saveShopPatch("Billing & GST tax settings", {
      billingEmail: billingEmail.trim() || undefined,
      taxId: taxId.trim() || undefined,
      invoicePrefix: invoicePrefix.trim() || "INV",
      defaultGstRate:
        Number.isFinite(parsedGst) && parsedGst >= 0
          ? Math.min(100, parsedGst)
          : 5,
      gstEnabled,
      gstInclusivePricing,
      defaultTaxType,
      staffMaxDiscountPct:
        Number.isFinite(parsedStaffDisc) && parsedStaffDisc >= 0
          ? Math.min(100, parsedStaffDisc)
          : 10,
      invoiceFooterNote: invoiceFooterNote.trim() || undefined,
    });
  };

  const handleIssueInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvoiceError(null);
    try {
      if (selectedOrderId && !customTitle.trim()) {
        await onCreateInvoice({
          orderId: selectedOrderId,
          taxAmount: Number.parseFloat(taxAmount || "0") || 0,
        });
      } else {
        const sub = Number.parseFloat(customSubtotal);
        if (!customTitle.trim() || Number.isNaN(sub) || sub <= 0) {
          setInvoiceError(
            "Select an order or enter a valid invoice title and positive subtotal."
          );
          return;
        }
        await onCreateInvoice({
          title: customTitle.trim(),
          subtotal: sub,
          taxAmount: Number.parseFloat(taxAmount || "0") || 0,
        });
        setCustomTitle("");
        setCustomSubtotal("");
      }
      setTaxAmount("0");
    } catch (err) {
      setInvoiceError(
        err instanceof Error ? err.message : "Failed to issue invoice."
      );
    }
  };

  const handleAddTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamError(null);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
      }),
    });
    const data = (await res.json()) as { user?: TeamMember; error?: string };
    if (!res.ok || !data.user) {
      setTeamError(data.error || "Failed to add team member.");
      return;
    }
    setTeam((prev) => [...prev, data.user!]);
    setNewUserName("");
    setNewUserEmail("");
    setNewUserPassword("");
  };

  const integrationCards = [
    {
      name: integrations?.database.provider || "Persistent Database",
      envHint: "DATABASE_URL",
      configured: Boolean(integrations?.database.configured),
      statusText: integrations?.database.configured
        ? "Connected & Persistent"
        : "Not Configured",
      icon: Database,
    },
    {
      name: "WhatsApp Business Cloud API",
      envHint:
        integrations?.whatsapp.missingVars.join(", ") ||
        "WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID",
      configured: Boolean(integrations?.whatsapp.configured),
      statusText: integrations?.whatsapp.configured
        ? "Credentials Active"
        : "Credentials Missing",
      icon: KeyRound,
    },
    {
      name: `AI Bakery Assistant (${integrations?.ai.provider || "gemini"})`,
      envHint: integrations?.ai.missingVars.join(", ") || "AI_API_KEY",
      configured: Boolean(integrations?.ai.configured),
      statusText: integrations?.ai.configured
        ? "Credentials Active"
        : "Credentials Missing",
      icon: ShieldCheck,
    },
    {
      name: `Payment Gateway (${integrations?.payments.provider || "stripe"})`,
      envHint:
        integrations?.payments.missingVars.join(", ") ||
        "PAYMENT_SECRET_KEY, PAYMENT_WEBHOOK_SECRET",
      configured: Boolean(integrations?.payments.configured),
      statusText: integrations?.payments.configured
        ? "Credentials Active"
        : "Credentials Missing",
      icon: Lock,
    },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Settings, Channels & Billing"
        subtitle={`Tenant-isolated business settings, website/social connections, billing & invoices for ${shop.name}.`}
      />

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
          {errorMsg}
        </div>
      )}
      {savedMsg && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          {savedMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Business Settings */}
        <form
          onSubmit={handleSaveBusiness}
          className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Store className="h-5 w-5 text-burgundy" />
              <h2 className="font-serif text-lg font-semibold text-ink">
                Business Settings
              </h2>
            </div>
            <Badge variant="gold">{shop.planTier}</Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink">
                Shop Name *
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink">
                Email *
              </label>
              <input
                type="email"
                disabled={!isOwner}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink">
                Phone
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink">
                Country
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink">
                Currency
              </label>
              <select
                disabled={!isOwner}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              >
                <option value="INR">INR (₹) — India</option>
                <option value="USD">USD ($) — United States</option>
                <option value="EUR">EUR (€) — Europe</option>
                <option value="GBP">GBP (£) — United Kingdom</option>
                <option value="AED">AED — UAE</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink">
                Timezone
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink">
                Address
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink">
                Bakery Logo URL (Printed on POS Invoices)
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://... or /uploads/..."
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-70"
              />
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-border-subtle pt-3">
            <span className="font-mono text-[11px] text-ink-muted">
              Tenant ID: {shop.id}
            </span>
            {isOwner && (
              <button
                type="submit"
                disabled={savingSection === "Business settings"}
                className="rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white transition hover:bg-burgundy-hover disabled:opacity-60"
              >
                {savingSection === "Business settings"
                  ? "Saving..."
                  : "Save Business Settings"}
              </button>
            )}
          </div>
        </form>

        {/* 2. Isolated Website, Instagram & WhatsApp Connections */}
        <form
          onSubmit={handleSaveWebsiteAndChannels}
          className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-burgundy" />
              <h2 className="font-serif text-lg font-semibold text-ink">
                Website, Instagram &amp; WhatsApp
              </h2>
            </div>
            <Badge variant="burgundy">Tenant Isolated</Badge>
          </div>

          <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas p-3.5">
            <p className="text-xs font-semibold text-ink">Website Connection</p>
            <input
              type="url"
              disabled={!isOwner}
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://yourbakery.com"
              className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-sm text-ink disabled:opacity-70"
            />
            <div className="flex flex-wrap gap-4 text-xs text-ink">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={websiteWidgetEnabled}
                  onChange={(e) => setWebsiteWidgetEnabled(e.target.checked)}
                  className="h-4 w-4 accent-burgundy"
                />
                Website Chat Widget Enabled
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={publicIntakeEnabled}
                  onChange={(e) => setPublicIntakeEnabled(e.target.checked)}
                  className="h-4 w-4 accent-burgundy"
                />
                Public Custom Cake Form (`/request-cake/{shop.slug}`)
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  WhatsApp Channel
                </span>
                <Badge variant={whatsappConnected ? "success" : "neutral"}>
                  {whatsappConnected ? "Bound" : "Unbound"}
                </Badge>
              </div>
              <input
                type="text"
                disabled={!isOwner}
                value={whatsappPhoneNumber}
                onChange={(e) => setWhatsappPhoneNumber(e.target.value)}
                placeholder="Business Phone (+1...)"
                className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
              <input
                type="text"
                disabled={!isOwner}
                value={whatsappPhoneNumId}
                onChange={(e) => setWhatsappPhoneNumId(e.target.value)}
                placeholder="Meta Phone Number ID"
                className="w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
              <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={whatsappConnected}
                  onChange={(e) => setWhatsappConnected(e.target.checked)}
                  className="h-3.5 w-3.5 accent-burgundy"
                />
                WhatsApp Active for This Shop
              </label>
            </div>

            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
                  <Camera className="h-3.5 w-3.5 text-burgundy" />
                  Instagram Channel (Meta OAuth)
                </span>
                <Badge variant={shop.instagramConnected ? "success" : "neutral"}>
                  {shop.instagramConnected ? "OAuth Connected" : "Not Connected"}
                </Badge>
              </div>
              <p className="text-[11px] leading-relaxed text-ink-muted">
                {shop.instagramConnected && shop.instagramHandle
                  ? `Connected account: ${shop.instagramHandle} (ID: ${shop.instagramAccountId || "verified"})`
                  : "Instagram Professional accounts can only be connected through official Meta OAuth inside the Instagram Inbox section."}
              </p>
            </div>
          </div>

          {isOwner && (
            <div className="flex justify-end border-t border-border-subtle pt-3">
              <button
                type="submit"
                disabled={savingSection === "Website & social channels"}
                className="rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white transition hover:bg-burgundy-hover disabled:opacity-60"
              >
                {savingSection === "Website & social channels"
                  ? "Saving..."
                  : "Save Channel Connections"}
              </button>
            </div>
          )}
        </form>
      </div>

      {/* 3. Billing & Invoices (Tenant-Isolated) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-burgundy" />
              <h2 className="font-serif text-lg font-semibold text-ink">
                Billing &amp; Invoices ({invoices.length})
              </h2>
            </div>
            <Badge variant="gold">{shop.currency}</Badge>
          </div>

          <form
            onSubmit={handleSaveBillingSettings}
            className="grid gap-3 rounded-xl border border-border-subtle bg-canvas p-3.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div>
              <label className="block text-[11px] font-semibold text-ink">
                Billing Email
              </label>
              <input
                type="email"
                disabled={!isOwner}
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
                placeholder={shop.email}
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink">
                Tax / VAT / GST ID
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink">
                Default GST (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                disabled={!isOwner}
                value={defaultGstRate}
                onChange={(e) => setDefaultGstRate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink">
                Invoice Prefix
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ink">
                GST Mode
              </label>
              <select
                disabled={!isOwner}
                value={defaultTaxType}
                onChange={(e) =>
                  setDefaultTaxType(
                    e.target.value === "IGST" ? "IGST" : "CGST_SGST"
                  )
                }
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                <option value="CGST_SGST">CGST + SGST (Intra-State)</option>
                <option value="IGST">IGST (Inter-State)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink">
                Cashier Discount Cap (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                disabled={!isOwner}
                value={staffMaxDiscountPct}
                onChange={(e) => setStaffMaxDiscountPct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1 text-xs">
              <label className="inline-flex items-center gap-1.5 font-medium text-ink">
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                />
                GST Registered / Tax Enabled
              </label>
              <label className="inline-flex items-center gap-1.5 font-medium text-ink">
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={gstInclusivePricing}
                  onChange={(e) => setGstInclusivePricing(e.target.checked)}
                />
                Prices Include GST (Tax-Inclusive)
              </label>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-semibold text-ink">
                Receipt Thank-You Footer
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={invoiceFooterNote}
                onChange={(e) => setInvoiceFooterNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
            {isOwner && (
              <div className="flex items-end justify-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-burgundy px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Save Tax &amp; Billing Rules
                </button>
              </div>
            )}
          </form>

          {canManageBilling && (
            <form
              onSubmit={handleIssueInvoice}
              className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5"
            >
              <p className="text-xs font-semibold text-ink">Issue New Invoice</p>
              {invoiceError && (
                <p className="text-xs font-medium text-rose-700">
                  {invoiceError}
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="">Custom / Manual Invoice</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      From Order {o.orderNumber} (
                      {formatCurrency(o.totalAmount, shop.currency)})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={taxAmount}
                  onChange={(e) => setTaxAmount(e.target.value)}
                  placeholder="Tax Amount"
                  className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
                {!selectedOrderId && (
                  <>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Invoice description"
                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={customSubtotal}
                      onChange={(e) => setCustomSubtotal(e.target.value)}
                      placeholder="Subtotal"
                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                  </>
                )}
              </div>
              <button
                type="submit"
                className="rounded-lg bg-burgundy px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                Create Tenant Invoice
              </button>
            </form>
          )}

          {invoices.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-subtle p-4 text-center text-xs text-ink-muted">
              No invoices issued yet for {shop.name}.
            </p>
          ) : (
            <div className="space-y-2">
              {invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">
                      {inv.invoiceNumber} · {inv.title}
                    </p>
                    <p className="text-ink-muted">
                      {inv.customerName || "Tenant Billing"} · Total:{" "}
                      {formatCurrency(inv.totalAmount, inv.currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        inv.status === "PAID"
                          ? "success"
                          : inv.status === "VOID"
                            ? "danger"
                            : "gold"
                      }
                    >
                      {inv.status}
                    </Badge>
                    {canManageBilling && inv.status === "ISSUED" && (
                      <button
                        type="button"
                        onClick={() => void onUpdateInvoiceStatus(inv.id, "PAID")}
                        className="rounded-lg border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-burgundy hover:border-burgundy"
                      >
                        Mark Paid
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4. Pricing Policy & Team RBAC */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-gold/40 bg-gold-soft p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#96553E] dark:text-gold" />
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Pricing Governance Policy
                </h2>
              </div>
              <Badge variant="success">Enforced</Badge>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink">
              AI assistants only reference verified database prices and never
              estimate or decide custom cake quotations. Custom quotes require
              an <strong>OWNER</strong> session on{" "}
              <code className="rounded bg-surface px-1 py-0.5">
                /api/custom-cakes/[id]/quote
              </code>
              .
            </p>
          </div>

          {isOwner && (
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <div className="mb-3 flex items-center gap-2">
                <Users className="h-4 w-4 text-burgundy" />
                <h2 className="font-serif text-base font-semibold text-ink">
                  Team &amp; Role Access ({team.length})
                </h2>
              </div>

              <div className="mb-4 space-y-2">
                {team.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink">{m.fullName}</p>
                      <p className="text-ink-muted">{m.email}</p>
                    </div>
                    <Badge variant={m.role === "OWNER" ? "burgundy" : "neutral"}>
                      {m.role}
                    </Badge>
                  </div>
                ))}
              </div>

              {teamError && (
                <p className="mb-2 text-xs font-medium text-rose-700">
                  {teamError}
                </p>
              )}

              <form
                onSubmit={handleAddTeamMember}
                className="grid gap-2 sm:grid-cols-2"
              >
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Staff full name"
                  className="rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                />
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="Email"
                  className="rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Password (8+ chars)"
                  className="rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-ink"
                />
                <div className="flex gap-2">
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="flex-1 rounded-lg border border-border-subtle bg-canvas px-2 py-1.5 text-xs text-ink"
                  >
                    <option value="STAFF">STAFF</option>
                    <option value="MANAGER">MANAGER</option>
                    <option value="OWNER">OWNER</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-lg bg-burgundy px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Add
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* 5. SaaS Subscription Plans (Indian Market INR & Configurable Currency) */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold text-ink">
              SaaS Subscription Plans ({shop.currency})
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Indian market INR pricing with configurable shop currency for
              international expansion. Active plan:{" "}
              <strong>{getSubscriptionPlan(shop.planTier).name}</strong>
            </p>
          </div>
          <Badge variant="gold">
            Current: {getSubscriptionPlan(shop.planTier).id}
          </Badge>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const isCurrent =
              getSubscriptionPlan(shop.planTier).id === plan.id;
            const amount = getPlanAmountForCurrency(plan, shop.currency);
            const gst = Number(
              ((amount * (shop.defaultGstRate ?? 18)) / 100).toFixed(2)
            );
            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 ${
                  isCurrent
                    ? "border-burgundy bg-burgundy/5 shadow-xs"
                    : "border-border-subtle bg-canvas"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-base font-semibold text-ink">
                      {plan.name}
                    </h3>
                    {isCurrent && <Badge variant="success">Active</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{plan.tagline}</p>
                  <p className="mt-3 font-serif text-2xl font-semibold text-burgundy">
                    {formatPlanPrice(plan, shop.currency)}
                    <span className="font-sans text-xs font-normal text-ink-muted">
                      {" "}
                      / month
                    </span>
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs text-ink">
                    {plan.features.map((feat) => (
                      <li key={feat}>• {feat}</li>
                    ))}
                  </ul>
                </div>

                {isOwner && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-border-subtle pt-3">
                    {!isCurrent && plan.id === "STARTER" && (
                      <button
                        type="button"
                        onClick={() =>
                          void saveShopPatch("Subscription plan", {
                            planTier: plan.id,
                          })
                        }
                        className="flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                      >
                        Downgrade to Starter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void onCreateInvoice({
                          invoiceType: "SUBSCRIPTION_INVOICE",
                          title: `${plan.name} Monthly Plan`,
                          subtotal: amount,
                          taxAmount: gst,
                        })
                      }
                      className="rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                    >
                      Issue GST Invoice
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 6. Security: Password Change & Account Privacy / Data Export */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPasswordStatus(null);
            const r = await fetch("/api/auth/password", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                currentPassword: curPassword,
                newPassword: nextPassword,
              }),
            });
            const d = (await r.json()) as { updated?: boolean; error?: string };
            if (!r.ok) {
              setPasswordStatus(d.error || "Password update failed.");
            } else {
              setCurPassword("");
              setNextPassword("");
              setPasswordStatus("Password updated cleanly.");
            }
          }}
          className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs"
        >
          <h2 className="font-serif text-lg font-semibold text-ink">
            Change Account Password
          </h2>
          <p className="text-ink-muted">
            Verified with scrypt salted hashing. Minimum 8 characters required.
          </p>
          <input
            type="password"
            required
            value={curPassword}
            onChange={(e) => setCurPassword(e.target.value)}
            placeholder="Current Password *"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
          />
          <input
            type="password"
            required
            minLength={8}
            value={nextPassword}
            onChange={(e) => setNextPassword(e.target.value)}
            placeholder="New Password (8+ characters) *"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
          />
          {passwordStatus && (
            <p className="font-medium text-burgundy">{passwordStatus}</p>
          )}
          <button
            type="submit"
            className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover"
          >
            Update Password
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
          <h2 className="font-serif text-lg font-semibold text-ink">
            Data Privacy, Export &amp; Account Deletion
          </h2>
          <p className="text-ink-muted">
            Export all bakery catalog, orders, customers, and POS invoices in JSON format (API secrets redacted), review{" "}
            <a href="/legal" target="_blank" rel="noreferrer" className="font-semibold text-burgundy underline">
              Privacy &amp; Terms
            </a>
            , or request account erasure.
          </p>
          {canManageBilling && (
            <a
              href="/api/shop/privacy"
              className="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 font-semibold text-ink hover:border-burgundy"
            >
              Download Full Bakery Data Archive (JSON)
            </a>
          )}
          {isOwner && (
            <div className="space-y-2 border-t border-border-subtle pt-3">
              <input
                value={deletionReason}
                onChange={(e) => setDeletionReason(e.target.value)}
                placeholder="Reason for bakery account deletion request"
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
              <button
                type="button"
                onClick={async () => {
                  setPrivacyStatus(null);
                  const r = await fetch("/api/shop/privacy", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ reason: deletionReason }),
                  });
                  const d = (await r.json()) as { error?: string };
                  setPrivacyStatus(
                    r.ok
                      ? "Deletion request submitted for Super Admin verification."
                      : d.error || "Failed to submit deletion request."
                  );
                  setDeletionReason("");
                }}
                className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 font-semibold text-rose-800 hover:bg-rose-100"
              >
                Submit Account Deletion Request
              </button>
              {privacyStatus && (
                <p className="font-medium text-burgundy">{privacyStatus}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 7. Live Server Environment Status */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
        <h2 className="font-serif text-lg font-semibold text-ink">
          Server Environment &amp; External Integrations
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Secrets live strictly in server-side environment variables (never
          exposed in frontend bundles).
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {integrationCards.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.name}
                className="flex items-start justify-between gap-3 rounded-xl border border-border-subtle bg-canvas p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-burgundy-soft text-burgundy">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {item.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                      {item.envHint}
                    </p>
                  </div>
                </div>
                <Badge variant={item.configured ? "success" : "warning"}>
                  {item.statusText}
                </Badge>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
