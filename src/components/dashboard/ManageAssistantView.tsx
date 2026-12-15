"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Coins,
  Cpu,
  Crown,
  ExternalLink,
  KeyRound,
  Lock,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { formatCurrency } from "@/lib/currency";
import {
  SUBSCRIPTION_PLANS,
  formatPlanPrice,
  getSubscriptionPlan,
} from "@/lib/subscriptions";
import type {
  AiConfigMode,
  AiPriceSharingMode,
  AiProviderDescriptor,
  AiProviderId,
  AiUsageSummaryView,
  CostBreakdownView,
  InstagramConnectionView,
  InstagramConversation,
  InstagramOAuthProvider,
  InstagramReplyMode,
  IntegrationStatusView,
  MembershipEntitlementView,
  MembershipTransactionView,
  PlatformAiConfigView,
  Product,
  SecurityAuditLogView,
  Shop,
  UserRole,
  WhatsAppConnectionView,
  WhatsAppConversation,
  WhatsAppMessagingMode,
  WhatsAppOnboardingMode,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface ManageAssistantViewProps {
  shop: Shop;
  userRole: UserRole;
  integrations: IntegrationStatusView | null;
  entitlement: MembershipEntitlementView | null;
  transactions: MembershipTransactionView[];
  usageSummary: AiUsageSummaryView | null;
  aiProviderCatalog: AiProviderDescriptor[];
  canManagePlatform: boolean;
  platformAiConfig: PlatformAiConfigView | null;
  costBreakdown: CostBreakdownView | null;
  securityAuditLogs: SecurityAuditLogView[];
  whatsappConnection: WhatsAppConnectionView | null;
  instagramConnection: InstagramConnectionView | null;
  whatsappConversations: WhatsAppConversation[];
  instagramConversations: InstagramConversation[];
  products: Product[];
  onStartMembershipCheckout: (payload: {
    planTier: "STARTER" | "PRO_SAAS" | "ENTERPRISE";
    mode: "STRIPE" | "TEST_ACTIVATION";
    testOutcome?: "PAID" | "FAILED";
  }) => Promise<{ ok: boolean; checkoutUrl?: string; error?: string }>;
  onManageMembership: (
    action: "CANCEL" | "SIMULATE_EXPIRED" | "SIMULATE_GRACE"
  ) => Promise<void>;
  onUpdateShopSettings: (updates: Partial<Shop>) => Promise<void>;
  onSaveAiProviderConfig: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
  onTestAiProviderConnection: (payload: {
    scope: "PLATFORM" | "TENANT";
    provider?: string;
    model?: string;
    apiKey?: string;
    customEndpoint?: string;
  }) => Promise<{
    ok: boolean;
    statusCategory?: string;
    latencyMs?: number;
    supportsTools?: boolean;
    supportsVision?: boolean;
    replyPreview?: string;
    error?: string;
  }>;
  onStartWhatsAppOnboarding: (
    mode: WhatsAppOnboardingMode
  ) => Promise<{
    configured: boolean;
    appId?: string;
    configId?: string;
    graphVersion?: string;
    state?: string;
    featureType?: string;
    prerequisites?: string[];
    error?: string;
  }>;
  onCompleteWhatsAppOnboarding: (payload: {
    code: string;
    state?: string;
    wabaId?: string;
    phoneNumberId?: string;
    businessId?: string;
    mode: WhatsAppOnboardingMode;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDisconnectWhatsApp: () => Promise<void>;
  onStartInstagramOAuth: (provider: InstagramOAuthProvider) => Promise<{
    url?: string;
    error?: string;
  }>;
  onDisconnectInstagram: () => Promise<void>;
  onTestAiAssistant: (message: string) => Promise<{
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
  }>;
  onToggleWaAiPaused: (convId: string) => Promise<void>;
  onToggleIgAiPaused: (convId: string, aiPaused: boolean) => Promise<void>;
  onNavigate: (section: DashboardSectionId) => void;
  initialTab?: "membership" | "providers" | "channels" | "brain" | "knowledge" | "sandbox";
}

declare global {
  interface Window {
    FB?: {
      init: (cfg: {
        appId: string;
        autoLogAppEvents: boolean;
        xfbml: boolean;
        version: string;
      }) => void;
      login: (
        cb: (resp: { authResponse?: { code?: string } }) => void,
        opts: Record<string, unknown>
      ) => void;
    };
  }
}

const SAMPLE_PROMPTS = [
  "Hi, do you have pineapple cake?",
  "What is the price of your Dark Chocolate Entremet?",
  "I want a customized birthday cake for tomorrow at 5 PM.",
  "Hi babe, what are you doing?",
];

export function ManageAssistantView({
  shop,
  userRole,
  integrations,
  entitlement,
  transactions,
  usageSummary,
  aiProviderCatalog,
  canManagePlatform,
  platformAiConfig,
  costBreakdown,
  securityAuditLogs,
  whatsappConnection,
  instagramConnection,
  whatsappConversations,
  instagramConversations,
  products,
  onStartMembershipCheckout,
  onManageMembership,
  onUpdateShopSettings,
  onSaveAiProviderConfig,
  onTestAiProviderConnection,
  onStartWhatsAppOnboarding,
  onCompleteWhatsAppOnboarding,
  onDisconnectWhatsApp,
  onStartInstagramOAuth,
  onDisconnectInstagram,
  onTestAiAssistant,
  onToggleWaAiPaused,
  onToggleIgAiPaused,
  onNavigate,
  initialTab = "membership",
}: ManageAssistantViewProps) {
  const [tab, setTab] = useState<
    "membership" | "providers" | "channels" | "brain" | "knowledge" | "sandbox"
  >(initialTab);

  const isOwner = userRole === "OWNER";
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Tenant AI Provider (Platform vs BYOK) & Budget Controls
  const [aiConfigMode, setAiConfigMode] = useState<AiConfigMode>(
    shop.aiConfigMode || "PLATFORM_MANAGED"
  );
  const [tenantProvider, setTenantProvider] = useState<AiProviderId>(
    shop.aiProvider || "openai"
  );
  const [tenantModel, setTenantModel] = useState<string>(
    shop.aiModel || "gpt-4.1-mini"
  );
  const [tenantApiKeyInput, setTenantApiKeyInput] = useState("");
  const [tenantCustomEndpoint, setTenantCustomEndpoint] = useState(
    shop.aiCustomEndpoint || ""
  );
  const [tenantAllowFallback, setTenantAllowFallback] = useState(
    Boolean(shop.aiAllowFallback)
  );
  const [tenantFallbackProvider, setTenantFallbackProvider] = useState<string>(
    shop.aiFallbackProvider || "gemini"
  );
  const [tenantFallbackModel, setTenantFallbackModel] = useState<string>(
    shop.aiFallbackModel || "gemini-2.5-flash"
  );
  const [aiMonthlyBudgetInr, setAiMonthlyBudgetInr] = useState(
    String(shop.aiMonthlyBudgetInr ?? 1000)
  );
  const [aiBudgetAlertPercent, setAiBudgetAlertPercent] = useState(
    String(shop.aiBudgetAlertPercent ?? 80)
  );
  const [aiPauseOnBudgetLimit, setAiPauseOnBudgetLimit] = useState(
    shop.aiPauseOnBudgetLimit ?? true
  );
  const [tenantTestResult, setTenantTestResult] = useState<{
    ok: boolean;
    statusCategory?: string;
    latencyMs?: number;
    supportsTools?: boolean;
    supportsVision?: boolean;
    replyPreview?: string;
    error?: string;
  } | null>(null);

  // Platform Admin Global AI Config State
  const [platProvider, setPlatProvider] = useState<AiProviderId>(
    platformAiConfig?.provider || "openai"
  );
  const [platModel, setPlatModel] = useState(
    platformAiConfig?.model || "gpt-4.1-mini"
  );
  const [platApiKeyInput, setPlatApiKeyInput] = useState("");
  const [platCustomEndpoint, setPlatCustomEndpoint] = useState(
    platformAiConfig?.customEndpoint || ""
  );
  const [platEnabled, setPlatEnabled] = useState(
    platformAiConfig?.enabled ?? true
  );
  const [platAllowFallback, setPlatAllowFallback] = useState(
    Boolean(platformAiConfig?.allowFallback)
  );
  const [platTestResult, setPlatTestResult] = useState<{
    ok: boolean;
    statusCategory?: string;
    latencyMs?: number;
    supportsTools?: boolean;
    supportsVision?: boolean;
    replyPreview?: string;
    error?: string;
  } | null>(null);

  // WhatsApp Messaging Mode & Cost-Control Toggles
  const [waMessagingMode, setWaMessagingMode] = useState<WhatsAppMessagingMode>(
    shop.whatsappMessagingMode || "CLOUD_API"
  );
  const [waDisableMarketing, setWaDisableMarketing] = useState(
    shop.waDisableMarketingMessages ?? true
  );
  const [waDisableTemplates, setWaDisableTemplates] = useState(
    shop.waDisableUnnecessaryTemplates ?? true
  );
  const [waSupportWindowOnly, setWaSupportWindowOnly] = useState(
    shop.waSupportWindowOnly ?? true
  );
  const [waFreeQuota, setWaFreeQuota] = useState(
    String(shop.waFreeServiceQuotaMonthly ?? 1000)
  );
  const [waMonthlyBudgetInr, setWaMonthlyBudgetInr] = useState(
    String(shop.waMonthlyBudgetInr ?? 1500)
  );
  const [waBudgetAlertPercent, setWaBudgetAlertPercent] = useState(
    String(shop.waBudgetAlertPercent ?? 80)
  );
  const [waPauseOnBudgetLimit, setWaPauseOnBudgetLimit] = useState(
    shop.waPauseOnBudgetLimit ?? true
  );

  // WhatsApp Onboarding disclosure / SDK notice
  const [waOnboardingInfo, setWaOnboardingInfo] = useState<{
    mode: WhatsAppOnboardingMode;
    prerequisites: string[];
    error?: string;
  } | null>(null);

  // Shared AI Brain & Pricing Settings
  const [aiAutomationEnabled, setAiAutomationEnabled] = useState(
    shop.aiAutomationEnabled
  );
  const [aiModel, setAiModel] = useState(shop.aiModel || "gpt-4.1-mini");
  const [aiReplyMode, setAiReplyMode] = useState<InstagramReplyMode>(
    shop.aiReplyMode || "MANUAL_APPROVAL"
  );
  const [priceSharingMode, setPriceSharingMode] = useState<AiPriceSharingMode>(
    shop.aiPriceSharingMode || "HIDDEN"
  );
  const [supportedLanguages, setSupportedLanguages] = useState(
    shop.aiSupportedLanguages || "English, Hindi, Hinglish"
  );
  const [greetingMessage, setGreetingMessage] = useState(
    shop.aiGreetingMessage ||
      shop.instagramGreeting ||
      `Hello! Welcome to ${shop.name}. Ask us about fresh cakes, pastries, timings, or custom cake requests!`
  );

  // Bakery Business Profile & Policies
  const [address, setAddress] = useState(shop.address || "");
  const [openingHours, setOpeningHours] = useState(
    shop.openingHours || shop.instagramBusinessHours || "Mon-Sun 09:00 AM - 09:00 PM"
  );
  const [deliveryAreas, setDeliveryAreas] = useState(
    shop.aiDeliveryAreas || ""
  );
  const [pickupPolicy, setPickupPolicy] = useState(
    shop.aiPickupPolicy || "Store pickup during bakery hours."
  );
  const [paymentInstructions, setPaymentInstructions] = useState(
    shop.aiPaymentInstructions ||
      "Pay via confirmed order payment link, UPI, or front counter."
  );
  const [businessPolicies, setBusinessPolicies] = useState(
    shop.aiBusinessPolicies ||
      "Custom cakes require advance notice and owner quotation approval."
  );
  const [businessDescription, setBusinessDescription] = useState(
    shop.aiBusinessDescription || shop.miniSiteAbout || ""
  );
  const [faqText, setFaqText] = useState(
    shop.aiFaqText ||
      "Q: Do you make 100% eggless cakes?\nA: Yes, most signature cakes can be prepared eggless.\nQ: How early should I book a custom theme cake?\nA: Please book at least 24-48 hours in advance."
  );

  // Sandbox Test
  const [sandboxPrompt, setSandboxPrompt] = useState(SAMPLE_PROMPTS[0]);
  const [sandboxResult, setSandboxResult] = useState<{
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
  } | null>(null);

  const entitled = Boolean(entitlement?.entitledForAi);
  const waConnected = Boolean(
    whatsappConnection?.hasAccessToken || shop.whatsappConnected
  );
  const igConnected = Boolean(
    instagramConnection?.hasAccessToken || shop.instagramConnected
  );

  const runMembershipCheckout = async (
    planTier: "STARTER" | "PRO_SAAS" | "ENTERPRISE",
    mode: "STRIPE" | "TEST_ACTIVATION",
    testOutcome?: "PAID" | "FAILED"
  ) => {
    setBusyAction(`mem:${planTier}:${mode}:${testOutcome || ""}`);
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await onStartMembershipCheckout({
      planTier,
      mode,
      testOutcome,
    });
    setBusyAction(null);
    if (!res.ok) {
      setErrorMsg(res.error || "Membership checkout could not complete.");
      return;
    }
    if (res.checkoutUrl) {
      window.location.assign(res.checkoutUrl);
      return;
    }
    setStatusMsg(
      `Membership updated cleanly to ${getSubscriptionPlan(planTier).name}.`
    );
  };

  const handleLaunchWhatsAppEmbeddedSignup = async (
    mode: WhatsAppOnboardingMode
  ) => {
    setBusyAction(`wa:${mode}`);
    setErrorMsg(null);
    setStatusMsg(null);
    const cfg = await onStartWhatsAppOnboarding(mode);
    setBusyAction(null);

    if (!cfg.configured || !cfg.appId || !cfg.configId) {
      setWaOnboardingInfo({
        mode,
        prerequisites: cfg.prerequisites ?? [],
        error:
          cfg.error ||
          "Meta WhatsApp Embedded Signup configuration missing in server .env.",
      });
      return;
    }

    setWaOnboardingInfo({
      mode,
      prerequisites: cfg.prerequisites ?? [],
    });

    const launchSdk = () => {
      if (!window.FB) {
        setErrorMsg("Meta Facebook SDK could not load cleanly.");
        return;
      }
      window.FB.init({
        appId: cfg.appId!,
        autoLogAppEvents: true,
        xfbml: true,
        version: cfg.graphVersion || "v21.0",
      });

      let capturedWabaId: string | undefined;
      let capturedPhoneId: string | undefined;
      let capturedBusinessId: string | undefined;

      const onMsg = (event: MessageEvent) => {
        if (
          typeof event.origin === "string" &&
          event.origin.endsWith("facebook.com")
        ) {
          try {
            const payload =
              typeof event.data === "string"
                ? JSON.parse(event.data)
                : event.data;
            if (payload?.type === "WA_EMBEDDED_SIGNUP" && payload?.data) {
              capturedWabaId = payload.data.waba_id;
              capturedPhoneId = payload.data.phone_number_id;
              capturedBusinessId = payload.data.business_id;
            }
          } catch {
            // ignore unrelated window messages
          }
        }
      };
      window.addEventListener("message", onMsg);

      const extras: Record<string, unknown> = {
        setup: {},
        sessionInfoVersion: 3,
      };
      if (cfg.featureType) {
        extras.featureType = cfg.featureType;
      }

      window.FB.login(
        (response) => {
          window.removeEventListener("message", onMsg);
          const code = response?.authResponse?.code;
          if (!code) {
            setErrorMsg(
              "WhatsApp Embedded Signup was cancelled or authorization code was not returned."
            );
            return;
          }
          void (async () => {
            const done = await onCompleteWhatsAppOnboarding({
              code,
              state: cfg.state,
              wabaId: capturedWabaId,
              phoneNumberId: capturedPhoneId,
              businessId: capturedBusinessId,
              mode,
            });
            if (!done.ok) {
              setErrorMsg(
                done.error || "Failed to finalize WhatsApp Embedded Signup."
              );
            } else {
              setStatusMsg(
                mode === "COEXISTENCE_QR"
                  ? "WhatsApp Business App Coexistence connected!"
                  : "WhatsApp Cloud API connected!"
              );
            }
          })();
        },
        {
          config_id: cfg.configId,
          response_type: "code",
          override_default_response_type: true,
          extras,
        }
      );
    };

    if (window.FB) {
      launchSdk();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.defer = true;
    script.onload = launchSdk;
    script.onerror = () =>
      setErrorMsg("Unable to load Meta SDK script (check network/adblockers).");
    document.body.appendChild(script);
  };

  const handleSaveBrainSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("save_brain");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onUpdateShopSettings({
        aiAutomationEnabled,
        aiModel,
        aiReplyMode,
        aiPriceSharingMode: priceSharingMode,
        aiSupportedLanguages: supportedLanguages.trim(),
        aiGreetingMessage: greetingMessage.trim(),
      });
      setStatusMsg("Shared Bakery AI Brain & price-sharing settings saved.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update AI settings."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveKnowledgeSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("save_knowledge");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onUpdateShopSettings({
        address: address.trim(),
        openingHours: openingHours.trim(),
        aiDeliveryAreas: deliveryAreas.trim(),
        aiPickupPolicy: pickupPolicy.trim(),
        aiPaymentInstructions: paymentInstructions.trim(),
        aiBusinessPolicies: businessPolicies.trim(),
        aiBusinessDescription: businessDescription.trim(),
        aiFaqText: faqText.trim(),
      });
      setStatusMsg("Bakery profile & business knowledge updated.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save bakery profile."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunSandbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sandboxPrompt.trim()) return;
    setBusyAction("sandbox");
    setSandboxResult(null);
    const res = await onTestAiAssistant(sandboxPrompt.trim());
    setBusyAction(null);
    setSandboxResult(res);
  };

  const handleSaveTenantProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("save_tenant_provider");
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await onSaveAiProviderConfig({
      scope: "TENANT",
      aiConfigMode,
      provider: tenantProvider,
      model: tenantModel.trim(),
      apiKey: tenantApiKeyInput.trim() || undefined,
      customEndpoint: tenantCustomEndpoint.trim(),
      allowFallback: tenantAllowFallback,
      fallbackProvider: tenantAllowFallback ? tenantFallbackProvider : null,
      fallbackModel: tenantAllowFallback ? tenantFallbackModel.trim() : null,
      aiMonthlyBudgetInr: Number(aiMonthlyBudgetInr) || 0,
      aiBudgetAlertPercent: Number(aiBudgetAlertPercent) || 80,
      aiPauseOnBudgetLimit,
    });
    setBusyAction(null);
    if (!res.ok) {
      setErrorMsg(res.error || "Could not save AI Provider settings.");
      return;
    }
    setTenantApiKeyInput("");
    setAiModel(tenantModel.trim());
    setStatusMsg(
      "AI Engine configuration saved securely (API key encrypted at rest). Zero Meta AI dependency."
    );
  };

  const handleTestTenantProvider = async () => {
    setBusyAction("test_tenant_provider");
    setTenantTestResult(null);
    setErrorMsg(null);
    const res = await onTestAiProviderConnection({
      scope: "TENANT",
      provider: tenantProvider,
      model: tenantModel.trim(),
      apiKey: tenantApiKeyInput.trim() || undefined,
      customEndpoint: tenantCustomEndpoint.trim(),
    });
    setBusyAction(null);
    setTenantTestResult(res);
  };

  const handleSavePlatformProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("save_platform_provider");
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await onSaveAiProviderConfig({
      scope: "PLATFORM",
      provider: platProvider,
      model: platModel.trim(),
      apiKey: platApiKeyInput.trim() || undefined,
      customEndpoint: platCustomEndpoint.trim(),
      enabled: platEnabled,
      allowFallback: platAllowFallback,
    });
    setBusyAction(null);
    if (!res.ok) {
      setErrorMsg(res.error || "Could not save Platform AI config.");
      return;
    }
    setPlatApiKeyInput("");
    setStatusMsg("Global Platform AI provider settings updated securely.");
  };

  const handleTestPlatformProvider = async () => {
    setBusyAction("test_platform_provider");
    setPlatTestResult(null);
    setErrorMsg(null);
    const res = await onTestAiProviderConnection({
      scope: "PLATFORM",
      provider: platProvider,
      model: platModel.trim(),
      apiKey: platApiKeyInput.trim() || undefined,
      customEndpoint: platCustomEndpoint.trim(),
    });
    setBusyAction(null);
    setPlatTestResult(res);
  };

  const handleSaveWhatsAppCostControls = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("save_wa_costs");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onUpdateShopSettings({
        whatsappMessagingMode: waMessagingMode,
        waDisableMarketingMessages: waDisableMarketing,
        waDisableUnnecessaryTemplates: waDisableTemplates,
        waSupportWindowOnly: waSupportWindowOnly,
        waFreeServiceQuotaMonthly: Math.max(0, Math.round(Number(waFreeQuota) || 1000)),
        waMonthlyBudgetInr: Math.max(0, Number(waMonthlyBudgetInr) || 0),
        waBudgetAlertPercent: Math.max(
          10,
          Math.min(100, Math.round(Number(waBudgetAlertPercent) || 80))
        ),
        waPauseOnBudgetLimit,
      });
      setStatusMsg(
        waMessagingMode === "MANUAL_APP"
          ? "Saved WhatsApp Business App — Manual Mode. Automated Cloud API charges are OFF."
          : "WhatsApp Cloud API & cost-control limits saved."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save WhatsApp cost settings."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const selectedProviderDesc =
    aiProviderCatalog.find((p) => p.id === tenantProvider) ??
    aiProviderCatalog[0];
  const selectedPlatDesc =
    aiProviderCatalog.find((p) => p.id === platProvider) ??
    aiProviderCatalog[0];

  const activeEffectiveProvider =
    aiConfigMode === "BYOK"
      ? shop.aiProvider || tenantProvider
      : platformAiConfig?.provider || "openai";
  const activeEffectiveModel =
    aiConfigMode === "BYOK"
      ? shop.aiModel || tenantModel
      : platformAiConfig?.model || shop.aiModel || "gpt-4.1-mini";
  const activeEffectiveConfigured =
    aiConfigMode === "BYOK"
      ? Boolean(shop.hasAiApiKey || tenantProvider === "self_hosted")
      : Boolean(platformAiConfig?.hasApiKey || integrations?.ai.configured);

  const pausedWaThreads = whatsappConversations.filter((c) => c.aiPaused);
  const pausedIgThreads = instagramConversations.filter((c) => c.aiPaused);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Manage Bakery AI Assistant"
        subtitle={`Single Bakery-Only AI Brain, SaaS Membership Entitlement, Official WhatsApp + QR Coexistence, and Instagram Integration for ${shop.name}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={entitled ? "success" : "warning"}>
              {entitled ? "AI Membership Active" : "Membership Payment Required"}
            </Badge>
            <Badge variant={shop.aiAutomationEnabled && entitled ? "burgundy" : "neutral"}>
              {shop.aiAutomationEnabled && entitled
                ? "Auto AI Active"
                : "AI Automation Off"}
            </Badge>
          </div>
        }
      />

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-border-subtle bg-surface p-1.5 shadow-xs">
        {(
          [
            { id: "membership", label: "Membership & Costs", icon: Crown },
            { id: "providers", label: "Own AI Providers", icon: Cpu },
            { id: "channels", label: "WhatsApp (QR) & Instagram", icon: QrCode },
            { id: "brain", label: "AI Brain & Price Locks", icon: ShieldCheck },
            { id: "knowledge", label: "Bakery Knowledge & Menu", icon: Store },
            { id: "sandbox", label: "Test AI & Handover", icon: Bot },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === item.id
                  ? "bg-burgundy text-white"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MEMBERSHIP & USAGE COSTS */}
      {tab === "membership" && (
        <div className="space-y-6">
          {/* Entitlement Overview Card */}
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-lg font-semibold text-ink">
                    SaaS Entitlement: {entitlement?.planName || getSubscriptionPlan(shop.planTier).name}
                  </h2>
                  <Badge variant={entitled ? "success" : "danger"}>
                    {entitlement?.membershipStatus || shop.membershipStatus}
                  </Badge>
                </div>
                <p className="text-xs text-ink-muted">
                  {entitlement?.reason ||
                    "Paid membership active — WhatsApp & Instagram Bakery AI Automation unlocked."}
                </p>
                <p className="text-[11px] text-ink-muted">
                  {entitlement?.expiresAt
                    ? `Expires: ${entitlement.expiresAt.slice(0, 10)}`
                    : "No active billing expiry date yet."}
                  {entitlement?.inGracePeriod && " · Currently in 3-day Grace Period"}
                </p>
              </div>

              {isOwner && (
                <div className="flex flex-wrap gap-2">
                  {entitlement?.testModeAllowed && (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void onManageMembership("SIMULATE_GRACE")}
                        className="min-h-[36px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                      >
                        Test Grace Period
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void onManageMembership("SIMULATE_EXPIRED")}
                        className="min-h-[36px] rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-900"
                      >
                        Test Expiry
                      </button>
                    </>
                  )}
                  {entitlement?.membershipStatus === "ACTIVE" && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void onManageMembership("CANCEL")}
                      className="min-h-[36px] rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:border-rose-500 hover:text-rose-700"
                    >
                      Cancel Membership
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Membership Plan Selection & Payment */}
          <div className="grid gap-4 md:grid-cols-3">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const isSelected =
                getSubscriptionPlan(shop.planTier).id === plan.id;
              const isPaidActive = isSelected && entitlement?.membershipStatus === "ACTIVE";
              return (
                <div
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 shadow-xs ${
                    isPaidActive
                      ? "border-burgundy bg-burgundy/5"
                      : "border-border-subtle bg-surface"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif text-base font-semibold text-ink">
                        {plan.name}
                      </h3>
                      <Badge variant={plan.aiAutomationIncluded ? "burgundy" : "neutral"}>
                        {plan.aiAutomationIncluded ? "Includes AI" : "Manual Inbox Only"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">{plan.tagline}</p>
                    <p className="mt-3 font-serif text-2xl font-semibold text-burgundy">
                      {formatPlanPrice(plan, shop.currency)}
                      <span className="font-sans text-xs font-normal text-ink-muted">
                        {" "}
                        / month
                      </span>
                    </p>
                    <ul className="mt-3 space-y-1 text-xs text-ink">
                      {plan.features.map((f) => (
                        <li key={f}>• {f}</li>
                      ))}
                    </ul>
                  </div>

                  {isOwner && (
                    <div className="mt-4 space-y-2 border-t border-border-subtle pt-3">
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void runMembershipCheckout(plan.id, "STRIPE")
                        }
                        className="min-h-[36px] w-full rounded-xl bg-burgundy px-3 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
                      >
                        {isPaidActive
                          ? `Renew ${plan.name} (Stripe)`
                          : `Pay & Activate ${plan.name}`}
                      </button>

                      {entitlement?.testModeAllowed && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void runMembershipCheckout(
                                plan.id,
                                "TEST_ACTIVATION",
                                "PAID"
                              )
                            }
                            className="min-h-[34px] rounded-xl border border-emerald-400 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-900"
                          >
                            Test Mode Activate
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void runMembershipCheckout(
                                plan.id,
                                "TEST_ACTIVATION",
                                "FAILED"
                              )
                            }
                            className="min-h-[34px] rounded-xl border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-900"
                          >
                            Test Pay Fail
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Four Separated Cost & Usage Categories (Never Merged Into One Misleading Bill) */}
          <div className="space-y-2">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-border-subtle bg-surface p-4 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-ink">A. AI Provider Cost</p>
                  <Badge
                    variant={
                      costBreakdown?.aiProviderCost.budgetLimitReached
                        ? "danger"
                        : costBreakdown?.aiProviderCost.budgetAlertTriggered
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {costBreakdown?.aiProviderCost.activeProvider || activeEffectiveProvider}
                  </Badge>
                </div>
                <p className="mt-2 font-serif text-xl font-semibold text-burgundy">
                  {formatCurrency(costBreakdown?.aiProviderCost.monthlyInr ?? 0, "INR")}
                  <span className="ml-1 font-sans text-[11px] font-normal text-ink-muted">
                    / month est.
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {costBreakdown?.aiProviderCost.paidToLabel ||
                    "External AI provider usage (OpenAI, Gemini, DeepSeek, Claude, Self-Hosted)"}
                </p>
                <p className="mt-2 text-[11px] text-ink-muted">
                  Quota: {(costBreakdown?.aiProviderCost.monthlyMessagesUsed ?? 0).toLocaleString("en-IN")} /{" "}
                  {(costBreakdown?.aiProviderCost.includedMonthlyMessages ?? 0).toLocaleString("en-IN")} msgs ·{" "}
                  {(costBreakdown?.aiProviderCost.monthlyTokensUsed ?? 0).toLocaleString("en-IN")} tokens
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Budget: {formatCurrency(costBreakdown?.aiProviderCost.monthlyBudgetInr ?? 1000, "INR")} (
                  {costBreakdown?.aiProviderCost.budgetPercentUsed ?? 0}% used)
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-surface p-4 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-ink">B. WhatsApp Messaging</p>
                  <Badge variant="neutral">
                    {costBreakdown?.whatsappMessagingCost.messagingMode === "MANUAL_APP"
                      ? "Manual App (₹0 API)"
                      : "Meta Cloud API"}
                  </Badge>
                </div>
                <p className="mt-2 font-serif text-xl font-semibold text-emerald-700">
                  {formatCurrency(
                    costBreakdown?.whatsappMessagingCost.estimatedCostInr ?? 0,
                    "INR"
                  )}
                  <span className="ml-1 font-sans text-[11px] font-normal text-ink-muted">
                    / month est.
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  Official Meta charges only; choosing your own AI removes Meta AI fees, not Meta messaging fees.
                </p>
                <p className="mt-2 text-[11px] text-ink-muted">
                  Free 24h Window: {costBreakdown?.whatsappMessagingCost.freeServiceUsedCount ?? 0} /{" "}
                  {costBreakdown?.whatsappMessagingCost.freeServiceQuotaMonthly ?? 1000} · Templates:{" "}
                  {(costBreakdown?.whatsappMessagingCost.utilityTemplateCount ?? 0) +
                    (costBreakdown?.whatsappMessagingCost.marketingTemplateCount ?? 0)}
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-surface p-4 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-ink">C. Instagram Messaging</p>
                  <Badge variant={costBreakdown?.instagramUsage.connected ? "success" : "neutral"}>
                    {costBreakdown?.instagramUsage.connected ? "Connected" : "Idle"}
                  </Badge>
                </div>
                <p className="mt-2 font-serif text-xl font-semibold text-ink">
                  {((costBreakdown?.instagramUsage.monthlyInboundDms ?? 0) +
                    (costBreakdown?.instagramUsage.monthlyOutboundDms ?? 0)).toLocaleString("en-IN")}
                  <span className="ml-1 font-sans text-[11px] font-normal text-ink-muted">
                    DMs / month
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  Inbound: {costBreakdown?.instagramUsage.monthlyInboundDms ?? 0} · Outbound:{" "}
                  {costBreakdown?.instagramUsage.monthlyOutboundDms ?? 0} (AI:{" "}
                  {costBreakdown?.instagramUsage.monthlyAiReplies ?? 0})
                </p>
              </div>

              <div className="rounded-2xl border border-border-subtle bg-surface p-4 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-ink">D. SaaS Infrastructure</p>
                  <Badge variant="burgundy">
                    {costBreakdown?.saasInfrastructureCost.planId || shop.planTier}
                  </Badge>
                </div>
                <p className="mt-2 font-serif text-xl font-semibold text-ink">
                  {formatCurrency(
                    costBreakdown?.saasInfrastructureCost.monthlyPlanFeeInr ?? 0,
                    "INR"
                  )}
                  <span className="ml-1 font-sans text-[11px] font-normal text-ink-muted">
                    plan fee
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  Platform hosting, encrypted DB, webhook workers &amp; storage (est.{" "}
                  {formatCurrency(
                    costBreakdown?.saasInfrastructureCost.estimatedHostingInfraInr ?? 499,
                    "INR"
                  )}
                  ).
                </p>
              </div>
            </div>
            <p className="text-[11px] text-ink-muted">
              * {costBreakdown?.disclaimer || "Operational telemetry estimates in INR — not an official vendor invoice."}
            </p>
          </div>

          {/* Daily & Provider-Wise Usage Breakdown + Failed Requests + Audit Log */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs text-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-base font-semibold text-ink">
                  Daily &amp; Provider-Wise Usage (Last 7 Days)
                </h3>
                <Badge variant={usageSummary?.providerErrorCount ? "warning" : "neutral"}>
                  Failed calls: {usageSummary?.providerErrorCount ?? 0}
                </Badge>
              </div>
              {costBreakdown?.dailyUsage && (
                <div className="mt-3 space-y-1.5">
                  {costBreakdown.dailyUsage.map((d) => (
                    <div
                      key={d.date}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5"
                    >
                      <span className="font-semibold text-ink">{d.date}</span>
                      <span className="text-ink-muted">
                        AI: {d.aiRequests} req ({d.tokens.toLocaleString("en-IN")} tok,{" "}
                        {formatCurrency(d.aiCostInr, "INR")}) · WA: {d.whatsappMessages} · IG:{" "}
                        {d.instagramMessages}
                        {d.failedRequests > 0 ? ` · Err: ${d.failedRequests}` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {usageSummary?.byProvider && usageSummary.byProvider.length > 0 && (
                <div className="mt-3 space-y-1 border-t border-border-subtle pt-3">
                  <p className="font-semibold text-ink">By Provider</p>
                  {usageSummary.byProvider.map((p) => (
                    <div
                      key={p.provider}
                      className="flex items-center justify-between rounded-lg bg-canvas px-3 py-1.5"
                    >
                      <span className="font-semibold uppercase text-ink">{p.provider}</span>
                      <span className="text-ink-muted">
                        {p.requests} req · {p.tokens.toLocaleString("en-IN")} tok ·{" "}
                        {formatCurrency(p.costInr, "INR")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs text-xs">
              <h3 className="font-serif text-base font-semibold text-ink">
                Tenant Security &amp; Configuration Audit Log
              </h3>
              {securityAuditLogs.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-border-subtle p-4 text-center text-ink-muted">
                  No provider switches, key rotations, tests, or quote approvals logged yet.
                </p>
              ) : (
                <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
                  {securityAuditLogs.slice(0, 12).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border border-border-subtle bg-canvas px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-semibold text-ink">{log.action}</span>
                        <Badge
                          variant={
                            log.status === "OK"
                              ? "success"
                              : log.status === "BLOCKED"
                                ? "warning"
                                : "danger"
                          }
                        >
                          {log.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 break-words text-[11px] text-ink-muted">
                        {log.summary} ({log.actorRole} · {log.createdAt.slice(0, 16).replace("T", " ")})
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* AI Usage & Cost Report + Transactions */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 font-serif text-base font-semibold text-ink">
                  <Coins className="h-4 w-4 text-gold" />
                  Per-Tenant AI Usage &amp; API Cost Telemetry
                </h3>
                <Badge variant="neutral">
                  {usageSummary?.totalRequests ?? 0} calls
                </Badge>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                  <p className="text-ink-muted">Total Tokens</p>
                  <p className="mt-1 font-serif text-lg font-semibold text-ink">
                    {(usageSummary?.totalTokens ?? 0).toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                  <p className="text-ink-muted">Est. Cost (INR)</p>
                  <p className="mt-1 font-serif text-lg font-semibold text-burgundy">
                    {formatCurrency(usageSummary?.estimatedCostInr ?? 0, "INR")}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                  <p className="text-ink-muted">Blocked (Unpaid)</p>
                  <p className="mt-1 font-serif text-lg font-semibold text-amber-700">
                    {usageSummary?.blockedByEntitlementCount ?? 0}
                  </p>
                </div>
              </div>
              {usageSummary && usageSummary.byChannel.length > 0 && (
                <div className="mt-3 space-y-1.5 text-xs">
                  {usageSummary.byChannel.map((ch) => (
                    <div
                      key={ch.channel}
                      className="flex items-center justify-between rounded-lg border border-border-subtle bg-canvas px-3 py-2"
                    >
                      <span className="font-semibold text-ink">{ch.channel}</span>
                      <span className="text-ink-muted">
                        {ch.requests} reqs · {ch.tokens.toLocaleString("en-IN")} tokens ·{" "}
                        {formatCurrency(ch.costInr, "INR")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
              <h3 className="font-serif text-base font-semibold text-ink">
                Recent Membership Payments
              </h3>
              {transactions.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-border-subtle p-4 text-center text-xs text-ink-muted">
                  No membership transactions recorded yet. Select a plan above to
                  complete payment or test-mode activation.
                </p>
              ) : (
                <div className="mt-3 space-y-2 text-xs">
                  {transactions.slice(0, 6).map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3 py-2"
                    >
                      <div>
                        <p className="font-semibold text-ink">
                          {t.planTier} · {t.paymentMethod}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {t.createdAt.slice(0, 10)} · {formatCurrency(t.amount, t.currency)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          t.status === "PAID"
                            ? "success"
                            : t.status === "FAILED"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {t.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: OWN AI PROVIDER ENGINE (NO META AI DEPENDENCY) */}
      {tab === "providers" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 text-xs text-emerald-950">
            <p className="font-semibold">
              100% Own AI Engine — Zero Meta AI / Meta Business Agent Dependency
            </p>
            <p className="mt-1">
              WhatsApp Business Platform and Instagram Professional Messaging are used strictly
              as transport webhooks and official delivery APIs. Customer replies are generated
              by your chosen AI engine (OpenAI, Gemini, DeepSeek, Claude, Custom OpenAI-Compatible,
              or Self-Hosted endpoint) with full conversation memory saved in your database.
            </p>
          </div>

          <form
            onSubmit={handleSaveTenantProvider}
            className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Bakery AI Provider Settings (Tenant Isolated)
                </h2>
                <p className="text-ink-muted">
                  Choose between Platform AI or bringing your own encrypted API key.
                </p>
              </div>
              <Badge variant={aiConfigMode === "BYOK" ? "burgundy" : "success"}>
                {aiConfigMode === "BYOK"
                  ? "Option B: Bring Your Own Key"
                  : "Option A: Platform AI"}
              </Badge>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <button
                type="button"
                disabled={!isOwner}
                onClick={() => setAiConfigMode("PLATFORM_MANAGED")}
                className={`rounded-xl border p-3.5 text-left transition ${
                  aiConfigMode === "PLATFORM_MANAGED"
                    ? "border-burgundy bg-burgundy/10"
                    : "border-border-subtle bg-canvas"
                }`}
              >
                <p className="font-semibold text-ink">Option A — Platform AI</p>
                <p className="mt-1 text-ink-muted">
                  Uses the SaaS Platform Administrator’s configured AI engine (
                  {platformAiConfig?.provider || "openai"} /{" "}
                  {platformAiConfig?.model || "gpt-4.1-mini"}) under your active membership plan.
                </p>
              </button>

              <button
                type="button"
                disabled={!isOwner}
                onClick={() => setAiConfigMode("BYOK")}
                className={`rounded-xl border p-3.5 text-left transition ${
                  aiConfigMode === "BYOK"
                    ? "border-burgundy bg-burgundy/10"
                    : "border-border-subtle bg-canvas"
                }`}
              >
                <p className="font-semibold text-ink">
                  Option B — Bring Your Own AI Key (BYOK)
                </p>
                <p className="mt-1 text-ink-muted">
                  Use your bakery’s own OpenAI, Gemini, DeepSeek, Claude, custom, or self-hosted
                  API key. Encrypted with AES-256-GCM at rest.
                </p>
              </button>
            </div>

            {aiConfigMode === "BYOK" && (
              <div className="space-y-4 rounded-xl border border-border-subtle bg-canvas p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="block font-semibold text-ink">AI Provider</label>
                    <select
                      disabled={!isOwner}
                      value={tenantProvider}
                      onChange={(e) => {
                        const nextId = e.target.value as AiProviderId;
                        setTenantProvider(nextId);
                        const found = aiProviderCatalog.find((p) => p.id === nextId);
                        if (found?.models[0]) setTenantModel(found.models[0].id);
                      }}
                      className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                    >
                      {aiProviderCatalog.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-ink">AI Model</label>
                    {selectedProviderDesc && selectedProviderDesc.models.length > 1 ? (
                      <select
                        disabled={!isOwner}
                        value={tenantModel}
                        onChange={(e) => setTenantModel(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                      >
                        {selectedProviderDesc.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        disabled={!isOwner}
                        value={tenantModel}
                        onChange={(e) => setTenantModel(e.target.value)}
                        placeholder="e.g. gpt-4.1-mini or llama3.1:8b"
                        className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                      />
                    )}
                  </div>
                </div>

                {selectedProviderDesc && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-surface px-3 py-2">
                    <Badge
                      variant={selectedProviderDesc.supportsToolCalling ? "success" : "warning"}
                    >
                      {selectedProviderDesc.supportsToolCalling
                        ? "Tools / Function Calling Supported"
                        : "Prompt-Grounded Tools"}
                    </Badge>
                    <Badge variant={selectedProviderDesc.supportsVision ? "success" : "warning"}>
                      {selectedProviderDesc.supportsVision
                        ? "Image Input Supported"
                        : "Text Only (Cake Images Routed via Notes)"}
                    </Badge>
                    <span className="text-[11px] text-ink-muted">
                      {selectedProviderDesc.capabilityNote}
                    </span>
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="inline-flex items-center gap-1 font-semibold text-ink">
                      <KeyRound className="h-3.5 w-3.5 text-burgundy" />
                      API Key{" "}
                      {shop.aiApiKeyMask && (
                        <span className="font-normal text-emerald-700">
                          (Saved: {shop.aiApiKeyMask})
                        </span>
                      )}
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="password"
                        disabled={!isOwner}
                        value={tenantApiKeyInput}
                        onChange={(e) => setTenantApiKeyInput(e.target.value)}
                        placeholder={
                          shop.hasAiApiKey
                            ? "Enter new API key to rotate..."
                            : "Enter provider API key (server-encrypted)"
                        }
                        className="w-full min-w-0 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                      />
                      {isOwner && shop.hasAiApiKey && (
                        <button
                          type="button"
                          onClick={() =>
                            void onSaveAiProviderConfig({
                              scope: "TENANT",
                              clearApiKey: true,
                            })
                          }
                          className="shrink-0 rounded-xl border border-rose-300 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-ink">
                      Custom API Endpoint{" "}
                      {selectedProviderDesc?.requiresCustomEndpoint
                        ? "(Required)"
                        : "(Optional)"}
                    </label>
                    <input
                      type="url"
                      disabled={!isOwner}
                      value={tenantCustomEndpoint}
                      onChange={(e) => setTenantCustomEndpoint(e.target.value)}
                      placeholder={selectedProviderDesc?.defaultBaseUrl || "https://..."}
                      className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Budget Guardrails & Explicit Fallback Opt-In */}
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="block font-semibold text-ink">
                  Monthly AI Budget (INR)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!isOwner}
                  value={aiMonthlyBudgetInr}
                  onChange={(e) => setAiMonthlyBudgetInr(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">Alert Threshold (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  disabled={!isOwner}
                  value={aiBudgetAlertPercent}
                  onChange={(e) => setAiBudgetAlertPercent(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                />
              </div>
              <label className="flex items-start gap-2 rounded-xl border border-border-subtle bg-canvas p-3">
                <input
                  type="checkbox"
                  disabled={!isOwner}
                  checked={aiPauseOnBudgetLimit}
                  onChange={(e) => setAiPauseOnBudgetLimit(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-ink">Pause AI at Budget Limit</strong>
                  <span className="text-[11px] text-ink-muted">
                    Stop automated AI calls when monthly budget is reached.
                  </span>
                </span>
              </label>
            </div>

            {aiConfigMode === "BYOK" && (
              <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={tenantAllowFallback}
                    onChange={(e) => setTenantAllowFallback(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="text-ink">
                      Allow explicit fallback provider on outage (OFF by default)
                    </strong>
                    <span className="block text-[11px] text-ink-muted">
                      Keep unchecked unless you explicitly want failover billing on another provider.
                    </span>
                  </span>
                </label>
                {tenantAllowFallback && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <select
                      disabled={!isOwner}
                      value={tenantFallbackProvider}
                      onChange={(e) => setTenantFallbackProvider(e.target.value)}
                      className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                    >
                      {aiProviderCatalog.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      disabled={!isOwner}
                      value={tenantFallbackModel}
                      onChange={(e) => setTenantFallbackModel(e.target.value)}
                      placeholder="Fallback model ID"
                      className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                    />
                  </div>
                )}
              </div>
            )}

            {tenantTestResult && (
              <div
                className={`rounded-xl border p-3 ${
                  tenantTestResult.ok
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                    : "border-rose-300 bg-rose-50 text-rose-900"
                }`}
              >
                <p className="font-semibold">
                  Test Result: {tenantTestResult.statusCategory} ({tenantTestResult.latencyMs}ms)
                </p>
                <p className="mt-0.5">
                  {tenantTestResult.ok
                    ? `Connected cleanly. Reply: "${tenantTestResult.replyPreview}"`
                    : tenantTestResult.error}
                </p>
              </div>
            )}

            {isOwner && (
              <div className="flex flex-wrap justify-end gap-2">
                {aiConfigMode === "BYOK" && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleTestTenantProvider()}
                    className="min-h-[36px] rounded-xl border border-burgundy bg-canvas px-4 py-2 font-semibold text-burgundy hover:bg-burgundy hover:text-white disabled:opacity-50"
                  >
                    {busyAction === "test_tenant_provider"
                      ? "Testing..."
                      : "Test Connection"}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="min-h-[36px] rounded-xl bg-burgundy px-5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {busyAction === "save_tenant_provider"
                    ? "Saving..."
                    : "Save AI Provider Settings"}
                </button>
              </div>
            )}
          </form>

          {/* Platform Administrator Global AI Config */}
          {canManagePlatform && (
            <form
              onSubmit={handleSavePlatformProvider}
              className="space-y-4 rounded-2xl border border-gold/50 bg-surface p-5 text-xs shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-base font-semibold text-ink">
                    Platform Administrator AI Engine (Global Option A Default)
                  </h3>
                  <p className="text-ink-muted">
                    Configure once for SaaS tenants using Platform AI under their membership plan.
                  </p>
                </div>
                <Badge variant={platEnabled ? "success" : "danger"}>
                  {platEnabled ? "Platform AI Enabled" : "Platform AI Paused"}
                </Badge>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block font-semibold text-ink">Platform Provider</label>
                  <select
                    value={platProvider}
                    onChange={(e) => {
                      const nextId = e.target.value as AiProviderId;
                      setPlatProvider(nextId);
                      const found = aiProviderCatalog.find((p) => p.id === nextId);
                      if (found?.models[0]) setPlatModel(found.models[0].id);
                    }}
                    className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  >
                    {aiProviderCatalog.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-ink">Platform Model</label>
                  {selectedPlatDesc && selectedPlatDesc.models.length > 1 ? (
                    <select
                      value={platModel}
                      onChange={(e) => setPlatModel(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                    >
                      {selectedPlatDesc.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={platModel}
                      onChange={(e) => setPlatModel(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                    />
                  )}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block font-semibold text-ink">
                    Platform Encrypted API Key{" "}
                    {platformAiConfig?.apiKeyMask && (
                      <span className="font-normal text-emerald-700">
                        (Saved: {platformAiConfig.apiKeyMask})
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={platApiKeyInput}
                    onChange={(e) => setPlatApiKeyInput(e.target.value)}
                    placeholder="Enter Platform AI key or rely on .env"
                    className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink">
                    Platform Custom Endpoint (Optional)
                  </label>
                  <input
                    type="url"
                    value={platCustomEndpoint}
                    onChange={(e) => setPlatCustomEndpoint(e.target.value)}
                    placeholder={selectedPlatDesc?.defaultBaseUrl}
                    className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={platEnabled}
                    onChange={(e) => setPlatEnabled(e.target.checked)}
                  />
                  Enable Platform AI globally
                </label>
                <label className="inline-flex items-center gap-2 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={platAllowFallback}
                    onChange={(e) => setPlatAllowFallback(e.target.checked)}
                  />
                  Allow automatic provider fallback
                </label>
              </div>

              {platTestResult && (
                <div
                  className={`rounded-xl border p-3 ${
                    platTestResult.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-rose-300 bg-rose-50 text-rose-900"
                  }`}
                >
                  <p className="font-semibold">
                    Platform Test: {platTestResult.statusCategory} ({platTestResult.latencyMs}ms)
                  </p>
                  <p className="mt-0.5">
                    {platTestResult.ok
                      ? `Connected cleanly (${platTestResult.replyPreview})`
                      : platTestResult.error}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleTestPlatformProvider()}
                  className="min-h-[36px] rounded-xl border border-burgundy px-4 py-2 font-semibold text-burgundy hover:bg-burgundy hover:text-white disabled:opacity-50"
                >
                  {busyAction === "test_platform_provider"
                    ? "Testing..."
                    : "Test Platform Connection"}
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="min-h-[36px] rounded-xl bg-burgundy px-5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  Save Platform AI Config
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: WHATSAPP CLOUD + MANUAL MODE + COEXISTENCE QR & INSTAGRAM */}
      {tab === "channels" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* WhatsApp Business Onboarding */}
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-serif text-base font-semibold text-ink">
                    WhatsApp Business Connection
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {whatsappConnection?.displayPhoneNumber ||
                      shop.whatsappPhoneNumber ||
                      "No WhatsApp Business number authorized yet"}
                  </p>
                </div>
              </div>
              <Badge
                variant={
                  whatsappConnection?.coexistenceActive || waConnected
                    ? "success"
                    : "neutral"
                }
              >
                {whatsappConnection?.connectionStatus ||
                  (waConnected ? "CONNECTED" : "NOT_CONNECTED")}
              </Badge>
            </div>

            {whatsappConnection?.coexistenceActive && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
                <strong>WhatsApp Business App Coexistence Active:</strong> Mobile
                app replies and Cloud API AI automation run together cleanly with{" "}
                <code>smb_message_echoes</code> human takeover detection.
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col justify-between rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs">
                <div>
                  <p className="font-semibold text-ink">
                    A. Connect WhatsApp Business (Standard Cloud API)
                  </p>
                  <p className="mt-1 text-ink-muted">
                    Uses official Meta Embedded Signup to create/select a Business
                    Portfolio, WABA, and verify a phone number.
                  </p>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      void handleLaunchWhatsAppEmbeddedSignup("CLOUD_API")
                    }
                    className="mt-3 min-h-[36px] w-full rounded-xl bg-burgundy px-3 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    Connect Cloud API
                  </button>
                )}
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-burgundy/40 bg-burgundy/5 p-3.5 text-xs">
                <div>
                  <p className="inline-flex items-center gap-1.5 font-semibold text-ink">
                    <QrCode className="h-3.5 w-3.5 text-burgundy" />
                    B. Connect Existing WhatsApp Business App (Official QR)
                  </p>
                  <p className="mt-1 text-ink-muted">
                    Opens Meta Coexistence Embedded Signup (
                    <code>whatsapp_business_app_onboarding</code>). Meta renders
                    the official QR / verification flow if eligible—never a fake
                    or scraped QR.
                  </p>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      void handleLaunchWhatsAppEmbeddedSignup("COEXISTENCE_QR")
                    }
                    className="mt-3 min-h-[36px] w-full rounded-xl border border-burgundy bg-surface px-3 py-2 font-semibold text-burgundy hover:bg-burgundy hover:text-white disabled:opacity-50"
                  >
                    Connect Existing App (QR)
                  </button>
                )}
              </div>
            </div>

            {waOnboardingInfo && (
              <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                {waOnboardingInfo.error && (
                  <p className="font-semibold text-rose-900">
                    {waOnboardingInfo.error}
                  </p>
                )}
                <p className="font-semibold">
                  Meta {waOnboardingInfo.mode === "COEXISTENCE_QR" ? "Coexistence QR" : "Cloud API"}{" "}
                  Rules &amp; Prerequisites:
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  {waOnboardingInfo.prerequisites.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs">
              <button
                type="button"
                onClick={() => onNavigate("whatsapp-inbox")}
                className="min-h-[34px] font-semibold text-burgundy hover:underline"
              >
                Open WhatsApp Inbox →
              </button>
              {isOwner && whatsappConnection && (
                <button
                  type="button"
                  onClick={() => void onDisconnectWhatsApp()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-300 px-3 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Disconnect WhatsApp
                </button>
              )}
            </div>

            {/* Low-Cost Manual App Mode vs Cloud API & WhatsApp Cost Controls */}
            <form
              onSubmit={handleSaveWhatsAppCostControls}
              className="space-y-3 border-t border-border-subtle pt-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-ink">
                  WhatsApp Cost Controls &amp; Low-Cost Mode
                </h3>
                <Badge variant={waMessagingMode === "MANUAL_APP" ? "gold" : "neutral"}>
                  {waMessagingMode === "MANUAL_APP"
                    ? "WhatsApp Business App — Manual Mode"
                    : "Official Cloud API Mode"}
                </Badge>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!isOwner}
                  onClick={() => setWaMessagingMode("CLOUD_API")}
                  className={`rounded-xl border p-3 text-left transition ${
                    waMessagingMode === "CLOUD_API"
                      ? "border-burgundy bg-burgundy/10"
                      : "border-border-subtle bg-canvas"
                  }`}
                >
                  <p className="font-semibold text-ink">
                    Official Cloud API Automation
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Enables automated replies via your Own AI engine. Meta platform
                    charges still apply per Meta pricing outside free 24h customer-initiated
                    service quota.
                  </p>
                </button>
                <button
                  type="button"
                  disabled={!isOwner}
                  onClick={() => setWaMessagingMode("MANUAL_APP")}
                  className={`rounded-xl border p-3 text-left transition ${
                    waMessagingMode === "MANUAL_APP"
                      ? "border-burgundy bg-burgundy/10"
                      : "border-border-subtle bg-canvas"
                  }`}
                >
                  <p className="font-semibold text-ink">
                    WhatsApp Business App — Manual Mode
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Manage conversations manually without paid Cloud API sends.{" "}
                    <strong>Automated API AI replies are OFF in this mode.</strong>
                  </p>
                </button>
              </div>

              <div className="grid gap-2 rounded-xl border border-border-subtle bg-canvas p-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={waSupportWindowOnly}
                    onChange={(e) => setWaSupportWindowOnly(e.target.checked)}
                  />
                  <span>
                    Restrict AI replies strictly inside the free 24h customer-initiated service window
                  </span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={waDisableMarketing}
                    onChange={(e) => setWaDisableMarketing(e.target.checked)}
                  />
                  <span>Disable paid marketing messages</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={waDisableTemplates}
                    onChange={(e) => setWaDisableTemplates(e.target.checked)}
                  />
                  <span>Disable unnecessary outbound utility templates</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={waPauseOnBudgetLimit}
                    onChange={(e) => setWaPauseOnBudgetLimit(e.target.checked)}
                  />
                  <span>Pause Cloud API sends automatically when WhatsApp budget limit is reached</span>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold text-ink">
                    Monthly WA Budget (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={!isOwner}
                    value={waMonthlyBudgetInr}
                    onChange={(e) => setWaMonthlyBudgetInr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink">Alert (%)</label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    disabled={!isOwner}
                    value={waBudgetAlertPercent}
                    onChange={(e) => setWaBudgetAlertPercent(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink">Free Quota Ref</label>
                  <input
                    type="number"
                    min={0}
                    disabled={!isOwner}
                    value={waFreeQuota}
                    onChange={(e) => setWaFreeQuota(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-ink"
                  />
                </div>
              </div>

              {isOwner && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="min-h-[34px] rounded-xl bg-burgundy px-4 py-1.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {busyAction === "save_wa_costs"
                      ? "Saving..."
                      : "Save WhatsApp Cost Controls"}
                  </button>
                </div>
              )}
            </form>
          </div>

          {/* Instagram Professional OAuth Connection */}
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold text-white">
                  <Camera className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-serif text-base font-semibold text-ink">
                    Instagram Professional Connection
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {instagramConnection?.instagramUsername
                      ? `@${instagramConnection.instagramUsername}`
                      : "Official Meta OAuth (Business/Creator only — never password or QR)"}
                  </p>
                </div>
              </div>
              <Badge variant={igConnected ? "success" : "neutral"}>
                {instagramConnection?.connectionStatus ||
                  (igConnected ? "CONNECTED" : "NOT_CONNECTED")}
              </Badge>
            </div>

            <div className="space-y-1.5 rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs text-ink-muted">
              <p className="font-semibold text-ink">
                Uses Your Selected Own AI Engine — Zero Meta AI Dependency
              </p>
              <p className="break-words">
                Required Meta permissions: <code>instagram_business_basic</code>,{" "}
                <code>instagram_business_manage_messages</code>,{" "}
                <code>instagram_business_manage_comments</code> (or Page-linked Facebook
                Login). Requires an Instagram Professional (Business/Creator) account and
                Meta App Review for live multi-tenant public access.
              </p>
            </div>

            {isOwner && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void (async () => {
                      const res = await onStartInstagramOAuth("INSTAGRAM_LOGIN");
                      if (res.url) window.location.assign(res.url);
                      else setErrorMsg(res.error || "Meta Instagram OAuth credentials unset.");
                    })()
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {igConnected ? "Reconnect Instagram OAuth" : "Connect Instagram"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void (async () => {
                      const res = await onStartInstagramOAuth("FACEBOOK_LOGIN");
                      if (res.url) window.location.assign(res.url);
                      else setErrorMsg(res.error || "Meta App credentials unset.");
                    })()
                  }
                  className="min-h-[36px] rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:border-burgundy"
                >
                  Facebook Login
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs">
              <button
                type="button"
                onClick={() => onNavigate("instagram")}
                className="min-h-[34px] font-semibold text-burgundy hover:underline"
              >
                Open Instagram Inbox &amp; Comments →
              </button>
              {isOwner && instagramConnection && (
                <button
                  type="button"
                  onClick={() => void onDisconnectInstagram()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-300 px-3 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Disconnect Instagram
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SHARED AI BRAIN, PRICING LOCKS & CUSTOM CAKE SAFETY */}
      {tab === "brain" && (
        <form
          onSubmit={handleSaveBrainSettings}
          className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs"
        >
          <div className="rounded-xl border border-gold/40 bg-gold-soft/50 p-3.5">
            <p className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Lock className="h-4 w-4 text-gold" />
              Custom Cake Pricing Lock (Always On &amp; Non-Bypassable)
            </p>
            <p className="mt-1 text-ink-muted">
              AI collects design notes, reference cake photos, flavor, weight if
              known, date &amp; time, and sends requests directly to Custom Cake
              Requests for bakery owner quotation approval. AI never invents or
              calculates custom cake prices.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5">
              <input
                type="checkbox"
                disabled={!isOwner || !entitled}
                checked={aiAutomationEnabled}
                onChange={(e) => setAiAutomationEnabled(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-ink">
                  Enable Shared Bakery AI Automation (WhatsApp + Instagram)
                </p>
                <p className="text-ink-muted">
                  {entitled
                    ? "Active membership verified. Switch ON to answer customer inquiries."
                    : "Locked until eligible membership payment is verified."}
                </p>
              </div>
            </label>

            <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
              <label className="block font-semibold text-ink">
                AI Reply Mode
              </label>
              <select
                disabled={!isOwner}
                value={aiReplyMode}
                onChange={(e) =>
                  setAiReplyMode(e.target.value as InstagramReplyMode)
                }
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
              >
                <option value="MANUAL_APPROVAL">
                  Manual Approval Mode (Queue drafts for owner review)
                </option>
                <option value="AUTO_REPLY">
                  Automatic Mode (Auto-send within Meta 24h window)
                </option>
              </select>
            </div>
          </div>

          {/* 3 Catalog Price Sharing Options */}
          <div className="space-y-2">
            <label className="block font-semibold text-ink">
              Catalog Price-Sharing Policy (Enforced in Backend)
            </label>
            <div className="grid gap-3 md:grid-cols-3">
              {(
                [
                  {
                    id: "AUTO",
                    title: "A. Automatic Price Sharing",
                    desc: "Share exact saved INR DB catalog price when present; missing prices never revealed.",
                  },
                  {
                    id: "HIDDEN",
                    title: "B. Hide All Prices",
                    desc: "AI never shares any catalog prices and refers price inquiries to the bakery team.",
                  },
                  {
                    id: "APPROVAL_REQUIRED",
                    title: "C. Owner Approval Required",
                    desc: "AI asks owner approval before revealing catalog prices in customer replies.",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isOwner}
                  onClick={() => setPriceSharingMode(opt.id)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    priceSharingMode === opt.id
                      ? "border-burgundy bg-burgundy/10"
                      : "border-border-subtle bg-canvas"
                  }`}
                >
                  <p className="font-semibold text-ink">{opt.title}</p>
                  <p className="mt-1 text-ink-muted">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block font-semibold text-ink">
                Active AI Engine &amp; Model ({aiConfigMode === "BYOK" ? "BYOK" : "Platform AI"})
              </label>
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink">
                <span className="truncate">
                  {activeEffectiveProvider} · <strong>{activeEffectiveModel}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setTab("providers")}
                  className="shrink-0 font-semibold text-burgundy hover:underline"
                >
                  Change Provider →
                </button>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-ink">
                Supported Languages
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={supportedLanguages}
                onChange={(e) => setSupportedLanguages(e.target.value)}
                placeholder="English, Hindi, Hinglish"
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-ink">
              Bakery Greeting Message
            </label>
            <textarea
              rows={2}
              disabled={!isOwner}
              value={greetingMessage}
              onChange={(e) => setGreetingMessage(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
            />
          </div>

          {isOwner && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busyAction === "save_brain"}
                className="min-h-[38px] rounded-xl bg-burgundy px-5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                {busyAction === "save_brain"
                  ? "Saving..."
                  : "Save AI Brain & Price Rules"}
              </button>
            </div>
          )}
        </form>
      )}

      {/* TAB 4: BAKERY BUSINESS KNOWLEDGE & CATALOG PREVIEW */}
      {tab === "knowledge" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveKnowledgeSettings}
            className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs"
          >
            <h2 className="font-serif text-lg font-semibold text-ink">
              Verified Bakery Profile &amp; Policies
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="block font-semibold text-ink">
                  Bakery Address
                </label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">
                  Opening Hours
                </label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">
                  Delivery Areas
                </label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={deliveryAreas}
                  onChange={(e) => setDeliveryAreas(e.target.value)}
                  placeholder="e.g. South Delhi, Gurugram within 12km"
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">
                  Pickup Policy
                </label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={pickupPolicy}
                  onChange={(e) => setPickupPolicy(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">
                  Owner-Configured Payment Instructions
                </label>
                <textarea
                  rows={2}
                  disabled={!isOwner}
                  value={paymentInstructions}
                  onChange={(e) => setPaymentInstructions(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">
                  Cancellation / Lead-Time Business Policies
                </label>
                <textarea
                  rows={2}
                  disabled={!isOwner}
                  value={businessPolicies}
                  onChange={(e) => setBusinessPolicies(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-ink">
                  Bakery Business Description
                </label>
                <textarea
                  rows={2}
                  disabled={!isOwner}
                  value={businessDescription}
                  onChange={(e) => setBusinessDescription(e.target.value)}
                  placeholder="Describe your bakery specialty, celebration cakes, artisan pastries, etc."
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-ink">
                  Frequently Asked Questions (FAQ)
                </label>
                <textarea
                  rows={4}
                  disabled={!isOwner}
                  value={faqText}
                  onChange={(e) => setFaqText(e.target.value)}
                  placeholder="Q: Do you bake eggless? A: Yes..."
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                />
              </div>
            </div>
            {isOwner && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyAction === "save_knowledge"}
                  className="min-h-[38px] rounded-xl bg-burgundy px-5 py-2 font-semibold text-white disabled:opacity-50"
                >
                  Save Business Knowledge
                </button>
              </div>
            )}
          </form>

          <div className="rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-base font-semibold text-ink">
                AI Product Catalog Knowledge ({products.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate("products")}
                className="min-h-[34px] font-semibold text-burgundy hover:underline"
              >
                Edit Products &amp; Flavors →
              </button>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((p) => {
                const missingPrice =
                  p.priceOnRequest || p.isCustomOnly || p.price <= 0;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-border-subtle bg-canvas p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-ink">{p.name}</p>
                      <Badge variant={missingPrice ? "warning" : "success"}>
                        {missingPrice
                          ? "Price on Request"
                          : formatCurrency(p.price, shop.currency)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {p.unit}
                      {p.isEggless ? " · Eggless" : ""}
                      {p.flavors ? ` · Flavors: ${p.flavors}` : ""}
                      {p.weights ? ` · Weights: ${p.weights}` : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: TEST ASSISTANT & HUMAN HANDOVER */}
      {tab === "sandbox" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 font-serif text-base font-semibold text-ink">
                <Sparkles className="h-4 w-4 text-gold" />
                Test Shared Bakery AI Brain
              </h2>
              <Badge variant={activeEffectiveConfigured ? "success" : "warning"}>
                {activeEffectiveConfigured
                  ? `Ready · ${activeEffectiveProvider} / ${activeEffectiveModel}`
                  : `Key Unset · ${activeEffectiveProvider} (${aiConfigMode})`}
              </Badge>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PROMPTS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSandboxPrompt(sp)}
                  className="min-h-[32px] rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-left text-[11px] text-ink-muted hover:border-burgundy hover:text-ink"
                >
                  {sp}
                </button>
              ))}
            </div>

            <form onSubmit={handleRunSandbox} className="space-y-2">
              <textarea
                rows={3}
                value={sandboxPrompt}
                onChange={(e) => setSandboxPrompt(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
              <button
                type="submit"
                disabled={busyAction === "sandbox"}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-burgundy px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${busyAction === "sandbox" ? "animate-spin" : ""}`}
                />
                Run Shared AI Check
              </button>
            </form>

            {sandboxResult && (
              <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3.5">
                {sandboxResult.error ? (
                  <p className="font-medium text-rose-800">{sandboxResult.error}</p>
                ) : (
                  <>
                    <p className="whitespace-pre-wrap text-ink">
                      {sandboxResult.reply}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {sandboxResult.providerUsed && (
                        <Badge variant="burgundy">
                          {sandboxResult.providerUsed} · {sandboxResult.modelUsed}
                        </Badge>
                      )}
                      {sandboxResult.customCakeIntentDetected && (
                        <Badge variant="gold">Custom Cake Lock Applied</Badge>
                      )}
                      {sandboxResult.humanHandoverRequested && (
                        <Badge variant="warning">Human Handover Triggered</Badge>
                      )}
                      {sandboxResult.priceApprovalRequired && (
                        <Badge variant="warning">Owner Price Approval Required</Badge>
                      )}
                      {sandboxResult.usage && (
                        <Badge variant="neutral">
                          {sandboxResult.usage.totalTokens} tokens
                        </Badge>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
            <h2 className="inline-flex items-center gap-2 font-serif text-base font-semibold text-ink">
              <UserCheck className="h-4 w-4 text-burgundy" />
              Human Handover Queue ({pausedWaThreads.length + pausedIgThreads.length})
            </h2>
            <p className="text-ink-muted">
              Conversations paused for real employee replies. Automated AI never
              sends messages while Human Handover is active.
            </p>
            {pausedWaThreads.length === 0 && pausedIgThreads.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-subtle p-4 text-center text-ink-muted">
                No conversations waiting in human handover right now.
              </p>
            ) : (
              <div className="space-y-2">
                {pausedWaThreads.map((wa) => (
                  <div
                    key={wa.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        WhatsApp · {wa.customerName}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {wa.customerPhone}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onToggleWaAiPaused(wa.id)}
                        className="min-h-[32px] rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-semibold text-ink"
                      >
                        Resume AI
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate("whatsapp-inbox")}
                        className="min-h-[32px] rounded-lg bg-burgundy px-2.5 py-1 font-semibold text-white"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))}
                {pausedIgThreads.map((ig) => (
                  <div
                    key={ig.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        Instagram ·{" "}
                        {ig.participantUsername
                          ? `@${ig.participantUsername}`
                          : ig.participantName}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onToggleIgAiPaused(ig.id, false)}
                        className="min-h-[32px] rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-semibold text-ink"
                      >
                        Resume AI
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate("instagram")}
                        className="min-h-[32px] rounded-lg bg-burgundy px-2.5 py-1 font-semibold text-white"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
