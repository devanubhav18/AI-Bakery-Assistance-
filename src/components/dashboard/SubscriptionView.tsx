"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  Coins,
  CreditCard,
  Crown,
  Download,
  Edit3,
  Gift,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { StatCard } from "@/components/ui/StatCard";
import { formatCurrency, formatDateTimeIN } from "@/lib/currency";
import type {
  MembershipEntitlementView,
  MembershipTransactionView,
  SaasAdminSubscriptionRow,
  SaasCouponView,
  SaasNotificationLogView,
  SaasNotificationTemplateView,
  SaasPlanPriceHistoryView,
  SaasPlanView,
  SaasPlatformPolicyView,
  SaasSubscriptionAuditView,
  Shop,
  UserRole,
} from "@/types/database";

interface SubscriptionViewProps {
  shop: Shop;
  userRole: UserRole;
  canManagePlatform: boolean;
  entitlement: MembershipEntitlementView | null;
  transactions: MembershipTransactionView[];
  saasPlans: SaasPlanView[];
  saasPolicy: SaasPlatformPolicyView | null;
  saasNotifications: SaasNotificationLogView[];
  gatewayStatus: {
    razorpayConfigured?: boolean;
    razorpayMissingVars?: string[];
    stripeConfigured?: boolean;
  } | null;
  onRefreshDashboard: () => Promise<void>;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

async function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      resolve(Boolean(window.Razorpay));
      return;
    }
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export function SubscriptionView({
  shop,
  userRole,
  canManagePlatform,
  entitlement,
  transactions,
  saasPlans,
  saasPolicy,
  saasNotifications,
  gatewayStatus,
  onRefreshDashboard,
}: SubscriptionViewProps) {
  const isOwner = userRole === "OWNER";

  const [activeTab, setActiveTab] = useState<"pricing" | "my-plan" | "admin">(
    "pricing"
  );
  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Selected checkout plan & coupon state
  const [checkoutPlan, setCheckoutPlan] = useState<SaasPlanView | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
  } | null>(null);
  const [couponErr, setCouponErr] = useState<string | null>(null);
  const [usageCounts, setUsageCounts] = useState<{
    products: number;
    staff: number;
    monthlyOrders: number;
  }>({ products: 0, staff: 0, monthlyOrders: 0 });
  const [auditLogs, setAuditLogs] = useState<SaasSubscriptionAuditView[]>([]);

  // Super Admin console state
  const [adminLoaded, setAdminLoaded] = useState(false);
  const [adminSearch, setAdminSearch] = useState("");
  const [adminStats, setAdminStats] = useState<Record<string, number>>({});
  const [adminSubs, setAdminSubs] = useState<SaasAdminSubscriptionRow[]>([]);
  const [adminAllPlans, setAdminAllPlans] = useState<SaasPlanView[]>([]);
  const [adminCoupons, setAdminCoupons] = useState<SaasCouponView[]>([]);
  const [adminTxs, setAdminTxs] = useState<MembershipTransactionView[]>([]);
  const [adminAudits, setAdminAudits] = useState<SaasSubscriptionAuditView[]>([]);
  const [adminPriceHist, setAdminPriceHist] = useState<SaasPlanPriceHistoryView[]>([]);
  const [adminTemplates, setAdminTemplates] = useState<
    SaasNotificationTemplateView[]
  >([]);
  const [sysHealth, setSysHealth] = useState<{
    application?: string;
    database?: string;
    dbLatencyMs?: number;
    whatsapp?: { configuredInEnv: boolean; connectedTenants: number; tenantsWithErrors: number };
    instagram?: { configuredInEnv: boolean; connectedTenants: number; tenantsWithErrors: number };
    ai?: { configured: boolean; lastTestStatus: string; errors24h: number };
    paymentGateway?: { razorpayConfigured: boolean; stripeConfigured: boolean; failedTransactions: number };
    webhooksErrors24h?: number;
  } | null>(null);
  const [sysBackups, setSysBackups] = useState<
    {
      id: string;
      filename: string;
      checksumSha256: string;
      sizeBytes: number;
      isEncrypted: boolean;
      status: string;
      restoreTestedAt?: string;
      restoreTestStatus?: string;
      restoreTestNote?: string;
      createdAt: string;
    }[]
  >([]);
  const [sysEvents, setSysEvents] = useState<
    { id: string; level: string; category: string; summary: string; createdAt: string }[]
  >([]);
  const [sysDeletions, setSysDeletions] = useState<
    { id: string; shopName: string; requestedByEmail: string; reason?: string; status: string; createdAt: string }[]
  >([]);
  const [sysLegalDocs, setSysLegalDocs] = useState<
    { id: string; slug: string; title: string; content: string }[]
  >([]);
  const [securitySummary, setSecuritySummary] = useState<{
    failedLogins24h: number;
    rateLimited24h: number;
    suspiciousUploads24h: number;
    unauthorizedProbes24h: number;
    webhookWarnings24h: number;
  } | null>(null);
  const [activeUsers, setActiveUsers] = useState<
    {
      id: string;
      fullName: string;
      role: string;
      shopId: string;
      isPlatformAdmin: boolean;
      tokenVersion: number;
      updatedAt: string;
    }[]
  >([]);
  const [adminPolicyDraft, setAdminPolicyDraft] =
    useState<SaasPlatformPolicyView | null>(saasPolicy);
  const [editingPlan, setEditingPlan] = useState<SaasPlanView | null>(null);
  const [newPlanModalOpen, setNewPlanModalOpen] = useState(false);
  const [newPlanCode, setNewPlanCode] = useState("");
  const [newPlanName, setNewPlanName] = useState("");
  const [newPlanPrice, setNewPlanPrice] = useState("");
  const [newPlanDays, setNewPlanDays] = useState("30");

  // New coupon form
  const [cCode, setCCode] = useState("");
  const [cType, setCType] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [cVal, setCVal] = useState("15");
  const [cMaxDisc, setCMaxDisc] = useState("");
  const [cMinPurch, setCMinPurch] = useState("0");
  const [cFirstOnly, setCFirstOnly] = useState(false);
  const [cEligiblePlans, setCEligiblePlans] = useState("");
  const [cExpiresAt, setCExpiresAt] = useState("");

  // Super Admin bakery manual control modal
  const [manageBakeryTarget, setManageBakeryTarget] =
    useState<SaasAdminSubscriptionRow | null>(null);
  const [mAction, setMAction] = useState<
    | "ASSIGN_PLAN"
    | "EXTEND_EXPIRY"
    | "GRANT_TRIAL"
    | "REVOKE_TRIAL"
    | "SUSPEND"
    | "REACTIVATE"
    | "CANCEL"
    | "APPLY_SPECIAL_PRICE"
  >("ASSIGN_PLAN");
  const [mPlanCode, setMPlanCode] = useState("MONTHLY");
  const [mExtraDays, setMExtraDays] = useState("30");
  const [mSpecialPrice, setMSpecialPrice] = useState("");
  const [mReason, setMReason] = useState("");

  const loadMySubscriptionDetails = useCallback(async () => {
    try {
      const res = await fetch("/api/saas/subscription", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        usageCounts?: { products: number; staff: number; monthlyOrders: number };
        auditLogs?: SaasSubscriptionAuditView[];
      };
      if (data.usageCounts) setUsageCounts(data.usageCounts);
      if (data.auditLogs) setAuditLogs(data.auditLogs);
    } catch {
      // ignore
    }
  }, []);

  const loadAdminConsole = useCallback(async (q = "") => {
    if (!canManagePlatform) return;
    try {
      const [adminRes, plansRes, couponsRes, sysRes] = await Promise.all([
        fetch(`/api/saas/admin?q=${encodeURIComponent(q)}`, { cache: "no-store" }),
        fetch("/api/saas/plans?all=true", { cache: "no-store" }),
        fetch("/api/saas/coupons", { cache: "no-store" }),
        fetch("/api/saas/system", { cache: "no-store" }),
      ]);
      if (adminRes.ok) {
        const d = (await adminRes.json()) as {
          stats?: Record<string, number>;
          subscriptions?: SaasAdminSubscriptionRow[];
          transactions?: MembershipTransactionView[];
          auditLogs?: SaasSubscriptionAuditView[];
          priceHistory?: SaasPlanPriceHistoryView[];
          policy?: SaasPlatformPolicyView;
          templates?: SaasNotificationTemplateView[];
        };
        if (d.stats) setAdminStats(d.stats);
        if (d.subscriptions) setAdminSubs(d.subscriptions);
        if (d.transactions) setAdminTxs(d.transactions);
        if (d.auditLogs) setAdminAudits(d.auditLogs);
        if (d.priceHistory) setAdminPriceHist(d.priceHistory);
        if (d.policy) setAdminPolicyDraft(d.policy);
        if (d.templates) setAdminTemplates(d.templates);
      }
      if (plansRes.ok) {
        const pd = (await plansRes.json()) as { plans?: SaasPlanView[] };
        if (pd.plans) setAdminAllPlans(pd.plans);
      }
      if (couponsRes.ok) {
        const cd = (await couponsRes.json()) as { coupons?: SaasCouponView[] };
        if (cd.coupons) setAdminCoupons(cd.coupons);
      }
      if (sysRes.ok) {
        const sd = (await sysRes.json()) as {
          health?: typeof sysHealth;
          securitySummary?: typeof securitySummary;
          activeUsers?: typeof activeUsers;
          backups?: typeof sysBackups;
          events?: typeof sysEvents;
          deletionRequests?: typeof sysDeletions;
          legalDocs?: typeof sysLegalDocs;
        };
        if (sd.health) setSysHealth(sd.health);
        if (sd.securitySummary) setSecuritySummary(sd.securitySummary);
        if (sd.activeUsers) setActiveUsers(sd.activeUsers);
        if (sd.backups) setSysBackups(sd.backups);
        if (sd.events) setSysEvents(sd.events);
        if (sd.deletionRequests) setSysDeletions(sd.deletionRequests);
        if (sd.legalDocs) setSysLegalDocs(sd.legalDocs);
      }
      setAdminLoaded(true);
    } catch {
      // ignore
    }
  }, [canManagePlatform]);

  const handleOpenAdminTab = () => {
    setActiveTab("admin");
    if (!adminLoaded) {
      void loadAdminConsole(adminSearch);
    }
  };

  // Start 3-Day Free Trial
  const handleStartFreeTrial = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/saas/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START_FREE_TRIAL" }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Unable to activate Free Trial." });
        return;
      }
      await onRefreshDashboard();
      await loadMySubscriptionDetails();
      setBanner({
        type: "success",
        text: "3-Day Free Trial activated! Automatically expires after 72 hours with zero auto-charge.",
      });
    } finally {
      setBusy(false);
    }
  };

  // Validate coupon against backend
  const handleApplyCoupon = async () => {
    if (!checkoutPlan || !couponInput.trim()) return;
    setCouponErr(null);
    const amount = checkoutPlan.effectivePriceInr ?? 0;
    const res = await fetch("/api/saas/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "VALIDATE",
        code: couponInput.trim(),
        planCode: checkoutPlan.code,
        purchaseAmountInr: amount,
      }),
    });
    const data = (await res.json()) as {
      valid?: boolean;
      discountAmount?: number;
      coupon?: { code: string };
      error?: string;
    };
    if (!res.ok || !data.valid || !data.coupon) {
      setAppliedCoupon(null);
      setCouponErr(data.error || "Invalid coupon code.");
      return;
    }
    setAppliedCoupon({
      code: data.coupon.code,
      discountAmount: data.discountAmount ?? 0,
    });
  };

  // Checkout via backend Razorpay / Stripe
  const handleProceedPayment = async (plan: SaasPlanView, isRenewal = false) => {
    if (plan.code === "FREE_TRIAL") {
      await handleStartFreeTrial();
      return;
    }
    if (plan.effectivePriceInr === null || plan.effectivePriceInr <= 0) {
      setBanner({
        type: "error",
        text: `Plan "${plan.name}" has no price configured by Super Admin yet.`,
      });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/saas/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_ORDER",
          planCode: plan.code,
          couponCode: appliedCoupon?.code,
          isRenewal,
          idempotencyKey: `sub_${shop.id}_${plan.code}_${Date.now()}`,
        }),
      });
      const data = (await res.json()) as {
        gateway?: "RAZORPAY" | "STRIPE";
        configured?: boolean;
        missingVars?: string[];
        keyId?: string;
        orderId?: string;
        transactionId?: string;
        amount?: number;
        amountPaise?: number;
        planName?: string;
        checkoutUrl?: string;
        paid?: boolean;
        scheduledAtCycleEnd?: boolean;
        error?: string;
      };

      if (data.scheduledAtCycleEnd) {
        await onRefreshDashboard();
        setCheckoutPlan(null);
        setBanner({
          type: "success",
          text: `Plan switch to ${plan.name} scheduled cleanly for the end of your current cycle.`,
        });
        return;
      }

      if (data.paid) {
        await onRefreshDashboard();
        await loadMySubscriptionDetails();
        setCheckoutPlan(null);
        setBanner({
          type: "success",
          text: `Activated ${plan.name} (net payable ₹0 after verified credit/coupon).`,
        });
        return;
      }

      if (!res.ok) {
        setBanner({
          type: "error",
          text:
            data.error ||
            "Payment gateway credentials missing or checkout creation failed.",
        });
        return;
      }

      if (data.gateway === "STRIPE" && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }

      if (data.gateway === "RAZORPAY" && data.orderId && data.keyId) {
        const loaded = await loadRazorpayCheckoutScript();
        if (!loaded || !window.Razorpay) {
          setBanner({
            type: "error",
            text: "Unable to load Razorpay Checkout script (check network/ad-blocker).",
          });
          return;
        }
        const rzp = new window.Razorpay({
          key: data.keyId,
          amount: data.amountPaise,
          currency: "INR",
          name: saasPolicy?.companyName || "AI Bakery Assistant Pro",
          description: `${data.planName || plan.name} — ${shop.name}`,
          order_id: data.orderId,
          prefill: {
            name: shop.name,
            email: shop.billingEmail || shop.email,
            contact: shop.phone || "",
          },
          handler: async (resp: {
            razorpay_order_id?: string;
            razorpay_payment_id?: string;
            razorpay_signature?: string;
          }) => {
            const vRes = await fetch("/api/saas/subscription", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "VERIFY_RAZORPAY",
                transactionId: data.transactionId,
                gatewayOrderId: resp.razorpay_order_id,
                gatewayPaymentId: resp.razorpay_payment_id,
                gatewaySignature: resp.razorpay_signature,
              }),
            });
            const vData = (await vRes.json()) as {
              verified?: boolean;
              error?: string;
            };
            await onRefreshDashboard();
            await loadMySubscriptionDetails();
            if (!vRes.ok || !vData.verified) {
              setBanner({
                type: "error",
                text: vData.error || "Payment signature verification failed.",
              });
            } else {
              setCheckoutPlan(null);
              setAppliedCoupon(null);
              setCouponInput("");
              setBanner({
                type: "success",
                text: `Payment verified! ${plan.name} subscription activated.`,
              });
            }
          },
          theme: { color: "#7B1E3A" },
        });
        rzp.open();
      }
    } finally {
      setBusy(false);
    }
  };

  // Group main plans vs optional enabled plans cleanly for bakery pricing display
  const mainPricingPlans = useMemo(() => {
    return saasPlans.filter((p) => !p.isArchived && (p.isEnabled || canManagePlatform));
  }, [saasPlans, canManagePlatform]);

  const unreadNotifs = useMemo(
    () => saasNotifications.filter((n) => !n.isRead).length,
    [saasNotifications]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="SaaS Subscription, Billing & Plans"
        subtitle="Manage your 3-day free trial, INR billing cycle, feature entitlements, payment receipts, and Super Admin governance."
        actions={
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border-subtle bg-surface p-1">
            <button
              type="button"
              onClick={() => setActiveTab("pricing")}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "pricing"
                  ? "bg-burgundy text-white"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Pricing & Plans
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("my-plan");
                void loadMySubscriptionDetails();
              }}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "my-plan"
                  ? "bg-burgundy text-white"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              My Subscription
              {unreadNotifs > 0 && (
                <span className="rounded-full bg-gold px-1.5 text-[10px] text-ink">
                  {unreadNotifs}
                </span>
              )}
            </button>
            {canManagePlatform && (
              <button
                type="button"
                onClick={handleOpenAdminTab}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === "admin"
                    ? "bg-burgundy text-white"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Crown className="h-3.5 w-3.5" />
                Super Admin Console
              </button>
            )}
          </div>
        }
      />

      {banner && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-medium ${
            banner.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : banner.type === "error"
                ? "border-rose-300 bg-rose-50 text-rose-900"
                : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Trial / Grace / Expiry Status Banner */}
      {entitlement && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4 text-xs shadow-xs">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-serif text-base font-semibold text-ink">
                Current Plan: {entitlement.planName}
              </span>
              <Badge
                variant={
                  entitlement.membershipStatus === "ACTIVE"
                    ? "success"
                    : entitlement.membershipStatus === "TRIALING"
                      ? "gold"
                      : entitlement.membershipStatus === "PAST_DUE_GRACE"
                        ? "warning"
                        : "danger"
                }
              >
                {entitlement.membershipStatus}
              </Badge>
              {entitlement.isTrialing && (
                <Badge variant="burgundy">
                  {entitlement.trialHoursRemaining ?? 0}h left in 3-day trial
                </Badge>
              )}
              {typeof shop.lockedPriceInr === "number" &&
                entitlement.membershipStatus === "ACTIVE" && (
                  <Badge variant="neutral">
                    Locked Rate: {formatCurrency(shop.lockedPriceInr, "INR")}
                  </Badge>
                )}
            </div>
            <p className="text-ink-muted">
              {entitlement.reason ||
                (entitlement.expiresAt
                  ? `Valid through ${formatDateTimeIN(entitlement.expiresAt, shop.timezone)}`
                  : "Activate your 3-day Free Trial or choose a plan configured by Super Admin.")}
            </p>
          </div>
          {isOwner &&
            entitlement.trialEligible &&
            entitlement.membershipStatus === "PENDING_PAYMENT" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartFreeTrial()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
              >
                <Gift className="h-4 w-4" />
                Activate 3-Day Free Trial (₹0)
              </button>
            )}
        </div>
      )}

      {/* TAB 1: SUBSCRIPTION PRICING PAGE */}
      {activeTab === "pricing" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 text-center shadow-xs">
            <h2 className="font-serif text-2xl font-bold text-ink">
              {saasPolicy?.pricingPageTitle || "Bakery SaaS Membership Plans"}
            </h2>
            <p className="mx-auto mt-1 max-w-2xl text-xs text-ink-muted">
              {saasPolicy?.pricingPageSubtitle ||
                "Transparent INR billing controlled dynamically by Super Admin. Every bakery starts with a 3-day free trial option."}
            </p>
            {!gatewayStatus?.razorpayConfigured && (
              <div className="mx-auto mt-3 inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Live Razorpay keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) not yet set in `.env` — online paid checkout will honestly report gateway configuration required. Free Trial works immediately.
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mainPricingPlans.map((plan) => {
              const isCurrent =
                (shop.activePlanCode || shop.planTier) === plan.code &&
                (entitlement?.membershipStatus === "ACTIVE" ||
                  entitlement?.membershipStatus === "TRIALING");
              const isTrial = plan.code === "FREE_TRIAL";
              const unpriced =
                !isTrial &&
                (plan.effectivePriceInr === null || plan.effectivePriceInr <= 0);

              return (
                <div
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs transition ${
                    plan.isPopular
                      ? "border-burgundy bg-burgundy-soft/30"
                      : "border-border-subtle bg-surface"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <h3 className="font-serif text-lg font-bold text-ink">
                        {plan.name}
                      </h3>
                      <div className="flex flex-wrap gap-1">
                        {plan.isPopular && <Badge variant="burgundy">Popular</Badge>}
                        {!plan.isEnabled && (
                          <Badge variant="warning">Hidden (Admin Draft)</Badge>
                        )}
                        {plan.savingsVsMonthlyPercent && (
                          <Badge variant="success">
                            Save {plan.savingsVsMonthlyPercent}%
                          </Badge>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-ink-muted">
                      {plan.tagline || plan.description}
                    </p>

                    <div className="border-y border-border-subtle py-3">
                      {unpriced ? (
                        <div>
                          <p className="font-serif text-xl font-bold text-amber-800">
                            Price Pending Admin Setup
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Duration: {plan.durationDays} days · Super Admin sets price in Admin Console
                          </p>
                        </div>
                      ) : (
                        <div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-serif text-3xl font-bold text-burgundy">
                              {formatCurrency(plan.effectivePriceInr ?? 0, "INR")}
                            </span>
                            {plan.priceInr !== null &&
                              plan.effectivePriceInr !== null &&
                              plan.effectivePriceInr < plan.priceInr && (
                                <span className="text-xs text-ink-muted line-through">
                                  {formatCurrency(plan.priceInr, "INR")}
                                </span>
                              )}
                            <span className="text-xs text-ink-muted">
                              / {plan.isLifetime ? "One-time" : `${plan.durationDays} days`}
                            </span>
                          </div>
                          {plan.savingsVsMonthlyInr && (
                            <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                              Save {formatCurrency(plan.savingsVsMonthlyInr, "INR")} vs monthly billing
                            </p>
                          )}
                          <p className="mt-0.5 text-[10px] text-ink-muted">
                            Effective: {plan.effectiveFrom.slice(0, 10)}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-ink">Included Highlights</p>
                      <ul className="space-y-1 text-[11px] text-ink-muted">
                        <li className="flex items-center gap-1.5">
                          <Check className="h-3 w-3 text-emerald-600" />
                          Up to{" "}
                          {plan.limits.maxProducts < 0
                            ? "Unlimited"
                            : plan.limits.maxProducts}{" "}
                          products ·{" "}
                          {plan.limits.maxStaffUsers < 0
                            ? "Unlimited"
                            : plan.limits.maxStaffUsers}{" "}
                          staff users
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Check className="h-3 w-3 text-emerald-600" />
                          {plan.features.aiAssistant
                            ? `${plan.limits.maxMonthlyAiMessages.toLocaleString("en-IN")} AI msgs & ${plan.limits.maxMonthlyAiTokens.toLocaleString("en-IN")} tokens/mo`
                            : "Manual WhatsApp & Instagram inbox (No AI)"}
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Check className="h-3 w-3 text-emerald-600" />
                          {plan.features.posBilling
                            ? "POS Billing, GST Invoices & Universal Printers"
                            : "Standard Website & Order Tools"}
                        </li>
                        {plan.features.byokAllowed && (
                          <li className="flex items-center gap-1.5">
                            <Check className="h-3 w-3 text-emerald-600" />
                            Bring Your Own AI Key (BYOK) Unlocked
                          </li>
                        )}
                      </ul>
                      {plan.isLifetime && plan.lifetimeScopeNote && (
                        <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[10px] text-amber-900">
                          {plan.lifetimeScopeNote}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-2">
                    {isCurrent ? (
                      <Badge variant="success">Active Current Plan</Badge>
                    ) : isTrial ? (
                      <button
                        type="button"
                        disabled={!isOwner || busy || !entitlement?.trialEligible}
                        onClick={() => void handleStartFreeTrial()}
                        className="w-full rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
                      >
                        {entitlement?.trialEligible
                          ? "Start 3-Day Free Trial (₹0)"
                          : "Trial Already Used / Ineligible"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOwner || unpriced || !plan.isEnabled || busy}
                        onClick={() => {
                          setCheckoutPlan(plan);
                          setAppliedCoupon(null);
                          setCouponErr(null);
                        }}
                        className="w-full rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
                      >
                        {unpriced
                          ? "Awaiting Admin Pricing"
                          : !isOwner
                            ? "Owner Only"
                            : "Choose Plan"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: MY SUBSCRIPTION, LIMITS, NOTIFICATIONS & SAAS INVOICES */}
      {activeTab === "my-plan" && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Active Subscription Summary */}
            <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Subscription Details
                </h3>
                <Badge variant="burgundy">
                  {entitlement?.membershipStatus || shop.membershipStatus}
                </Badge>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">Plan & Cycle</p>
                  <p className="mt-0.5 font-semibold text-ink">
                    {entitlement?.planName || shop.planTier}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">Agreed Locked Rate</p>
                  <p className="mt-0.5 font-semibold text-burgundy">
                    {shop.lockedPriceInr !== undefined
                      ? formatCurrency(shop.lockedPriceInr, "INR")
                      : "N/A"}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">Start / Purchase Date</p>
                  <p className="mt-0.5 font-semibold text-ink">
                    {shop.membershipPaidAt?.slice(0, 10) ||
                      shop.trialStartedAt?.slice(0, 10) ||
                      "Not started"}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">Expiry / Next Renewal</p>
                  <p className="mt-0.5 font-semibold text-ink">
                    {entitlement?.expiresAt?.slice(0, 10) || "None"}
                  </p>
                </div>
              </div>

              {isOwner && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab("pricing")}
                    className="rounded-xl bg-burgundy px-3.5 py-2 font-semibold text-white hover:bg-burgundy-hover"
                  >
                    Upgrade / Switch Plan
                  </button>
                  {shop.activePlanCode &&
                    shop.activePlanCode !== "FREE_TRIAL" &&
                    saasPlans.find((p) => p.code === shop.activePlanCode) && (
                      <button
                        type="button"
                        onClick={() => {
                          const p = saasPlans.find(
                            (x) => x.code === shop.activePlanCode
                          );
                          if (p) void handleProceedPayment(p, true);
                        }}
                        className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 font-semibold text-ink hover:border-burgundy"
                      >
                        Renew Manually
                      </button>
                    )}
                  {entitlement?.membershipStatus === "ACTIVE" && (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await fetch("/api/saas/subscription", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            action: "TOGGLE_AUTO_RENEW",
                            autoRenewEnabled: !shop.autoRenewEnabled,
                          }),
                        });
                        if (r.ok) await onRefreshDashboard();
                      }}
                      className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 font-semibold text-ink"
                    >
                      Auto-Renew Mandate:{" "}
                      {shop.autoRenewEnabled ? "AUTHORIZED" : "MANUAL ONLY"}
                    </button>
                  )}
                  {(entitlement?.membershipStatus === "ACTIVE" ||
                    entitlement?.membershipStatus === "TRIALING") && (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await fetch("/api/saas/subscription", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "CANCEL" }),
                        });
                        if (r.ok) {
                          await onRefreshDashboard();
                          setBanner({
                            type: "info",
                            text: "Subscription cancelled. Business data remains safely preserved.",
                          });
                        }
                      }}
                      className="ml-auto rounded-xl border border-rose-200 px-3 py-2 font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Cancel Subscription
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Live Quotas & Notifications */}
            <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Usage & Entitlement Quotas
                </h3>
                {unreadNotifs > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/saas/subscription", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "MARK_NOTIFICATIONS_READ" }),
                      });
                      await onRefreshDashboard();
                    }}
                    className="font-semibold text-burgundy underline"
                  >
                    Mark alerts read
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-canvas p-2.5">
                  <p className="text-ink-muted">Products</p>
                  <p className="mt-1 font-semibold text-ink">
                    {usageCounts.products} /{" "}
                    {(entitlement?.limits?.maxProducts ?? 250) < 0
                      ? "∞"
                      : entitlement?.limits?.maxProducts ?? 250}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-2.5">
                  <p className="text-ink-muted">Team Users</p>
                  <p className="mt-1 font-semibold text-ink">
                    {usageCounts.staff} /{" "}
                    {(entitlement?.limits?.maxStaffUsers ?? 10) < 0
                      ? "∞"
                      : entitlement?.limits?.maxStaffUsers ?? 10}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-2.5">
                  <p className="text-ink-muted">Orders / Mo</p>
                  <p className="mt-1 font-semibold text-ink">
                    {usageCounts.monthlyOrders} /{" "}
                    {(entitlement?.limits?.maxMonthlyOrders ?? 1500) < 0
                      ? "∞"
                      : entitlement?.limits?.maxMonthlyOrders ?? 1500}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 font-semibold text-ink">
                  <Bell className="h-3.5 w-3.5 text-burgundy" />
                  Billing & Trial Alerts ({saasNotifications.length})
                </p>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {saasNotifications.length === 0 ? (
                    <p className="text-ink-muted">No subscription alerts yet.</p>
                  ) : (
                    saasNotifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-lg border px-3 py-2 ${
                          n.isRead
                            ? "border-border-subtle bg-canvas"
                            : "border-burgundy/40 bg-burgundy-soft/30"
                        }`}
                      >
                        <p className="font-semibold text-ink">{n.title}</p>
                        <p className="text-[11px] text-ink-muted">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* SaaS Subscription Payment History & Downloadable Invoices */}
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <h3 className="font-serif text-lg font-semibold text-ink">
              SaaS Payment History & Tax Invoices ({transactions.length})
            </h3>
            <p className="text-xs text-ink-muted">
              Platform subscription invoices are maintained strictly separate from customer bakery cake/POS invoices.
            </p>
            {transactions.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon={CreditCard}
                  title="No SaaS subscription transactions yet"
                  description="Your completed, pending, failed, and refunded subscription payments appear here."
                />
              </div>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                {transactions.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-ink">
                          {t.planNameSnapshot || t.planTier}
                        </span>
                        <Badge
                          variant={
                            t.status === "PAID"
                              ? "success"
                              : t.status === "FAILED" || t.status === "REFUNDED"
                                ? "danger"
                                : "gold"
                          }
                        >
                          {t.status}
                        </Badge>
                        {t.invoiceNumber && (
                          <Badge variant="neutral">{t.invoiceNumber}</Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-ink-muted">
                        {formatDateTimeIN(t.createdAt, shop.timezone)} · Gateway:{" "}
                        {t.gateway || t.paymentMethod}
                        {t.couponCode ? ` · Coupon: ${t.couponCode}` : ""}
                        {t.failureReason ? ` · Error: ${t.failureReason}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-base font-bold text-ink">
                        {formatCurrency(t.amount, t.currency)}
                      </span>
                      <a
                        href={`/api/saas/invoices/${t.id}?format=pdf`}
                        className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 font-semibold text-ink hover:border-burgundy"
                      >
                        <Download className="h-3.5 w-3.5 text-burgundy" />
                        Invoice PDF
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {auditLogs.length > 0 && (
            <div className="rounded-2xl border border-border-subtle bg-surface p-4 text-xs shadow-xs">
              <h4 className="font-serif text-base font-semibold text-ink">
                Subscription Lifecycle Log
              </h4>
              <div className="mt-2 space-y-1.5">
                {auditLogs.slice(0, 8).map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap justify-between gap-2 rounded-lg bg-canvas px-3 py-1.5"
                  >
                    <span className="font-semibold text-ink">
                      {a.action}: {a.reason}
                    </span>
                    <span className="text-ink-muted">
                      {a.createdAt.slice(0, 16).replace("T", " ")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SUPER ADMIN CONSOLE */}
      {activeTab === "admin" && canManagePlatform && (
        <div className="space-y-6">
          {/* Revenue & Tenant KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total SaaS Revenue"
              value={formatCurrency(adminStats.totalRevenueInr ?? 0, "INR")}
              hint={`${adminStats.successfulPayments ?? 0} paid · ${adminStats.failedPayments ?? 0} failed`}
              icon={Coins}
            />
            <StatCard
              label="Est. Monthly Recurring"
              value={formatCurrency(adminStats.mrrEstimateInr ?? 0, "INR")}
              hint={`Yearly: ${formatCurrency(adminStats.yearlyRevenueInr ?? 0, "INR")}`}
              icon={Calendar}
            />
            <StatCard
              label="Active / Trial Bakeries"
              value={`${adminStats.activeSubscriptions ?? 0} Active · ${adminStats.trialUsers ?? 0} Trial`}
              hint={`${adminStats.graceUsers ?? 0} grace · ${adminStats.expiredSubscriptions ?? 0} expired`}
              icon={ShieldCheck}
            />
            <StatCard
              label="Refunds & Upcoming Renewals"
              value={formatCurrency(adminStats.refundedAmountInr ?? 0, "INR")}
              hint={`${adminStats.upcomingRenewals7Days ?? 0} renewing in 7d`}
              icon={RefreshCw}
            />
          </div>

          {/* Super Admin Plan & Dynamic Price Manager */}
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Dynamic Plan & Price Manager
                </h3>
                <p className="text-xs text-ink-muted">
                  Edit prices, promos, durations, features, limits, or create new plans. Existing active subscriptions preserve their agreed locked price until renewal.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void loadAdminConsole(adminSearch)}
                  className="rounded-xl border border-border-subtle px-3 py-1.5 text-xs font-semibold text-ink"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setNewPlanModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Plan
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
              {adminAllPlans.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3.5"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-semibold text-ink">{p.name}</span>
                      <Badge variant={p.isEnabled ? "success" : "warning"}>
                        {p.isEnabled ? "Enabled" : "Disabled"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      Code: {p.code} · {p.durationDays} days
                    </p>
                    <p className="mt-1 font-serif text-base font-bold text-burgundy">
                      {p.priceInr === null
                        ? "Price Unset"
                        : formatCurrency(p.priceInr, "INR")}
                      {p.promoPriceInr !== null &&
                        ` (Promo: ${formatCurrency(p.promoPriceInr, "INR")})`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingPlan(p)}
                      className="inline-flex items-center gap-1 rounded-lg bg-burgundy px-2.5 py-1 font-semibold text-white"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit Price & Limits
                    </button>
                    {p.code !== "FREE_TRIAL" && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await fetch("/api/saas/plans", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              id: p.id,
                              isEnabled: !p.isEnabled,
                            }),
                          });
                          const d = (await r.json()) as { error?: string };
                          if (!r.ok) {
                            setBanner({ type: "error", text: d.error || "Cannot toggle plan." });
                          } else {
                            await loadAdminConsole(adminSearch);
                            await onRefreshDashboard();
                          }
                        }}
                        className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-semibold text-ink"
                      >
                        {p.isEnabled ? "Disable" : "Enable"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {adminPriceHist.length > 0 && (
              <div className="mt-4 rounded-xl border border-border-subtle bg-canvas p-3 text-xs">
                <p className="font-semibold text-ink">
                  Price Change History ({adminPriceHist.length})
                </p>
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto text-[11px]">
                  {adminPriceHist.map((h) => (
                    <div key={h.id} className="flex flex-wrap justify-between gap-2">
                      <span>
                        <strong>{h.planCode}</strong>:{" "}
                        {h.previousPriceInr ?? "Unset"} → {h.newPriceInr ?? "Unset"}{" "}
                        ({h.changedByName || "Admin"})
                      </span>
                      <span className="text-ink-muted">
                        Effective {h.effectiveAt.slice(0, 10)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* All Bakery Accounts & Manual Subscription Controls */}
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-semibold text-ink">
                All Bakery Subscriptions ({adminSubs.length})
              </h3>
              <div className="flex gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    value={adminSearch}
                    onChange={(e) => setAdminSearch(e.target.value)}
                    placeholder="Search bakery name/email"
                    className="rounded-xl border border-border-subtle bg-canvas py-1.5 pl-8 pr-3 text-ink"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadAdminConsole(adminSearch)}
                  className="rounded-xl bg-burgundy px-3 py-1.5 font-semibold text-white"
                >
                  Search
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {adminSubs.map((s) => (
                <div
                  key={s.shopId}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-ink">{s.shopName}</span>
                      <Badge variant={s.membershipStatus === "ACTIVE" ? "success" : "gold"}>
                        {s.membershipStatus}
                      </Badge>
                      <Badge variant="neutral">
                        {s.activePlanCode || s.planTier}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {s.email} · Locked:{" "}
                      {s.lockedPriceInr !== undefined
                        ? formatCurrency(s.lockedPriceInr, "INR")
                        : "Unset"}{" "}
                      · Products: {s.productsCount} · Staff: {s.staffCount} · Exp:{" "}
                      {s.membershipExpiresAt?.slice(0, 10) || "None"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setManageBakeryTarget(s);
                      setMPlanCode(s.activePlanCode || "MONTHLY");
                      setMSpecialPrice(
                        s.lockedPriceInr !== undefined ? String(s.lockedPriceInr) : ""
                      );
                    }}
                    className="rounded-xl bg-burgundy px-3 py-1.5 font-semibold text-white"
                  >
                    Manage Bakery
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* SaaS Coupons + Platform Policy + Notifications Grid */}
          <div className="grid gap-6 lg:grid-cols-2 text-xs">
            {/* Coupons */}
            <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <h3 className="font-serif text-base font-semibold text-ink">
                SaaS Discount & Referral Coupons ({adminCoupons.length})
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch("/api/saas/coupons", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      code: cCode,
                      discountType: cType,
                      discountValue: Number(cVal),
                      maxDiscountInr: cMaxDisc ? Number(cMaxDisc) : undefined,
                      minPurchaseInr: Number(cMinPurch) || 0,
                      firstPurchaseOnly: cFirstOnly,
                      eligiblePlanCsv: cEligiblePlans,
                      expiresAt: cExpiresAt || undefined,
                    }),
                  });
                  if (r.ok) {
                    setCCode("");
                    await loadAdminConsole(adminSearch);
                  }
                }}
                className="grid gap-2 sm:grid-cols-2"
              >
                <input
                  required
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value)}
                  placeholder="COUPON CODE (e.g. LAUNCH20)"
                  className="rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                />
                <div className="flex gap-1.5">
                  <select
                    value={cType}
                    onChange={(e) =>
                      setCType(e.target.value as "PERCENT" | "FIXED")
                    }
                    className="rounded-xl border border-border-subtle bg-canvas px-2 py-1.5 text-ink"
                  >
                    <option value="PERCENT">% Off</option>
                    <option value="FIXED">₹ Off</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={cVal}
                    onChange={(e) => setCVal(e.target.value)}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-ink"
                  />
                </div>
                <input
                  value={cEligiblePlans}
                  onChange={(e) => setCEligiblePlans(e.target.value)}
                  placeholder="Eligible plans (optional CSV: YEARLY,HALF_YEARLY)"
                  className="rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                />
                <input
                  type="number"
                  value={cMaxDisc}
                  onChange={(e) => setCMaxDisc(e.target.value)}
                  placeholder="Max discount ₹"
                  className="rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                />
                <input
                  type="number"
                  min={0}
                  value={cMinPurch}
                  onChange={(e) => setCMinPurch(e.target.value)}
                  placeholder="Min purchase ₹"
                  className="rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                />
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={cFirstOnly}
                    onChange={(e) => setCFirstOnly(e.target.checked)}
                    className="accent-burgundy"
                  />
                  First purchase only
                </label>
                <input
                  type="date"
                  value={cExpiresAt}
                  onChange={(e) => setCExpiresAt(e.target.value)}
                  className="rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
                >
                  Save Coupon
                </button>
              </form>

              <div className="space-y-1.5">
                {adminCoupons.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2"
                  >
                    <div>
                      <span className="font-semibold text-ink">{c.code}</span> ·{" "}
                      {c.discountType === "PERCENT"
                        ? `${c.discountValue}% off`
                        : formatCurrency(c.discountValue, "INR")}{" "}
                      (Used: {c.usedCount})
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(`/api/saas/coupons?id=${c.id}`, {
                          method: "DELETE",
                        });
                        await loadAdminConsole(adminSearch);
                      }}
                      className="text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Grace Period, Gateway & Pricing Copy Policy */}
            {adminPolicyDraft && (
              <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
                <h3 className="font-serif text-base font-semibold text-ink">
                  Grace Period, Proration & Gateway Policy
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-semibold">Company Name</span>
                    <input
                      value={adminPolicyDraft.companyName}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          companyName: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Active Gateway</span>
                    <select
                      value={adminPolicyDraft.activePaymentGateway}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          activePaymentGateway: e.target.value as
                            | "RAZORPAY"
                            | "STRIPE",
                        })
                      }
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                    >
                      <option value="RAZORPAY">Razorpay (Indian UPI/Cards/NetBanking)</option>
                      <option value="STRIPE">Stripe Checkout</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Grace Period (Days)</span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={adminPolicyDraft.graceDays}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          graceDays: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Upgrade/Switch Policy</span>
                    <select
                      value={adminPolicyDraft.prorationPolicy}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          prorationPolicy: e.target.value as
                            | "CREDIT_PRORATION"
                            | "IMMEDIATE_FULL"
                            | "END_OF_CYCLE",
                        })
                      }
                      className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                    >
                      <option value="CREDIT_PRORATION">Pro-Rata Credit Discount</option>
                      <option value="IMMEDIATE_FULL">Immediate Full Price</option>
                      <option value="END_OF_CYCLE">Switch at Cycle End</option>
                    </select>
                  </label>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={adminPolicyDraft.gracePauseAi}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          gracePauseAi: e.target.checked,
                        })
                      }
                    />
                    Pause AI during grace
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={adminPolicyDraft.graceAllowPos}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          graceAllowPos: e.target.checked,
                        })
                      }
                    />
                    Keep POS open in grace
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={adminPolicyDraft.graceAllowNewOrders}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          graceAllowNewOrders: e.target.checked,
                        })
                      }
                    />
                    Accept orders in grace
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={adminPolicyDraft.gracePauseChannels}
                      onChange={(e) =>
                        setAdminPolicyDraft({
                          ...adminPolicyDraft,
                          gracePauseChannels: e.target.checked,
                        })
                      }
                    />
                    Pause WA/IG channels in grace
                  </label>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await fetch("/api/saas/admin", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ policy: adminPolicyDraft }),
                    });
                    if (r.ok) {
                      await onRefreshDashboard();
                      setBanner({
                        type: "success",
                        text: "Platform grace, gateway & pricing policy saved.",
                      });
                    }
                  }}
                  className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
                >
                  Save Platform Policy
                </button>
              </div>
            )}
          </div>

          {/* All SaaS Transactions + Refund Controls + Admin Audit Log */}
          <div className="grid gap-6 lg:grid-cols-2 text-xs">
            <div className="space-y-2 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <h3 className="font-serif text-base font-semibold text-ink">
                All Platform Payments & Refunds ({adminTxs.length})
              </h3>
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {adminTxs.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas p-2.5"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        {t.planNameSnapshot || t.planTier} ·{" "}
                        {formatCurrency(t.amount, t.currency)} ({t.status})
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Shop: {t.shopId} · {t.invoiceNumber || t.id}
                      </p>
                    </div>
                    {t.status === "PAID" && t.amount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await fetch("/api/saas/admin", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "REFUND_TRANSACTION",
                              transactionId: t.id,
                              refundAmountInr: t.amount,
                              reason: "Admin refund issued from dashboard",
                            }),
                          });
                          const d = (await r.json()) as { error?: string };
                          if (!r.ok) {
                            setBanner({ type: "error", text: d.error || "Refund failed." });
                          } else {
                            await loadAdminConsole(adminSearch);
                          }
                        }}
                        className="rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700"
                      >
                        Issue Refund
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <h3 className="font-serif text-base font-semibold text-ink">
                Super Admin Subscription Audit Log ({adminAudits.length})
              </h3>
              <div className="max-h-72 space-y-1.5 overflow-y-auto">
                {adminAudits.map((a) => (
                  <div key={a.id} className="rounded-lg bg-canvas px-3 py-2">
                    <p className="font-semibold text-ink">
                      {a.action} · {a.shopId} ({a.actorName || "Admin"})
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {a.previousValue} → {a.newValue} ({a.reason})
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Notification Templates Editor */}
          {adminTemplates.length > 0 && (
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs text-xs">
              <h3 className="font-serif text-base font-semibold text-ink">
                Subscription & Trial Notification Templates ({adminTemplates.length})
              </h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {adminTemplates.map((tmpl) => (
                  <div
                    key={tmpl.id}
                    className="space-y-1.5 rounded-xl border border-border-subtle bg-canvas p-3"
                  >
                    <p className="font-semibold text-burgundy">{tmpl.eventKey}</p>
                    <input
                      value={tmpl.title}
                      onChange={(e) =>
                        setAdminTemplates((prev) =>
                          prev.map((x) =>
                            x.id === tmpl.id ? { ...x, title: e.target.value } : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1"
                    />
                    <textarea
                      rows={2}
                      value={tmpl.body}
                      onChange={(e) =>
                        setAdminTemplates((prev) =>
                          prev.map((x) =>
                            x.id === tmpl.id ? { ...x, body: e.target.value } : x
                          )
                        )
                      }
                      className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch("/api/saas/admin", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ template: tmpl }),
                        });
                        setBanner({
                          type: "success",
                          text: `Saved template ${tmpl.eventKey}`,
                        });
                      }}
                      className="rounded-lg bg-burgundy px-2.5 py-1 font-semibold text-white"
                    >
                      Save Template
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Phase 9: System Health, Database Backups, Isolated Restore & Legal Governance */}
          {sysHealth && (
            <div className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-ink">
                    System Health, Backups &amp; Production Operations
                  </h3>
                  <p className="text-ink-muted">
                    Honest live connectivity, redacted error monitoring, encrypted snapshot backups, and isolated restore verification.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await fetch("/api/saas/system", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "CREATE_BACKUP",
                        notes: "Super Admin dashboard snapshot",
                      }),
                    });
                    const d = (await r.json()) as { error?: string };
                    await loadAdminConsole(adminSearch);
                    setBanner(
                      r.ok
                        ? { type: "success", text: "Database backup created & SHA-256 verified." }
                        : { type: "error", text: d.error || "Backup failed." }
                    );
                  }}
                  className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover"
                >
                  Create Database Backup Now
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">App &amp; Database</p>
                  <p className="mt-1 font-semibold text-ink">
                    {sysHealth.application} / {sysHealth.database} ({sysHealth.dbLatencyMs}ms)
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">Payment Gateways</p>
                  <p className="mt-1 font-semibold text-ink">
                    Razorpay: {sysHealth.paymentGateway?.razorpayConfigured ? "Configured" : "Not Configured"} · Failed: {sysHealth.paymentGateway?.failedTransactions ?? 0}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">WhatsApp &amp; Instagram</p>
                  <p className="mt-1 font-semibold text-ink">
                    WA Tenants: {sysHealth.whatsapp?.connectedTenants ?? 0} · IG: {sysHealth.instagram?.connectedTenants ?? 0}
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-ink-muted">Own AI &amp; Webhooks (24h)</p>
                  <p className="mt-1 font-semibold text-ink">
                    AI: {sysHealth.ai?.lastTestStatus || "NOT_TESTED"} · WH Err: {sysHealth.webhooksErrors24h ?? 0}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <p className="font-semibold text-ink">
                    Database Backups &amp; Safe Isolated Restore Tests ({sysBackups.length})
                  </p>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {sysBackups.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-ink">{b.filename}</p>
                          <p className="text-[11px] text-ink-muted">
                            {Math.round(b.sizeBytes / 1024)} KB · SHA:{b.checksumSha256.slice(0, 10)} · {b.isEncrypted ? "AES-256 Encrypted" : "Unencrypted"}
                            {b.restoreTestStatus ? ` · Restore: ${b.restoreTestStatus}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await fetch("/api/saas/system", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                action: "VERIFY_RESTORE",
                                backupId: b.id,
                              }),
                            });
                            const d = (await r.json()) as { note?: string; error?: string };
                            await loadAdminConsole(adminSearch);
                            setBanner(
                              r.ok
                                ? { type: "success", text: d.note || "Isolated restore PASSED." }
                                : { type: "error", text: d.error || "Restore test failed." }
                            );
                          }}
                          className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-semibold text-ink hover:border-burgundy"
                        >
                          Verify Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-ink">
                    Redacted System Monitor Events ({sysEvents.length})
                  </p>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {sysEvents.map((ev) => (
                      <div key={ev.id} className="rounded-lg bg-canvas px-3 py-2">
                        <p className="font-semibold text-ink">
                          [{ev.level}] {ev.category}: {ev.summary}
                        </p>
                        <p className="text-[10px] text-ink-muted">
                          {ev.createdAt.slice(0, 19).replace("T", " ")}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {securitySummary && (
                <div className="space-y-3 border-t border-border-subtle pt-4">
                  <p className="font-semibold text-ink">
                    Security Monitoring (24h) &amp; Active Session Revocation
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-lg bg-canvas px-3 py-2">
                      <p className="text-[11px] text-ink-muted">Failed Logins</p>
                      <p className="font-semibold text-ink">{securitySummary.failedLogins24h}</p>
                    </div>
                    <div className="rounded-lg bg-canvas px-3 py-2">
                      <p className="text-[11px] text-ink-muted">Rate-Limited (429)</p>
                      <p className="font-semibold text-ink">{securitySummary.rateLimited24h}</p>
                    </div>
                    <div className="rounded-lg bg-canvas px-3 py-2">
                      <p className="text-[11px] text-ink-muted">Upload Warnings</p>
                      <p className="font-semibold text-ink">{securitySummary.suspiciousUploads24h}</p>
                    </div>
                    <div className="rounded-lg bg-canvas px-3 py-2">
                      <p className="text-[11px] text-ink-muted">Access Probes (403)</p>
                      <p className="font-semibold text-ink">{securitySummary.unauthorizedProbes24h}</p>
                    </div>
                    <div className="rounded-lg bg-canvas px-3 py-2">
                      <p className="text-[11px] text-ink-muted">Webhook Warnings</p>
                      <p className="font-semibold text-ink">{securitySummary.webhookWarnings24h}</p>
                    </div>
                  </div>
                  {activeUsers.length > 0 && (
                    <div className="max-h-44 space-y-1.5 overflow-y-auto">
                      {activeUsers.map((u) => (
                        <div
                          key={u.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2"
                        >
                          <div>
                            <span className="font-semibold text-ink">{u.fullName}</span>{" "}
                            <span className="text-[11px] text-ink-muted">
                              ({u.role}{u.isPlatformAdmin ? " · Super Admin" : ""}) · Token v{u.tokenVersion}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await fetch("/api/saas/system", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  action: "REVOKE_SESSIONS",
                                  userId: u.id,
                                }),
                              });
                              const d = (await r.json()) as { error?: string };
                              await loadAdminConsole(adminSearch);
                              setBanner(
                                r.ok
                                  ? {
                                      type: "success",
                                      text: `Revoked active sessions for ${u.fullName}.`,
                                    }
                                  : {
                                      type: "error",
                                      text: d.error || "Session revocation failed.",
                                    }
                              );
                            }}
                            className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:border-rose-400"
                          >
                            Revoke Sessions
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {sysDeletions.length > 0 && (
                <div className="space-y-2 border-t border-border-subtle pt-3">
                  <p className="font-semibold text-ink">
                    Account Data Deletion Requests ({sysDeletions.length})
                  </p>
                  {sysDeletions.map((dr) => (
                    <div
                      key={dr.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2"
                    >
                      <span>
                        <strong>{dr.shopName}</strong> ({dr.requestedByEmail}) — {dr.status}: {dr.reason}
                      </span>
                      {dr.status === "PENDING" && (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch("/api/saas/system", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  action: "RESOLVE_DELETION",
                                  requestId: dr.id,
                                  resolution: "REJECTED",
                                }),
                              });
                              await loadAdminConsole(adminSearch);
                            }}
                            className="rounded-lg border border-border-subtle px-2.5 py-1"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch("/api/saas/system", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  action: "RESOLVE_DELETION",
                                  requestId: dr.id,
                                  resolution: "APPROVED_DELETED",
                                }),
                              });
                              await loadAdminConsole(adminSearch);
                            }}
                            className="rounded-lg bg-rose-700 px-2.5 py-1 text-white"
                          >
                            Approve &amp; Delete Tenant
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {sysLegalDocs.length > 0 && (
                <div className="space-y-2 border-t border-border-subtle pt-3">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-ink">
                      Editable Legal &amp; Policy Center ({sysLegalDocs.length})
                    </p>
                    <a
                      href="/legal"
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-burgundy underline"
                    >
                      Open /legal Page →
                    </a>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {sysLegalDocs.map((ld) => (
                      <div
                        key={ld.id}
                        className="space-y-1.5 rounded-xl border border-border-subtle bg-canvas p-3"
                      >
                        <input
                          value={ld.title}
                          onChange={(e) =>
                            setSysLegalDocs((prev) =>
                              prev.map((x) =>
                                x.id === ld.id ? { ...x, title: e.target.value } : x
                              )
                            )
                          }
                          className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1 font-semibold"
                        />
                        <textarea
                          rows={3}
                          value={ld.content}
                          onChange={(e) =>
                            setSysLegalDocs((prev) =>
                              prev.map((x) =>
                                x.id === ld.id ? { ...x, content: e.target.value } : x
                              )
                            )
                          }
                          className="w-full rounded-lg border border-border-subtle bg-surface px-2 py-1"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/saas/system", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                slug: ld.slug,
                                title: ld.title,
                                content: ld.content,
                              }),
                            });
                            setBanner({ type: "success", text: `Updated ${ld.title}` });
                          }}
                          className="rounded-lg bg-burgundy px-2.5 py-1 font-semibold text-white"
                        >
                          Save Policy
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CHECKOUT + COUPON MODAL */}
      <Modal
        open={Boolean(checkoutPlan)}
        onClose={() => setCheckoutPlan(null)}
        title={checkoutPlan ? `Subscribe: ${checkoutPlan.name}` : "Checkout"}
        maxWidthClass="max-w-md"
      >
        {checkoutPlan && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-canvas p-3">
              <p className="font-semibold text-ink">{checkoutPlan.name}</p>
              <p className="text-ink-muted">
                Duration: {checkoutPlan.durationDays} days · Agreed Rate:{" "}
                {formatCurrency(checkoutPlan.effectivePriceInr ?? 0, "INR")}
              </p>
            </div>

            <div className="flex gap-2">
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Enter promo coupon code"
                className="flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
              <button
                type="button"
                onClick={() => void handleApplyCoupon()}
                className="rounded-xl border border-border-subtle bg-surface px-3 py-2 font-semibold text-ink hover:border-burgundy"
              >
                Apply
              </button>
            </div>
            {couponErr && <p className="text-rose-700">{couponErr}</p>}
            {appliedCoupon && (
              <p className="text-emerald-700">
                Coupon <strong>{appliedCoupon.code}</strong> applied: -
                {formatCurrency(appliedCoupon.discountAmount, "INR")}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleProceedPayment(checkoutPlan, false)}
              className="w-full rounded-xl bg-burgundy px-4 py-2.5 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
            >
              {busy ? "Preparing Gateway..." : "Pay & Verify via Gateway"}
            </button>
          </div>
        )}
      </Modal>

      {/* SUPER ADMIN: EDIT PLAN PRICE, FEATURES & LIMITS */}
      <Modal
        open={Boolean(editingPlan)}
        onClose={() => setEditingPlan(null)}
        title={editingPlan ? `Edit Plan: ${editingPlan.name}` : "Edit Plan"}
        maxWidthClass="max-w-2xl"
      >
        {editingPlan && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await fetch("/api/saas/plans", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  id: editingPlan.id,
                  name: editingPlan.name,
                  tagline: editingPlan.tagline,
                  description: editingPlan.description,
                  durationDays: editingPlan.durationDays,
                  priceInr: editingPlan.priceInr,
                  promoPriceInr: editingPlan.promoPriceInr,
                  discountPercent: editingPlan.discountPercent,
                  isEnabled: editingPlan.isEnabled,
                  isPopular: editingPlan.isPopular,
                  features: editingPlan.features,
                  limits: editingPlan.limits,
                }),
              });
              const d = (await r.json()) as { error?: string };
              if (!r.ok) {
                setBanner({ type: "error", text: d.error || "Update failed." });
                return;
              }
              setEditingPlan(null);
              await loadAdminConsole(adminSearch);
              await onRefreshDashboard();
              setBanner({ type: "success", text: "Plan price & entitlements saved." });
            }}
            className="space-y-3 text-xs"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold">Plan Name</span>
                <input
                  value={editingPlan.name}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, name: e.target.value })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Duration (Days)</span>
                <input
                  type="number"
                  min={1}
                  value={editingPlan.durationDays}
                  onChange={(e) =>
                    setEditingPlan({
                      ...editingPlan,
                      durationDays: Number(e.target.value) || 30,
                    })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Price (INR ₹)</span>
                <input
                  type="number"
                  min={0}
                  value={editingPlan.priceInr ?? ""}
                  onChange={(e) =>
                    setEditingPlan({
                      ...editingPlan,
                      priceInr: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Promo Price (INR ₹ optional)</span>
                <input
                  type="number"
                  min={0}
                  value={editingPlan.promoPriceInr ?? ""}
                  onChange={(e) =>
                    setEditingPlan({
                      ...editingPlan,
                      promoPriceInr:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Max Products (-1 unlimited)</span>
                <input
                  type="number"
                  value={editingPlan.limits.maxProducts}
                  onChange={(e) =>
                    setEditingPlan({
                      ...editingPlan,
                      limits: {
                        ...editingPlan.limits,
                        maxProducts: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Max Staff Users</span>
                <input
                  type="number"
                  value={editingPlan.limits.maxStaffUsers}
                  onChange={(e) =>
                    setEditingPlan({
                      ...editingPlan,
                      limits: {
                        ...editingPlan.limits,
                        maxStaffUsers: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Monthly AI Messages Limit</span>
                <input
                  type="number"
                  value={editingPlan.limits.maxMonthlyAiMessages}
                  onChange={(e) =>
                    setEditingPlan({
                      ...editingPlan,
                      limits: {
                        ...editingPlan.limits,
                        maxMonthlyAiMessages: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Monthly Orders Cap</span>
                <input
                  type="number"
                  value={editingPlan.limits.maxMonthlyOrders}
                  onChange={(e) =>
                    setEditingPlan({
                      ...editingPlan,
                      limits: {
                        ...editingPlan.limits,
                        maxMonthlyOrders: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5"
                />
              </label>
            </div>

            <div className="grid gap-1.5 rounded-xl bg-canvas p-3 sm:grid-cols-3">
              {(
                [
                  ["posBilling", "POS Billing"],
                  ["websiteBuilder", "Website Builder"],
                  ["printerIntegration", "Printers"],
                  ["whatsappIntegration", "WhatsApp"],
                  ["instagramIntegration", "Instagram"],
                  ["aiAssistant", "AI Assistant"],
                  ["byokAllowed", "Own AI Key (BYOK)"],
                  ["inventoryManagement", "Inventory"],
                  ["advancedAnalytics", "Analytics"],
                ] as const
              ).map(([k, lbl]) => (
                <label key={k} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPlan.features[k])}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: {
                          ...editingPlan.features,
                          [k]: e.target.checked,
                        },
                      })
                    }
                  />
                  {lbl}
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editingPlan.isEnabled}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, isEnabled: e.target.checked })
                  }
                />
                Enabled for Purchase
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editingPlan.isPopular}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, isPopular: e.target.checked })
                  }
                />
                Popular Badge
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="rounded-xl border border-border-subtle px-3 py-1.5"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-burgundy px-4 py-1.5 font-semibold text-white"
              >
                Save Plan & Log Price History
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* SUPER ADMIN: CREATE NEW PLAN */}
      <Modal
        open={newPlanModalOpen}
        onClose={() => setNewPlanModalOpen(false)}
        title="Create New SaaS Plan"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await fetch("/api/saas/plans", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                code: newPlanCode,
                name: newPlanName,
                priceInr: newPlanPrice === "" ? null : Number(newPlanPrice),
                durationDays: Number(newPlanDays) || 30,
                isEnabled: Boolean(newPlanPrice !== ""),
              }),
            });
            const d = (await r.json()) as { error?: string };
            if (!r.ok) {
              setBanner({ type: "error", text: d.error || "Failed creating plan." });
              return;
            }
            setNewPlanModalOpen(false);
            setNewPlanCode("");
            setNewPlanName("");
            setNewPlanPrice("");
            await loadAdminConsole(adminSearch);
            await onRefreshDashboard();
          }}
          className="space-y-3 text-xs"
        >
          <input
            required
            value={newPlanCode}
            onChange={(e) => setNewPlanCode(e.target.value)}
            placeholder="Plan Code (e.g. FESTIVE_2026)"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2"
          />
          <input
            required
            value={newPlanName}
            onChange={(e) => setNewPlanName(e.target.value)}
            placeholder="Plan Display Name"
            className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              value={newPlanPrice}
              onChange={(e) => setNewPlanPrice(e.target.value)}
              placeholder="Price INR (optional)"
              className="rounded-xl border border-border-subtle bg-canvas px-3 py-2"
            />
            <input
              type="number"
              min={1}
              value={newPlanDays}
              onChange={(e) => setNewPlanDays(e.target.value)}
              placeholder="Duration days"
              className="rounded-xl border border-border-subtle bg-canvas px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
          >
            Create SaaS Plan
          </button>
        </form>
      </Modal>

      {/* SUPER ADMIN: MANAGE BAKERY SUBSCRIPTION MODAL */}
      <Modal
        open={Boolean(manageBakeryTarget)}
        onClose={() => setManageBakeryTarget(null)}
        title={
          manageBakeryTarget
            ? `Manage Bakery: ${manageBakeryTarget.shopName}`
            : "Manage Bakery"
        }
        maxWidthClass="max-w-md"
      >
        {manageBakeryTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await fetch("/api/saas/admin", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: mAction,
                  shopId: manageBakeryTarget.shopId,
                  planCode: mPlanCode,
                  extraDays: Number(mExtraDays) || 30,
                  specialPriceInr: mSpecialPrice ? Number(mSpecialPrice) : undefined,
                  reason: mReason,
                }),
              });
              const d = (await r.json()) as { error?: string };
              if (!r.ok) {
                setBanner({ type: "error", text: d.error || "Action failed." });
                return;
              }
              setManageBakeryTarget(null);
              await loadAdminConsole(adminSearch);
              await onRefreshDashboard();
              setBanner({ type: "success", text: `Updated ${manageBakeryTarget.shopName}.` });
            }}
            className="space-y-3 text-xs"
          >
            <select
              value={mAction}
              onChange={(e) => setMAction(e.target.value as typeof mAction)}
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2"
            >
              <option value="ASSIGN_PLAN">Assign / Change Plan Manually</option>
              <option value="EXTEND_EXPIRY">Extend Expiry Date (+Days)</option>
              <option value="GRANT_TRIAL">Grant / Extend Free Trial</option>
              <option value="REVOKE_TRIAL">Revoke Free Trial</option>
              <option value="APPLY_SPECIAL_PRICE">Apply Special Locked Price</option>
              <option value="SUSPEND">Suspend Subscription</option>
              <option value="REACTIVATE">Reactivate Subscription</option>
              <option value="CANCEL">Cancel Subscription</option>
            </select>
            {mAction === "ASSIGN_PLAN" && (
              <select
                value={mPlanCode}
                onChange={(e) => setMPlanCode(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2"
              >
                {adminAllPlans.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            )}
            {(mAction === "ASSIGN_PLAN" ||
              mAction === "EXTEND_EXPIRY" ||
              mAction === "GRANT_TRIAL") && (
              <input
                type="number"
                min={1}
                value={mExtraDays}
                onChange={(e) => setMExtraDays(e.target.value)}
                placeholder="Days"
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2"
              />
            )}
            {(mAction === "ASSIGN_PLAN" || mAction === "APPLY_SPECIAL_PRICE") && (
              <input
                type="number"
                min={0}
                value={mSpecialPrice}
                onChange={(e) => setMSpecialPrice(e.target.value)}
                placeholder="Agreed Special Price INR (optional)"
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2"
              />
            )}
            <input
              value={mReason}
              onChange={(e) => setMReason(e.target.value)}
              placeholder="Audit reason (required for compliance)"
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-burgundy px-4 py-2 font-semibold text-white"
            >
              Execute Admin Action
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
