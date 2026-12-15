"use client";

import React, { useState } from "react";
import {
  Bot,
  Camera,
  CheckCircle2,
  Cpu,
  Globe,
  MessageCircle,
  QrCode,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { InstagramIntegrationView } from "@/components/dashboard/InstagramIntegrationView";
import type { ManageAssistantView } from "@/components/dashboard/ManageAssistantView";
import { WebsiteIntegrationView } from "@/components/dashboard/WebsiteIntegrationView";
import { Badge } from "@/components/ui/Badge";
import { SectionHeader } from "@/components/ui/SectionHeader";
import type {
  AiProviderDescriptor,
  InstagramComment,
  InstagramConnectionView,
  InstagramConversation,
  IntegrationStatusView,
  Order,
  PlatformAiConfigView,
  Product,
  Shop,
  TeamMemberOption,
  UserRole,
  WebsiteIntegrationView as WebsiteIntegrationData,
  WhatsAppConnectionView,
  WhatsAppOnboardingMode,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

export type IntegrationsTabId = "whatsapp" | "instagram" | "website" | "ai";

type IgProps = React.ComponentProps<typeof InstagramIntegrationView>;
type WebProps = React.ComponentProps<typeof WebsiteIntegrationView>;
type AssistantProps = React.ComponentProps<typeof ManageAssistantView>;

interface IntegrationsViewProps {
  shop: Shop;
  userRole: UserRole;
  integrations: IntegrationStatusView | null;
  whatsappConnection: WhatsAppConnectionView | null;
  instagramConnection: InstagramConnectionView | null;
  instagramConversations: InstagramConversation[];
  instagramComments: InstagramComment[];
  teamMembers: TeamMemberOption[];
  products: Product[];
  orders: Order[];
  websiteIntegration: WebsiteIntegrationData | null;
  platformAiConfig: PlatformAiConfigView | null;
  aiProviderCatalog: AiProviderDescriptor[];
  canManagePlatform: boolean;
  nowMs: number;
  initialTab?: IntegrationsTabId;
  onStartWhatsAppOnboarding: AssistantProps["onStartWhatsAppOnboarding"];
  onCompleteWhatsAppOnboarding: AssistantProps["onCompleteWhatsAppOnboarding"];
  onDisconnectWhatsApp: () => Promise<void>;
  onStartInstagramOAuth: IgProps["onStartOAuth"];
  onRefreshInstagramToken: IgProps["onRefreshToken"];
  onSyncInstagram: IgProps["onSyncInstagram"];
  onDisconnectInstagram: IgProps["onDisconnectInstagram"];
  onUpdateInstagramConversation: IgProps["onUpdateConversation"];
  onSendInstagramReply: IgProps["onSendReply"];
  onGenerateInstagramAiDraft: IgProps["onGenerateAiDraft"];
  onSyncInstagramComments: IgProps["onSyncComments"];
  onReplyInstagramComment: IgProps["onReplyComment"];
  onConvertInstagramInquiryToOrder: IgProps["onConvertInquiryToOrder"];
  onSaveWebsiteConfig: WebProps["onSaveWebsiteConfig"];
  onTestAndSyncWebsite: WebProps["onTestAndSyncWebsite"];
  onStartShopifyOAuth: WebProps["onStartShopifyOAuth"];
  onDisconnectWebsite: WebProps["onDisconnectWebsite"];
  onSaveMiniSite: WebProps["onSaveMiniSite"];
  onUpdateOrderStatus: WebProps["onUpdateOrderStatus"];
  onToggleProductAvailability: WebProps["onToggleProductAvailability"];
  onUpdateShopSettings: IgProps["onUpdateShopSettings"];
  onInspectOrder: WebProps["onInspectOrder"];
  onOpenAiProviderConfig: () => void;
  onNavigate: (section: DashboardSectionId) => void;
}

export function IntegrationsView({
  shop,
  userRole,
  integrations,
  whatsappConnection,
  instagramConnection,
  instagramConversations,
  instagramComments,
  teamMembers,
  products,
  orders,
  websiteIntegration,
  platformAiConfig,
  aiProviderCatalog,
  canManagePlatform,
  nowMs,
  initialTab = "whatsapp",
  onStartWhatsAppOnboarding,
  onDisconnectWhatsApp,
  onStartInstagramOAuth,
  onRefreshInstagramToken,
  onSyncInstagram,
  onDisconnectInstagram,
  onUpdateInstagramConversation,
  onSendInstagramReply,
  onGenerateInstagramAiDraft,
  onSyncInstagramComments,
  onReplyInstagramComment,
  onConvertInstagramInquiryToOrder,
  onSaveWebsiteConfig,
  onTestAndSyncWebsite,
  onStartShopifyOAuth,
  onDisconnectWebsite,
  onSaveMiniSite,
  onUpdateOrderStatus,
  onToggleProductAvailability,
  onUpdateShopSettings,
  onInspectOrder,
  onOpenAiProviderConfig,
  onNavigate,
}: IntegrationsViewProps) {
  const [activeTab, setActiveTab] = useState<IntegrationsTabId>(initialTab);
  const [busyWa, setBusyWa] = useState(false);
  const [waBanner, setWaBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [waPrerequisites, setWaPrerequisites] = useState<string[]>([]);

  const isOwner = userRole === "OWNER";
  const waConnected =
    Boolean(whatsappConnection?.connectionStatus === "CONNECTED") ||
    Boolean(shop.whatsappConnected);
  const igConnected =
    Boolean(instagramConnection?.connectionStatus === "CONNECTED") ||
    Boolean(shop.instagramConnected);
  const webConnected = Boolean(websiteIntegration?.connectionVerified);
  const aiMode = shop.aiConfigMode || "PLATFORM_MANAGED";
  const aiHasKey =
    aiMode === "BYOK"
      ? Boolean(shop.hasAiApiKey)
      : Boolean(platformAiConfig?.hasApiKey || integrations?.ai?.configured);
  const aiProviderName =
    aiProviderCatalog.find(
      (p) =>
        p.id ===
        (aiMode === "BYOK" ? shop.aiProvider : platformAiConfig?.provider)
    )?.label ||
    (aiMode === "BYOK" ? shop.aiProvider : platformAiConfig?.provider) ||
    "Configured in AI Engine";

  const handleLaunchWa = async (mode: WhatsAppOnboardingMode) => {
    setBusyWa(true);
    setWaBanner(null);
    setWaPrerequisites([]);
    const res = await onStartWhatsAppOnboarding(mode);
    setBusyWa(false);
    if (!res.configured) {
      setWaPrerequisites(res.prerequisites || []);
      setWaBanner({
        type: "error",
        text:
          res.error ||
          "Meta WhatsApp Business Embedded Signup environment credentials are not configured.",
      });
      return;
    }
    setWaBanner({
      type: "success",
      text: `Meta Embedded Signup initialized (mode: ${mode}). Complete authorization in the official Meta window.`,
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Integrations"
        subtitle="Connect WhatsApp Business, Instagram Professional, your bakery storefront website, and your Own AI Engine provider. Connection states reflect live backend records only."
      />

      {/* Quick Connection Status Overview Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTab("whatsapp")}
          className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
            activeTab === "whatsapp"
              ? "border-burgundy bg-burgundy-soft/70"
              : "border-border-subtle bg-surface hover:border-burgundy"
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-ink">WhatsApp Business</p>
            <p className="mt-1 text-[11px] text-ink-muted">
              {whatsappConnection?.displayPhoneNumber ||
                shop.whatsappPhoneNumber ||
                "Not connected"}
            </p>
          </div>
          <Badge variant={waConnected ? "success" : "neutral"}>
            {waConnected ? "Connected" : "Unconfigured"}
          </Badge>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("instagram")}
          className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
            activeTab === "instagram"
              ? "border-burgundy bg-burgundy-soft/70"
              : "border-border-subtle bg-surface hover:border-burgundy"
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-ink">Instagram</p>
            <p className="mt-1 text-[11px] text-ink-muted">
              {instagramConnection?.instagramUsername
                ? `@${instagramConnection.instagramUsername}`
                : shop.instagramHandle || "Not connected"}
            </p>
          </div>
          <Badge variant={igConnected ? "success" : "neutral"}>
            {igConnected ? "Connected" : "Unconfigured"}
          </Badge>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("website")}
          className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
            activeTab === "website"
              ? "border-burgundy bg-burgundy-soft/70"
              : "border-border-subtle bg-surface hover:border-burgundy"
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-ink">
              Website &amp; Mini-Site
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              {websiteIntegration?.siteUrl ||
                (shop.miniSiteEnabled ? `/shop/${shop.slug}` : "Not connected")}
            </p>
          </div>
          <Badge
            variant={
              webConnected
                ? "success"
                : shop.miniSiteEnabled
                  ? "burgundy"
                  : "neutral"
            }
          >
            {webConnected
              ? "Synced"
              : shop.miniSiteEnabled
                ? "Mini-Site Live"
                : "Not Linked"}
          </Badge>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("ai")}
          className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
            activeTab === "ai"
              ? "border-burgundy bg-burgundy-soft/70"
              : "border-border-subtle bg-surface hover:border-burgundy"
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-ink">AI Provider Engine</p>
            <p className="mt-1 text-[11px] text-ink-muted">{aiProviderName}</p>
          </div>
          <Badge variant={aiHasKey ? "success" : "warning"}>
            {aiHasKey ? "Key Saved" : "No Key"}
          </Badge>
        </button>
      </div>

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-border-subtle bg-surface p-1.5 shadow-xs">
        {(
          [
            {
              id: "whatsapp",
              label: "WhatsApp Integration",
              icon: MessageCircle,
            },
            { id: "instagram", label: "Instagram Integration", icon: Camera },
            { id: "website", label: "Website Integration", icon: Globe },
            { id: "ai", label: "AI Provider Integration", icon: Cpu },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? "bg-burgundy text-white shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. WHATSAPP INTEGRATION */}
      {activeTab === "whatsapp" && (
        <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-burgundy text-white">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-serif text-lg font-semibold text-ink">
                  WhatsApp Business Cloud &amp; Coexistence QR
                </h2>
                <p className="text-xs text-ink-muted">
                  Official Meta Embedded Signup connection scoped strictly to{" "}
                  {shop.name}. Never stores WhatsApp passwords or unofficial
                  scrapers.
                </p>
              </div>
            </div>
            <Badge variant={waConnected ? "success" : "neutral"}>
              {whatsappConnection?.connectionStatus ||
                (waConnected ? "CONNECTED" : "NOT_CONNECTED")}
            </Badge>
          </div>

          {waBanner && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                waBanner.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              {waBanner.text}
            </div>
          )}

          {whatsappConnection?.lastError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Last API error: {whatsappConnection.lastError}</span>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col justify-between rounded-xl border border-border-subtle bg-canvas p-4 text-xs">
              <div>
                <p className="font-semibold text-ink">
                  Cloud API Onboarding (Official Meta Flow)
                </p>
                <p className="mt-1 text-ink-muted">
                  Authorize a WhatsApp Business Account &amp; phone number ID
                  directly through Meta Embedded Signup.
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  disabled={busyWa}
                  onClick={() => void handleLaunchWa("CLOUD_API")}
                  className="mt-3 min-h-[38px] rounded-xl bg-burgundy px-3.5 py-2 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
                >
                  {waConnected
                    ? "Reconnect Cloud API"
                    : "Connect WhatsApp Cloud API"}
                </button>
              )}
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border-subtle bg-canvas p-4 text-xs">
              <div>
                <p className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <QrCode className="h-3.5 w-3.5 text-burgundy" />
                  Existing WhatsApp Business App Coexistence (Official QR)
                </p>
                <p className="mt-1 text-ink-muted">
                  Uses official Meta Coexistence onboarding when Meta app config
                  is provisioned so mobile replies auto-pause AI.
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  disabled={busyWa}
                  onClick={() => void handleLaunchWa("COEXISTENCE_QR")}
                  className="mt-3 min-h-[38px] rounded-xl border border-burgundy bg-surface px-3.5 py-2 font-semibold text-burgundy hover:bg-burgundy hover:text-white disabled:opacity-50"
                >
                  Connect Existing App (QR)
                </button>
              )}
            </div>
          </div>

          {waPrerequisites.length > 0 && (
            <div className="rounded-xl border border-gold/40 bg-gold-soft p-3.5 text-xs text-ink">
              <p className="font-semibold">Meta Prerequisites Required:</p>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-muted">
                {waPrerequisites.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs">
            <button
              type="button"
              onClick={() => onNavigate("unified-inbox")}
              className="min-h-[34px] font-semibold text-burgundy hover:underline"
            >
              Open WhatsApp Chats in Unified Inbox →
            </button>
            {isOwner && (waConnected || whatsappConnection) && (
              <button
                type="button"
                disabled={busyWa}
                onClick={async () => {
                  setBusyWa(true);
                  await onDisconnectWhatsApp();
                  setBusyWa(false);
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 px-3 py-1 font-semibold text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Disconnect WhatsApp
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. INSTAGRAM INTEGRATION */}
      {activeTab === "instagram" && (
        <InstagramIntegrationView
          shop={shop}
          userRole={userRole}
          connection={instagramConnection}
          conversations={instagramConversations}
          comments={instagramComments}
          teamMembers={teamMembers}
          products={products}
          integrations={integrations}
          nowMs={nowMs}
          onStartOAuth={onStartInstagramOAuth}
          onRefreshToken={onRefreshInstagramToken}
          onSyncInstagram={onSyncInstagram}
          onDisconnectInstagram={onDisconnectInstagram}
          onUpdateConversation={onUpdateInstagramConversation}
          onSendReply={onSendInstagramReply}
          onGenerateAiDraft={onGenerateInstagramAiDraft}
          onSyncComments={onSyncInstagramComments}
          onReplyComment={onReplyInstagramComment}
          onConvertInquiryToOrder={onConvertInstagramInquiryToOrder}
          onUpdateShopSettings={onUpdateShopSettings}
          onInspectOrder={onInspectOrder}
          onNavigate={onNavigate}
        />
      )}

      {/* 3. WEBSITE INTEGRATION */}
      {activeTab === "website" && (
        <WebsiteIntegrationView
          shop={shop}
          userRole={userRole}
          integration={websiteIntegration}
          integrations={integrations}
          products={products}
          orders={orders}
          onSaveWebsiteConfig={onSaveWebsiteConfig}
          onTestAndSyncWebsite={onTestAndSyncWebsite}
          onStartShopifyOAuth={onStartShopifyOAuth}
          onDisconnectWebsite={onDisconnectWebsite}
          onSaveMiniSite={onSaveMiniSite}
          onUpdateOrderStatus={onUpdateOrderStatus}
          onToggleProductAvailability={onToggleProductAvailability}
          onNavigate={onNavigate}
          onInspectOrder={onInspectOrder}
        />
      )}

      {/* 4. AI PROVIDER INTEGRATION SUMMARY + SECURE LINK TO CONFIGURE */}
      {activeTab === "ai" && (
        <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs text-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-burgundy text-white">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Own AI Provider Engine (No Meta AI Dependency)
                </h2>
                <p className="text-ink-muted">
                  Supports OpenAI, Google Gemini, DeepSeek, Anthropic Claude,
                  and OpenAI-compatible self-hosted endpoints with encrypted key
                  storage.
                </p>
              </div>
            </div>
            <Badge variant={aiHasKey ? "success" : "warning"}>
              {aiHasKey ? "API Key Encrypted" : "API Key Required"}
            </Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
              <p className="text-ink-muted">Active Mode</p>
              <p className="mt-1 font-semibold text-ink">
                {aiMode === "BYOK" ? "Bakery BYOK Key" : "Platform Managed"}
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
              <p className="text-ink-muted">Selected Provider &amp; Model</p>
              <p className="mt-1 font-semibold text-ink">
                {aiProviderName} ·{" "}
                {(aiMode === "BYOK"
                  ? shop.aiModel
                  : platformAiConfig?.model) || "Unset"}
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
              <p className="text-ink-muted">Last Verified Test</p>
              <p className="mt-1 inline-flex items-center gap-1 font-semibold text-ink">
                <CheckCircle2 className="h-3.5 w-3.5 text-burgundy" />
                {(aiMode === "BYOK"
                  ? shop.aiLastTestStatus
                  : platformAiConfig?.lastTestStatus) || "NOT_TESTED"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
            <p className="text-ink-muted">
              Secret API keys are encrypted at rest and never exposed in
              plaintext in the browser.
              {canManagePlatform
                ? " Super Admin global AI settings unlocked."
                : ""}
            </p>
            <button
              type="button"
              onClick={onOpenAiProviderConfig}
              className="min-h-[38px] rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover"
            >
              Configure &amp; Test AI Provider
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
