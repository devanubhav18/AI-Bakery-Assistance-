"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { formatCurrency, formatTimeIN } from "@/lib/currency";
import type {
  InstagramCategoryTag,
  InstagramComment,
  InstagramConnectionView,
  InstagramConversation,
  InstagramConversationStatus,
  InstagramOAuthProvider,
  InstagramReplyMode,
  IntegrationStatusView,
  Product,
  Shop,
  TeamMemberOption,
  UserRole,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface InstagramIntegrationViewProps {
  shop: Shop;
  userRole: UserRole;
  connection: InstagramConnectionView | null;
  conversations: InstagramConversation[];
  comments: InstagramComment[];
  teamMembers: TeamMemberOption[];
  products: Product[];
  integrations: IntegrationStatusView | null;
  nowMs: number;
  onStartOAuth: (provider: InstagramOAuthProvider) => Promise<{
    url?: string;
    error?: string;
  }>;
  onRefreshToken: () => Promise<{ ok: boolean; error?: string }>;
  onSyncInstagram: () => Promise<{
    ok: boolean;
    error?: string;
    conversationsSynced?: number;
  }>;
  onDisconnectInstagram: () => Promise<void>;
  onUpdateConversation: (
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
  ) => Promise<void>;
  onSendReply: (
    conversationId: string,
    body: string,
    options?: { useHumanAgentTag?: boolean; approveAiDraft?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  onGenerateAiDraft: (
    conversationId: string
  ) => Promise<{ ok: boolean; draft?: string; error?: string }>;
  onSyncComments: () => Promise<{
    ok: boolean;
    commentsSynced?: number;
    error?: string;
  }>;
  onReplyComment: (
    commentId: string,
    mode: "PUBLIC" | "PRIVATE",
    text: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onConvertInquiryToOrder: (
    conversationId: string,
    payload: {
      customerName: string;
      customerPhone: string;
      fulfillmentType: "PICKUP" | "DELIVERY";
      scheduledFor: string;
      customerNotes: string;
      items: { productId: string; quantity: number }[];
    }
  ) => Promise<{ orderId?: string; error?: string }>;
  onUpdateShopSettings: (updates: Partial<Shop>) => Promise<void>;
  onInspectOrder: (orderId: string) => void;
  onNavigate: (section: DashboardSectionId) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_TABS: { value: "ALL" | InstagramConversationStatus; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "OPEN", label: "Open" },
  { value: "INQUIRY", label: "Inquiries" },
  { value: "ORDER_PENDING", label: "Order Pending" },
  { value: "WAITING_FOR_OWNER", label: "Waiting Owner" },
  { value: "RESOLVED", label: "Resolved" },
  { value: "ARCHIVED", label: "Archived" },
];

const TAG_OPTIONS: InstagramCategoryTag[] = [
  "GENERAL",
  "ORDER_INQUIRY",
  "CUSTOM_CAKE",
  "SUPPORT",
  "VIP",
];

function formatConnectionBadge(status?: InstagramConnectionView["connectionStatus"]) {
  switch (status) {
    case "CONNECTED":
      return <Badge variant="success">Connected via Meta OAuth</Badge>;
    case "TOKEN_EXPIRED":
      return <Badge variant="danger">Token Expired</Badge>;
    case "PERMISSION_MISSING":
      return <Badge variant="danger">Permissions Missing</Badge>;
    case "ERROR":
      return <Badge variant="danger">Connection Error</Badge>;
    default:
      return <Badge variant="neutral">Not Connected</Badge>;
  }
}

export function InstagramIntegrationView({
  shop,
  userRole,
  connection,
  conversations,
  comments,
  teamMembers,
  products,
  integrations,
  nowMs,
  onStartOAuth,
  onRefreshToken,
  onSyncInstagram,
  onDisconnectInstagram,
  onUpdateConversation,
  onSendReply,
  onGenerateAiDraft,
  onSyncComments,
  onReplyComment,
  onConvertInquiryToOrder,
  onUpdateShopSettings,
  onInspectOrder,
  onNavigate,
}: InstagramIntegrationViewProps) {
  const [workspaceTab, setWorkspaceTab] = useState<
    "inbox" | "comments" | "settings"
  >("inbox");
  const [searchTerm, setSearchTerm] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | InstagramConversationStatus
  >("ALL");
  const [tagFilter, setTagFilter] = useState<"ALL" | InstagramCategoryTag>(
    "ALL"
  );
  const [selectedId, setSelectedId] = useState<string>(
    conversations[0]?.id ?? ""
  );
  const [showDocs, setShowDocs] = useState(false);

  const [authLoading, setAuthLoading] = useState(false);
  const [refreshLoading, setRefreshLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [commentSyncLoading, setCommentSyncLoading] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const [replyText, setReplyText] = useState("");
  const [useHumanAgentTag, setUseHumanAgentTag] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [draftThreadId, setDraftThreadId] = useState("");
  const [draftEdit, setDraftEdit] = useState("");
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [approvingDraft, setApprovingDraft] = useState(false);

  const [notesDraft, setNotesDraft] = useState("");
  const [notesThreadId, setNotesThreadId] = useState("");

  // Comment replies state map
  const [publicDrafts, setPublicDrafts] = useState<Record<string, string>>({});
  const [privateDrafts, setPrivateDrafts] = useState<Record<string, string>>(
    {}
  );
  const [commentSendingId, setCommentSendingId] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);

  // Order Conversion Modal
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [orderName, setOrderName] = useState("");
  const [orderPhone, setOrderPhone] = useState("");
  const [orderFulfillment, setOrderFulfillment] = useState<
    "PICKUP" | "DELIVERY"
  >("PICKUP");
  const [orderDate, setOrderDate] = useState(
    new Date(nowMs).toISOString().slice(0, 10)
  );
  const [orderNotes, setOrderNotes] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(
    products[0]?.id ?? ""
  );
  const [selectedQty, setSelectedQty] = useState(1);
  const [orderErr, setOrderErr] = useState<string | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);

  // Automation & Settings Form State
  const [igEnabled, setIgEnabled] = useState(shop.instagramEnabled ?? true);
  const [igAiEnabled, setIgAiEnabled] = useState(
    shop.instagramAiEnabled ?? true
  );
  const [igReplyMode, setIgReplyMode] = useState<InstagramReplyMode>(
    shop.instagramReplyMode || "MANUAL_APPROVAL"
  );
  const [igGreeting, setIgGreeting] = useState(
    shop.instagramGreeting ??
      "Welcome to our bakery! Ask us about today's cakes, prices, or share a cake reference photo."
  );
  const [igBusinessHours, setIgBusinessHours] = useState(
    shop.instagramBusinessHours ||
      shop.openingHours ||
      "Mon-Sun 09:00 AM - 09:00 PM IST"
  );
  const [igTakeoverDefault, setIgTakeoverDefault] = useState(
    shop.instagramHumanTakeoverDefault ?? false
  );
  const [notifyDm, setNotifyDm] = useState(shop.instagramNotifyOnDm ?? true);
  const [notifyComment, setNotifyComment] = useState(
    shop.instagramNotifyOnComment ?? true
  );
  const [notifyCake, setNotifyCake] = useState(
    shop.instagramNotifyOnCustomCake ?? true
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const isOwner = userRole === "OWNER";
  const canSync = userRole === "OWNER" || userRole === "MANAGER";

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return conversations.filter((c) => {
      if (unreadOnly && c.unreadCount === 0) return false;
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (tagFilter !== "ALL" && c.categoryTag !== tagFilter) return false;
      if (q) {
        const hay = [
          c.participantUsername || "",
          c.participantName || "",
          c.customerName || "",
          c.participantIgId,
          ...c.messages.map((m) => m.body),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [conversations, unreadOnly, statusFilter, tagFilter, searchTerm]);

  const activeThread =
    filteredConversations.find((c) => c.id === selectedId) ??
    filteredConversations[0];

  const handleSelectThread = (conv: InstagramConversation) => {
    setSelectedId(conv.id);
    setNotesThreadId(conv.id);
    setNotesDraft(conv.internalNotes ?? "");
    setDraftThreadId(conv.id);
    setDraftEdit(conv.pendingAiDraft ?? "");
    setSendError(null);
    if (conv.unreadCount > 0) {
      void onUpdateConversation(conv.id, { markRead: true });
    }
  };

  const handleOAuthConnect = async (provider: InstagramOAuthProvider) => {
    setAuthLoading(true);
    setBannerError(null);
    setBannerSuccess(null);
    const res = await onStartOAuth(provider);
    setAuthLoading(false);
    if (!res.url) {
      setBannerError(
        res.error || "Meta OAuth configuration is missing or unavailable."
      );
      return;
    }
    window.location.href = res.url;
  };

  const handleRefreshTokenClick = async () => {
    setRefreshLoading(true);
    setBannerError(null);
    setBannerSuccess(null);
    const res = await onRefreshToken();
    setRefreshLoading(false);
    if (!res.ok) {
      setBannerError(res.error || "Failed to refresh Instagram token.");
    } else {
      setBannerSuccess("Long-lived Instagram OAuth token refreshed successfully.");
    }
  };

  const handleSync = async () => {
    setSyncLoading(true);
    setBannerError(null);
    setBannerSuccess(null);
    const res = await onSyncInstagram();
    setSyncLoading(false);
    if (!res.ok) {
      setBannerError(res.error || "Instagram sync failed.");
      return;
    }
    setBannerSuccess(
      `Synced ${res.conversationsSynced ?? 0} Instagram conversation(s) from Meta.`
    );
  };

  const handleSyncCommentsClick = async () => {
    setCommentSyncLoading(true);
    setBannerError(null);
    setBannerSuccess(null);
    const res = await onSyncComments();
    setCommentSyncLoading(false);
    if (!res.ok) {
      setBannerError(res.error || "Failed to sync Instagram comments.");
      return;
    }
    setBannerSuccess(
      `Synced ${res.commentsSynced ?? 0} comment(s) from Meta Graph API.`
    );
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setSending(true);
    setSendError(null);
    const res = await onSendReply(activeThread.id, replyText.trim(), {
      useHumanAgentTag,
    });
    setSending(false);
    if (res.ok) {
      setReplyText("");
    } else {
      setSendError(res.error || "Failed to send Instagram DM.");
    }
  };

  const handleGenerateDraftClick = async () => {
    if (!activeThread) return;
    setGeneratingDraft(true);
    setSendError(null);
    const res = await onGenerateAiDraft(activeThread.id);
    setGeneratingDraft(false);
    if (!res.ok) {
      setSendError(res.error || "Failed to generate AI draft.");
      return;
    }
    if (res.draft) {
      setDraftThreadId(activeThread.id);
      setDraftEdit(res.draft);
    }
  };

  const handleApproveDraftSend = async () => {
    if (!activeThread) return;
    const text =
      (draftThreadId === activeThread.id
        ? draftEdit
        : activeThread.pendingAiDraft) || "";
    if (!text.trim()) return;
    setApprovingDraft(true);
    setSendError(null);
    const res = await onSendReply(activeThread.id, text.trim(), {
      approveAiDraft: true,
    });
    setApprovingDraft(false);
    if (!res.ok) {
      setSendError(res.error || "Failed to send approved AI reply.");
    } else {
      setDraftEdit("");
      setBannerSuccess("Approved AI draft dispatched via Instagram Messaging API.");
    }
  };

  const handleSendCommentReplyClick = async (
    commentId: string,
    mode: "PUBLIC" | "PRIVATE"
  ) => {
    const text =
      mode === "PRIVATE"
        ? (privateDrafts[commentId] ?? "").trim()
        : (publicDrafts[commentId] ?? "").trim();
    if (!text) return;
    setCommentSendingId(`${commentId}:${mode}`);
    setCommentError(null);
    const res = await onReplyComment(commentId, mode, text);
    setCommentSendingId(null);
    if (!res.ok) {
      setCommentError(res.error || "Failed to dispatch comment reply.");
      return;
    }
    if (mode === "PRIVATE") {
      setPrivateDrafts((prev) => ({ ...prev, [commentId]: "" }));
    } else {
      setPublicDrafts((prev) => ({ ...prev, [commentId]: "" }));
    }
  };

  const handleSaveSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await onUpdateShopSettings({
        instagramEnabled: igEnabled,
        instagramAiEnabled: igAiEnabled,
        instagramReplyMode: igReplyMode,
        instagramGreeting: igGreeting.trim(),
        instagramBusinessHours: igBusinessHours.trim(),
        instagramHumanTakeoverDefault: igTakeoverDefault,
        instagramNotifyOnDm: notifyDm,
        instagramNotifyOnComment: notifyComment,
        instagramNotifyOnCustomCake: notifyCake,
      });
      setBannerSuccess("Instagram AI & automation settings saved.");
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : "Failed to save settings."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleOpenOrderModal = () => {
    if (!activeThread) return;
    setOrderName(
      activeThread.participantName ||
        (activeThread.participantUsername
          ? `@${activeThread.participantUsername}`
          : "Instagram Customer")
    );
    setOrderPhone("");
    setOrderNotes(
      `From Instagram @${activeThread.participantUsername || activeThread.participantIgId}`
    );
    setSelectedProductId(products[0]?.id ?? "");
    setSelectedQty(1);
    setOrderErr(null);
    setOrderModalOpen(true);
  };

  const handleCreateOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !selectedProductId) {
      setOrderErr("Please select a product from your catalog.");
      return;
    }
    setCreatingOrder(true);
    setOrderErr(null);
    const res = await onConvertInquiryToOrder(activeThread.id, {
      customerName: orderName.trim(),
      customerPhone: orderPhone.trim(),
      fulfillmentType: orderFulfillment,
      scheduledFor: orderDate,
      customerNotes: orderNotes.trim(),
      items: [{ productId: selectedProductId, quantity: selectedQty }],
    });
    setCreatingOrder(false);
    if (res.error) {
      setOrderErr(res.error);
      return;
    }
    setOrderModalOpen(false);
    setBannerSuccess("Instagram inquiry converted into a bakery order.");
  };

  const getWindowState = (
    iso?: string
  ): "WITHIN_24H" | "HUMAN_AGENT_7D" | "EXPIRED" | "NONE" => {
    if (!iso) return "NONE";
    const diff = nowMs - new Date(iso).getTime();
    if (diff < 0) return "WITHIN_24H";
    if (diff <= DAY_MS) return "WITHIN_24H";
    if (diff <= 7 * DAY_MS) return "HUMAN_AGENT_7D";
    return "EXPIRED";
  };

  const igEnvMissing =
    !integrations?.instagram?.instagramLoginConfigured &&
    !integrations?.instagram?.facebookLoginConfigured;
  const aiEnvMissing = !integrations?.ai?.configured;

  const isTokenExpired =
    connection?.connectionStatus === "TOKEN_EXPIRED" ||
    (connection?.tokenExpiresAt
      ? new Date(connection.tokenExpiresAt).getTime() < nowMs
      : false);

  const unreadCount = conversations.reduce((s, c) => s + c.unreadCount, 0);
  const openCommentsCount = comments.filter((c) => c.status === "OPEN").length;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Instagram Professional Inbox & AI"
        subtitle={`Official Meta OAuth integration, DM & comment inbox, and catalog-grounded AI assistant for ${shop.name}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {formatConnectionBadge(connection?.connectionStatus)}
            <Badge variant={shop.instagramEnabled ? "burgundy" : "neutral"}>
              {shop.instagramEnabled ? "Integration Active" : "Paused"}
            </Badge>
            <button
              type="button"
              onClick={() => setShowDocs((v) => !v)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
            >
              <BookOpen className="h-3.5 w-3.5 text-burgundy" />
              Meta Setup Docs
            </button>
          </div>
        }
      />

      {/* OAuth Status & Action Card */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold text-white shadow-xs">
              <Camera className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-base font-semibold text-ink">
                {connection?.instagramUsername
                  ? `@${connection.instagramUsername}`
                  : "No Instagram Professional Account Connected"}
              </h2>
              <p className="text-xs text-ink-muted">
                {connection?.hasAccessToken
                  ? `Provider: ${connection.oauthProvider} · Type: ${connection.accountType || "BUSINESS"}${connection.tokenExpiresAt ? ` · Expires ${connection.tokenExpiresAt.slice(0, 10)}` : ""}`
                  : "Connect via official Meta OAuth (Instagram Business or Creator account). Never asks for Instagram passwords."}
              </p>
              {connection && connection.grantedScopes.length > 0 && (
                <p className="mt-1 break-words text-[11px] text-ink-muted">
                  Scopes: {connection.grantedScopes.join(", ")}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner && (
              <>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleOAuthConnect("INSTAGRAM_LOGIN")}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {connection?.hasAccessToken
                    ? "Reconnect Instagram"
                    : "Connect Instagram"}
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleOAuthConnect("FACEBOOK_LOGIN")}
                  className="inline-flex min-h-[36px] items-center rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:border-burgundy disabled:opacity-60"
                >
                  Facebook Login
                </button>
              </>
            )}

            {canSync &&
              connection?.hasAccessToken &&
              connection.oauthProvider === "INSTAGRAM_LOGIN" && (
                <button
                  type="button"
                  disabled={refreshLoading}
                  onClick={() => void handleRefreshTokenClick()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:border-burgundy disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5 text-burgundy" />
                  {refreshLoading ? "Refreshing..." : "Refresh Token"}
                </button>
              )}

            {canSync && (
              <button
                type="button"
                disabled={syncLoading || !connection?.hasAccessToken}
                onClick={() => void handleSync()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-burgundy/50 bg-burgundy/10 px-3 py-2 text-xs font-semibold text-burgundy disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncLoading ? "animate-spin" : ""}`}
                />
                Sync DMs
              </button>
            )}

            {isOwner && connection && (
              <button
                type="button"
                onClick={() => void onDisconnectInstagram()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Disconnect
              </button>
            )}
          </div>
        </div>

        {/* Honest Environment / Permission / Token Alerts */}
        {(igEnvMissing ||
          aiEnvMissing ||
          isTokenExpired ||
          connection?.connectionStatus === "PERMISSION_MISSING" ||
          connection?.lastError ||
          bannerError) && (
          <div className="mt-4 space-y-2">
            {igEnvMissing && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Meta App Credentials Missing in .env:</strong> Configure{" "}
                  <code>META_INSTAGRAM_APP_ID</code> &amp;{" "}
                  <code>META_INSTAGRAM_APP_SECRET</code> (or{" "}
                  <code>META_APP_ID</code> &amp; <code>META_APP_SECRET</code>)
                  and <code>INSTAGRAM_WEBHOOK_VERIFY_TOKEN</code> to authorize
                  real Instagram Professional accounts.
                </div>
              </div>
            )}
            {aiEnvMissing && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
                <Bot className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>AI_API_KEY Missing:</strong> Configure{" "}
                  <code>AI_API_KEY</code> in <code>.env</code> to enable real
                  catalog-grounded AI reply drafts and auto-replies. No fake
                  AI replies will be simulated.
                </div>
              </div>
            )}
            {(bannerError || connection?.lastError) && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  {bannerError || connection?.lastError}
                  {connection?.lastErrorCode && (
                    <span className="ml-2 font-mono text-[11px] opacity-80">
                      (Meta code: {connection.lastErrorCode})
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {bannerSuccess && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{bannerSuccess}</span>
          </div>
        )}
      </div>

      {/* Inline Meta Developer Documentation */}
      {showDocs && (
        <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs">
          <h3 className="font-serif text-base font-semibold text-ink">
            Meta App Setup, Permissions &amp; Messaging Rules
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
              <p className="font-semibold text-ink">
                Option A — Instagram API with Instagram Login
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-ink-muted">
                <li>
                  Scopes: <code>instagram_business_basic</code>,{" "}
                  <code>instagram_business_manage_messages</code>,{" "}
                  <code>instagram_business_manage_comments</code>
                </li>
                <li>
                  OAuth Callback:{" "}
                  <code>{`{APP_URL}`}/api/instagram/oauth/callback</code>
                </li>
                <li>60-day tokens refreshable via Refresh Token button.</li>
              </ul>
            </div>
            <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
              <p className="font-semibold text-ink">
                Option B — Facebook Login + Webhooks &amp; Windows
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-ink-muted">
                <li>
                  Webhook URL: <code>{`{APP_URL}`}/api/webhooks/instagram</code>{" "}
                  (Subscribe: <code>messages</code>, <code>comments</code>,{" "}
                  <code>messaging_postbacks</code>)
                </li>
                <li>
                  <strong>24h Window:</strong> AI auto-replies only send within
                  24h of inbound DM. Manual staff can use <code>HUMAN_AGENT</code>{" "}
                  tag up to 7 days.
                </li>
                <li>
                  <strong>Private Replies:</strong> Strictly 1 DM per comment ID
                  within 7 days.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-border-subtle bg-surface p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setWorkspaceTab("inbox")}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            workspaceTab === "inbox"
              ? "bg-burgundy text-white"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Camera className="h-3.5 w-3.5" />
          DM Inbox
          {unreadCount > 0 && (
            <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
              {unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceTab("comments")}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            workspaceTab === "comments"
              ? "bg-burgundy text-white"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Comments &amp; Private Replies ({comments.length})
          {openCommentsCount > 0 && (
            <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
              {openCommentsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceTab("settings")}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            workspaceTab === "settings"
              ? "bg-burgundy text-white"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Settings2 className="h-3.5 w-3.5" />
          Automation &amp; Settings
        </button>
      </div>

      {/* TAB 1: INSTAGRAM DM INBOX */}
      {workspaceTab === "inbox" && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left Thread List */}
          <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-xs lg:col-span-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search @username or DM message..."
                className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pr-3 pl-8 text-xs text-ink focus:border-burgundy focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  unreadOnly
                    ? "bg-amber-600 text-white"
                    : "border border-border-subtle bg-canvas text-ink-muted hover:text-ink"
                }`}
              >
                Unread ({unreadCount})
              </button>
              {STATUS_TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setStatusFilter(t.value)}
                  className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    statusFilter === t.value
                      ? "bg-burgundy text-white"
                      : "bg-canvas text-ink-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted">
                <Tag className="h-3 w-3" /> Category:
              </span>
              <select
                value={tagFilter}
                onChange={(e) =>
                  setTagFilter(e.target.value as "ALL" | InstagramCategoryTag)
                }
                className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-ink"
              >
                <option value="ALL">All Categories</option>
                {TAG_OPTIONS.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag.replace("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            {filteredConversations.length === 0 ? (
              <EmptyState
                icon={Camera}
                title="No matching Instagram DMs"
                description="Real customer DMs will appear here once Meta OAuth & webhooks receive messages."
              />
            ) : (
              <div className="space-y-2">
                {filteredConversations.map((conv) => {
                  const isSelected = activeThread?.id === conv.id;
                  const latest = conv.messages[conv.messages.length - 1];
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => handleSelectThread(conv)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? "border-burgundy bg-burgundy/10"
                          : "border-border-subtle bg-canvas hover:border-burgundy/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-ink">
                          <Camera className="h-3.5 w-3.5 shrink-0 text-gold" />
                          <span className="truncate">
                            {conv.participantUsername
                              ? `@${conv.participantUsername}`
                              : conv.participantName || conv.igThreadId}
                          </span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {conv.pendingAiDraft && (
                            <Badge variant="warning">Draft</Badge>
                          )}
                          {conv.unreadCount > 0 && (
                            <Badge variant="burgundy">{conv.unreadCount}</Badge>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 line-clamp-1 text-[11px] text-ink-muted">
                        {latest?.body || "No messages yet"}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-ink-muted">
                        <span>{conv.categoryTag.replace("_", " ")}</span>
                        <span>
                          {conv.aiPaused ? "Human Takeover" : "AI Ready"} ·{" "}
                          {conv.assignedUserName || "Unassigned"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Detail Panel */}
          <div className="flex min-w-0 flex-col rounded-2xl border border-border-subtle bg-surface shadow-xs lg:col-span-8">
            {!activeThread ? (
              <div className="flex min-h-[420px] items-center justify-center p-6">
                <EmptyState
                  icon={Camera}
                  title="Select or sync an Instagram conversation"
                  description="Manage Instagram customer DMs, review catalog-grounded AI drafts, assign staff, and convert inquiries into bakery orders."
                />
              </div>
            ) : (
              <>
                {/* Thread Header */}
                <div className="space-y-3 border-b border-border-subtle p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-bold text-white">
                        {(activeThread.participantName ||
                          activeThread.participantUsername ||
                          "IG"
                        )
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate font-serif text-base font-semibold text-ink">
                          {activeThread.participantName || "Instagram Customer"}{" "}
                          {activeThread.participantUsername && (
                            <span className="text-xs font-normal text-ink-muted">
                              @{activeThread.participantUsername}
                            </span>
                          )}
                        </h3>
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                          <span>IG ID: {activeThread.participantIgId}</span>
                          <span>·</span>
                          {(() => {
                            const win = getWindowState(
                              activeThread.lastInboundAt
                            );
                            if (win === "WITHIN_24H") {
                              return (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  Within 24h Meta reply window
                                </span>
                              );
                            }
                            if (win === "HUMAN_AGENT_7D") {
                              return (
                                <span className="font-semibold text-amber-700 dark:text-amber-400">
                                  24h passed · HUMAN_AGENT manual tag valid (up to 7d)
                                </span>
                              );
                            }
                            return (
                              <span className="font-semibold text-rose-700 dark:text-rose-400">
                                Reply window closed (&gt; 7 days)
                              </span>
                            );
                          })()}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateConversation(activeThread.id, {
                            aiPaused: !activeThread.aiPaused,
                          })
                        }
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          activeThread.aiPaused
                            ? "border-amber-400 bg-amber-50 text-amber-900"
                            : "border-border-subtle bg-canvas text-ink hover:border-burgundy"
                        }`}
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        {activeThread.aiPaused
                          ? "Resume AI Replies"
                          : "Pause AI (Takeover)"}
                      </button>

                      {activeThread.convertedOrderId ? (
                        <button
                          type="button"
                          onClick={() =>
                            onInspectOrder(activeThread.convertedOrderId!)
                          }
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          View Order
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOpenOrderModal}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-burgundy px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Convert to Order
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Triage Controls: Status, Tag, Assign Staff, Notes */}
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <select
                      aria-label="Conversation status"
                      value={activeThread.status}
                      onChange={(e) =>
                        void onUpdateConversation(activeThread.id, {
                          status: e.target.value as InstagramConversationStatus,
                        })
                      }
                      className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-xs text-ink"
                    >
                      {STATUS_TABS.filter((s) => s.value !== "ALL").map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Conversation tag"
                      value={activeThread.categoryTag}
                      onChange={(e) =>
                        void onUpdateConversation(activeThread.id, {
                          categoryTag: e.target.value as InstagramCategoryTag,
                        })
                      }
                      className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-xs text-ink"
                    >
                      {TAG_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t.replace("_", " ")}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Assign staff member"
                      value={activeThread.assignedUserId ?? ""}
                      onChange={(e) =>
                        void onUpdateConversation(activeThread.id, {
                          assignedUserId: e.target.value || null,
                        })
                      }
                      className="rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-xs text-ink"
                    >
                      <option value="">Unassigned Staff</option>
                      {teamMembers.map((tm) => (
                        <option key={tm.id} value={tm.id}>
                          Assign: {tm.fullName} ({tm.role})
                        </option>
                      ))}
                    </select>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={
                          notesThreadId === activeThread.id
                            ? notesDraft
                            : activeThread.internalNotes ?? ""
                        }
                        onFocus={() => {
                          if (notesThreadId !== activeThread.id) {
                            setNotesThreadId(activeThread.id);
                            setNotesDraft(activeThread.internalNotes ?? "");
                          }
                        }}
                        onChange={(e) => {
                          setNotesThreadId(activeThread.id);
                          setNotesDraft(e.target.value);
                        }}
                        placeholder="Internal notes..."
                        className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-xs text-ink"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateConversation(activeThread.id, {
                            internalNotes:
                              notesThreadId === activeThread.id
                                ? notesDraft
                                : activeThread.internalNotes ?? "",
                          })
                        }
                        className="min-h-[34px] shrink-0 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:border-burgundy"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>

                {/* Message Feed */}
                <div
                  className="flex-1 space-y-3 overflow-y-auto p-4"
                  style={{ maxHeight: 380 }}
                >
                  {activeThread.messages.length === 0 ? (
                    <p className="py-10 text-center text-xs text-ink-muted">
                      No messages in this thread yet.
                    </p>
                  ) : (
                    activeThread.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${
                          msg.direction === "OUTBOUND"
                            ? "justify-end"
                            : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:max-w-[78%] ${
                            msg.direction === "OUTBOUND"
                              ? "bg-burgundy text-white"
                              : "border border-border-subtle bg-canvas text-ink"
                          }`}
                        >
                          {msg.mediaUrl && msg.mediaType === "IMAGE" && (
                            <a
                              href={msg.mediaUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mb-2 flex min-h-[44px] items-center justify-center overflow-hidden rounded-xl border border-black/15 bg-black/5"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={msg.mediaUrl}
                                alt="Instagram attachment"
                                className="max-h-52 min-h-[44px] w-full object-cover"
                              />
                            </a>
                          )}
                          {msg.mediaUrl && msg.mediaType === "VIDEO" && (
                            <video
                              src={msg.mediaUrl}
                              controls
                              className="mb-2 max-h-56 w-full rounded-xl border border-black/15"
                            />
                          )}
                          {msg.mediaUrl &&
                            msg.mediaType !== "IMAGE" &&
                            msg.mediaType !== "VIDEO" && (
                              <a
                                href={msg.mediaUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mb-1.5 inline-flex items-center gap-1 underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Open {msg.mediaType} attachment
                              </a>
                            )}

                          <p className="whitespace-pre-wrap">{msg.body}</p>
                          <div
                            className={`mt-1 flex flex-wrap items-center gap-2 text-[10px] ${
                              msg.direction === "OUTBOUND"
                                ? "text-white/80"
                                : "text-ink-muted"
                            }`}
                          >
                            <span>
                              {msg.senderType === "AI_ASSISTANT"
                                ? "AI Assistant"
                                : msg.senderType}{" "}
                              · {formatTimeIN(msg.sentAt, shop.timezone)}
                            </span>
                            {msg.direction === "OUTBOUND" && (
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  msg.deliveryStatus === "FAILED"
                                    ? "bg-rose-600 text-white"
                                    : "bg-white/15"
                                }`}
                              >
                                {msg.deliveryStatus}
                              </span>
                            )}
                          </div>
                          {msg.deliveryError && (
                            <p className="mt-1 text-[10px] text-rose-200">
                              Error: {msg.deliveryError}
                            </p>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Pending AI Reply Review Box (Manual Approval Mode) */}
                {activeThread.pendingAiDraft && (
                  <div className="mx-4 mb-3 space-y-2 rounded-2xl border border-gold/40 bg-gold-soft/40 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        <Sparkles className="h-3.5 w-3.5 text-gold" />
                        AI Draft Reply Ready for Owner Approval
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateConversation(activeThread.id, {
                            clearDraft: true,
                          })
                        }
                        className="min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
                      >
                        Discard Draft
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={
                        draftThreadId === activeThread.id
                          ? draftEdit
                          : activeThread.pendingAiDraft
                      }
                      onFocus={() => {
                        if (draftThreadId !== activeThread.id) {
                          setDraftThreadId(activeThread.id);
                          setDraftEdit(activeThread.pendingAiDraft ?? "");
                        }
                      }}
                      onChange={(e) => {
                        setDraftThreadId(activeThread.id);
                        setDraftEdit(e.target.value);
                      }}
                      className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={approvingDraft}
                        onClick={() => void handleApproveDraftSend()}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-1.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {approvingDraft ? "Sending..." : "Approve & Send DM"}
                      </button>
                    </div>
                  </div>
                )}

                {/* Reply Bar */}
                <form
                  onSubmit={handleReplySubmit}
                  className="space-y-2 border-t border-border-subtle p-4"
                >
                  {sendError && (
                    <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                      {sendError}
                    </p>
                  )}

                  {getWindowState(activeThread.lastInboundAt) ===
                    "HUMAN_AGENT_7D" && (
                    <label className="inline-flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                      <input
                        type="checkbox"
                        checked={useHumanAgentTag}
                        onChange={(e) => setUseHumanAgentTag(e.target.checked)}
                      />
                      Send manual staff support reply using Meta{" "}
                      <code>HUMAN_AGENT</code> tag (allowed within 7 days)
                    </label>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        connection?.hasAccessToken
                          ? "Reply via Instagram Messaging API..."
                          : "Connect Meta OAuth first to dispatch live replies..."
                      }
                      className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-xs text-ink"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={generatingDraft || activeThread.aiPaused}
                        onClick={() => void handleGenerateDraftClick()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:border-burgundy disabled:opacity-50"
                      >
                        <Bot className="h-3.5 w-3.5 text-burgundy" />
                        {generatingDraft ? "Drafting..." : "AI Draft"}
                      </button>
                      <button
                        type="submit"
                        disabled={sending || !replyText.trim()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {sending ? "Sending..." : "Send DM"}
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COMMENTS & PRIVATE REPLIES */}
      {workspaceTab === "comments" && (
        <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-ink">
                Instagram Post Comments &amp; Private Replies
              </h2>
              <p className="text-xs text-ink-muted">
                Reply publicly on posts or send one approved Private Reply DM per
                comment (within 7 days per Meta policy).
              </p>
            </div>
            {canSync && (
              <button
                type="button"
                disabled={commentSyncLoading || !connection?.hasAccessToken}
                onClick={() => void handleSyncCommentsClick()}
                className="inline-flex min-h-[36px] items-center gap-1.5 self-start rounded-xl border border-burgundy/50 bg-burgundy/10 px-3.5 py-2 text-xs font-semibold text-burgundy disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${commentSyncLoading ? "animate-spin" : ""}`}
                />
                Sync Post Comments
              </button>
            )}
          </div>

          {commentError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
              {commentError}
            </div>
          )}

          {comments.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No Instagram comments synced yet"
              description="Subscribe to the Meta `comments` webhook field or click Sync Post Comments after authorizing `instagram_business_manage_comments`."
            />
          ) : (
            <div className="space-y-3">
              {comments.map((comment) => {
                const within7d =
                  nowMs - new Date(comment.timestamp).getTime() <= 7 * DAY_MS;
                return (
                  <div
                    key={comment.id}
                    className="space-y-3 rounded-2xl border border-border-subtle bg-canvas p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          @{comment.commenterUsername || comment.commenterIgId || "user"}
                          <span className="ml-2 font-normal text-ink-muted">
                            {formatTimeIN(comment.timestamp, shop.timezone)}
                          </span>
                        </p>
                        {comment.mediaCaption && (
                          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                            Post: {comment.mediaCaption}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            comment.privateReplySent ? "success" : "neutral"
                          }
                        >
                          {comment.privateReplySent
                            ? "Private Reply Sent (1/1)"
                            : within7d
                              ? "7-Day Private Reply Eligible"
                              : "7-Day Window Expired"}
                        </Badge>
                        {comment.mediaPermalink && (
                          <a
                            href={comment.mediaPermalink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border-subtle px-2 py-1 text-[11px] font-semibold text-burgundy hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                            View Post
                          </a>
                        )}
                      </div>
                    </div>

                    <p className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-ink">
                      &ldquo;{comment.text}&rdquo;
                    </p>

                    {comment.publicReplyText && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        Public reply: {comment.publicReplyText}
                      </p>
                    )}
                    {comment.privateReplyText && (
                      <p className="text-[11px] text-burgundy">
                        Private reply DM: {comment.privateReplyText}
                      </p>
                    )}

                    <div className="grid gap-3 md:grid-cols-2">
                      {/* Public Reply */}
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={publicDrafts[comment.id] ?? ""}
                          onChange={(e) =>
                            setPublicDrafts((prev) => ({
                              ...prev,
                              [comment.id]: e.target.value,
                            }))
                          }
                          placeholder="Public comment reply..."
                          className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                        />
                        <button
                          type="button"
                          disabled={
                            commentSendingId === `${comment.id}:PUBLIC` ||
                            !(publicDrafts[comment.id] ?? "").trim()
                          }
                          onClick={() =>
                            void handleSendCommentReplyClick(
                              comment.id,
                              "PUBLIC"
                            )
                          }
                          className="min-h-[36px] shrink-0 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 font-semibold text-ink hover:border-burgundy disabled:opacity-50"
                        >
                          Reply Publicly
                        </button>
                      </div>

                      {/* Private Reply (Comment-to-DM, max 1) */}
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          disabled={comment.privateReplySent || !within7d}
                          value={privateDrafts[comment.id] ?? ""}
                          onChange={(e) =>
                            setPrivateDrafts((prev) => ({
                              ...prev,
                              [comment.id]: e.target.value,
                            }))
                          }
                          placeholder={
                            comment.privateReplySent
                              ? "Private reply already sent (Meta 1/comment limit)"
                              : "Private DM reply to commenter..."
                          }
                          className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink disabled:opacity-60"
                        />
                        <button
                          type="button"
                          disabled={
                            comment.privateReplySent ||
                            !within7d ||
                            commentSendingId === `${comment.id}:PRIVATE` ||
                            !(privateDrafts[comment.id] ?? "").trim()
                          }
                          onClick={() =>
                            void handleSendCommentReplyClick(
                              comment.id,
                              "PRIVATE"
                            )
                          }
                          className="min-h-[36px] shrink-0 rounded-xl bg-burgundy px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                        >
                          Private Reply DM
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INSTAGRAM & AI SETTINGS */}
      {workspaceTab === "settings" && (
        <form
          onSubmit={handleSaveSettingsSubmit}
          className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 text-xs shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
            <div>
              <h2 className="font-serif text-lg font-semibold text-ink">
                Instagram &amp; AI Assistant Controls
              </h2>
              <p className="text-ink-muted">
                Tenant-isolated automation mode, business greeting, hours, and
                owner quotation rules for {shop.name}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("custom-cakes")}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 font-semibold text-burgundy hover:border-burgundy"
            >
              Custom Cake Review Queue →
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5">
              <input
                type="checkbox"
                disabled={!isOwner}
                checked={igEnabled}
                onChange={(e) => setIgEnabled(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-ink">
                  Enable Instagram Integration
                </p>
                <p className="text-ink-muted">
                  Process webhooks and allow replies for this bakery tenant.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5">
              <input
                type="checkbox"
                disabled={!isOwner}
                checked={igAiEnabled}
                onChange={(e) => setIgAiEnabled(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-ink">
                  Enable Catalog-Grounded AI Assistant
                </p>
                <p className="text-ink-muted">
                  Uses only verified DB catalog items &amp; INR prices. Never
                  decides custom cake prices.
                </p>
              </div>
            </label>

            <div className="rounded-xl border border-border-subtle bg-canvas p-3.5">
              <label className="block font-semibold text-ink">
                AI Reply Workflow Mode
              </label>
              <select
                disabled={!isOwner}
                value={igReplyMode}
                onChange={(e) =>
                  setIgReplyMode(e.target.value as InstagramReplyMode)
                }
                className="mt-2 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
              >
                <option value="MANUAL_APPROVAL">
                  Manual Approval Mode (Queue AI drafts for owner review)
                </option>
                <option value="AUTO_REPLY">
                  Automatic Reply Mode (Auto-send within Meta 24h window)
                </option>
              </select>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5">
              <input
                type="checkbox"
                disabled={!isOwner}
                checked={igTakeoverDefault}
                onChange={(e) => setIgTakeoverDefault(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-ink">
                  Default New Threads to Human Takeover
                </p>
                <p className="text-ink-muted">
                  Pause automatic AI generation on new incoming Instagram
                  threads until staff enables it.
                </p>
              </div>
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 font-semibold text-ink">
                <Users className="h-3.5 w-3.5 text-burgundy" />
                Business Greeting Message
              </label>
              <textarea
                rows={3}
                disabled={!isOwner}
                value={igGreeting}
                onChange={(e) => setIgGreeting(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 font-semibold text-ink">
                <Clock className="h-3.5 w-3.5 text-burgundy" />
                Business Working Hours
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={igBusinessHours}
                onChange={(e) => setIgBusinessHours(e.target.value)}
                placeholder="Mon-Sun 09:00 AM - 09:00 PM IST"
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
              />
              <div className="mt-3 space-y-1.5">
                <p className="font-semibold text-ink">Notification Preferences</p>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={notifyDm}
                    onChange={(e) => setNotifyDm(e.target.checked)}
                  />
                  Notify on new Instagram DMs
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={notifyComment}
                    onChange={(e) => setNotifyComment(e.target.checked)}
                  />
                  Notify on new Instagram post comments
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={notifyCake}
                    onChange={(e) => setNotifyCake(e.target.checked)}
                  />
                  Highlight reference cake photo &amp; custom quote requests
                </label>
              </div>
            </div>
          </div>

          {isOwner ? (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex min-h-[38px] items-center rounded-xl bg-burgundy px-5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                {savingSettings ? "Saving..." : "Save Instagram Settings"}
              </button>
            </div>
          ) : (
            <p className="text-ink-muted">
              Only the bakery owner can modify global Instagram automation
              settings.
            </p>
          )}
        </form>
      )}

      {/* Convert Inquiry to Order Modal */}
      <Modal
        open={orderModalOpen}
        onClose={() => setOrderModalOpen(false)}
        title="Convert Instagram Inquiry to Bakery Order"
      >
        <form onSubmit={handleCreateOrderSubmit} className="space-y-3 text-xs">
          {orderErr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-rose-900">
              {orderErr}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-ink">
                Customer Name *
              </label>
              <input
                type="text"
                required
                value={orderName}
                onChange={(e) => setOrderName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
            <div>
              <label className="block font-semibold text-ink">
                Phone / Handle
              </label>
              <input
                type="text"
                value={orderPhone}
                onChange={(e) => setOrderPhone(e.target.value)}
                placeholder="Optional phone or IG ID fallback"
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-ink">
                Catalog Product *
              </label>
              <select
                required
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              >
                {products.length === 0 ? (
                  <option value="">No products available</option>
                ) : (
                  products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCurrency(p.price, shop.currency)})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-ink">Qty *</label>
              <input
                type="number"
                min={1}
                value={selectedQty}
                onChange={(e) =>
                  setSelectedQty(Math.max(1, Number(e.target.value) || 1))
                }
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-ink">Fulfillment</label>
              <select
                value={orderFulfillment}
                onChange={(e) =>
                  setOrderFulfillment(e.target.value as "PICKUP" | "DELIVERY")
                }
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              >
                <option value="PICKUP">Pickup</option>
                <option value="DELIVERY">Delivery</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-ink">
                Scheduled Date
              </label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-ink">Order Notes</label>
            <textarea
              rows={2}
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOrderModalOpen(false)}
              className="min-h-[36px] rounded-xl border border-border-subtle px-4 py-2 font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingOrder || products.length === 0}
              className="min-h-[36px] rounded-xl bg-burgundy px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {creatingOrder ? "Creating Order..." : "Create Bakery Order"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
