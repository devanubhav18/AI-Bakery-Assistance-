"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  Bot,
  CakeSlice,
  Camera,
  CheckCircle2,
  Inbox,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  Send,
  ShoppingBag,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { formatCurrency } from "@/lib/currency";
import type {
  CustomCakeRequest,
  InstagramConversation,
  Order,
  TeamMemberOption,
  WhatsAppConversation,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface UnifiedThreadItem {
  key: string;
  id: string;
  channel: "WHATSAPP" | "INSTAGRAM";
  customerId?: string;
  customerName: string;
  contactLabel: string;
  status: string;
  aiPaused: boolean;
  assignedUserId?: string;
  assignedUserName?: string;
  pendingAiDraft?: string;
  unreadCount: number;
  lastMessageAt: string;
  lastMessageText: string;
  messages: {
    id: string;
    senderType: string;
    direction: string;
    body: string;
    mediaType?: string;
    deliveryStatus?: string;
    sentAt: string;
  }[];
}

interface UnifiedInboxViewProps {
  currency: string;
  waConversations: WhatsAppConversation[];
  igConversations: InstagramConversation[];
  orders: Order[];
  customCakes: CustomCakeRequest[];
  teamMembers: TeamMemberOption[];
  onToggleWaAiPaused: (id: string) => Promise<void>;
  onAssignWaConversation: (id: string, assignedUserId: string | null) => Promise<void>;
  onSendWaMessage: (
    id: string,
    body: string,
    opts?: { approveAiDraft?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  onGenerateWaDraft: (
    id: string
  ) => Promise<{ ok: boolean; draft?: string; error?: string }>;
  onUpdateIgConversation: (
    id: string,
    updates: { aiPaused?: boolean; assignedUserId?: string | null; status?: string }
  ) => Promise<void>;
  onSendIgReply: (
    id: string,
    body: string,
    opts?: { approveAiDraft?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  onGenerateIgDraft: (
    id: string
  ) => Promise<{ ok: boolean; draft?: string; error?: string }>;
  onNavigate: (section: DashboardSectionId) => void;
}

export function UnifiedInboxView({
  currency,
  waConversations,
  igConversations,
  orders,
  customCakes,
  teamMembers,
  onToggleWaAiPaused,
  onAssignWaConversation,
  onSendWaMessage,
  onGenerateWaDraft,
  onUpdateIgConversation,
  onSendIgReply,
  onGenerateIgDraft,
  onNavigate,
}: UnifiedInboxViewProps) {
  const [channelFilter, setChannelFilter] = useState<
    "ALL" | "WHATSAPP" | "INSTAGRAM" | "TAKEOVER" | "WAITING" | "UNREAD"
  >("ALL");
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const threads = useMemo<UnifiedThreadItem[]>(() => {
    const wa: UnifiedThreadItem[] = waConversations.map((c) => {
      const last = c.messages[c.messages.length - 1];
      return {
        key: `WA:${c.id}`,
        id: c.id,
        channel: "WHATSAPP",
        customerId: c.customerId,
        customerName: c.customerName,
        contactLabel: c.customerPhone || c.waThreadId,
        status: c.status,
        aiPaused: c.aiPaused,
        assignedUserId: c.assignedUserId,
        assignedUserName: c.assignedUserName,
        pendingAiDraft: c.pendingAiDraft,
        unreadCount: c.unreadCount,
        lastMessageAt: c.lastMessageAt,
        lastMessageText: last?.body || "(No messages yet)",
        messages: c.messages,
      };
    });

    const ig: UnifiedThreadItem[] = igConversations.map((c) => {
      const last = c.messages[c.messages.length - 1];
      return {
        key: `IG:${c.id}`,
        id: c.id,
        channel: "INSTAGRAM",
        customerId: c.customerId,
        customerName:
          c.customerName ||
          c.participantName ||
          (c.participantUsername ? `@${c.participantUsername}` : "Instagram User"),
        contactLabel: c.participantUsername
          ? `@${c.participantUsername}`
          : c.participantIgId,
        status: c.status,
        aiPaused: c.aiPaused,
        assignedUserId: c.assignedUserId,
        assignedUserName: c.assignedUserName,
        pendingAiDraft: c.pendingAiDraft,
        unreadCount: c.unreadCount,
        lastMessageAt: c.lastMessageAt,
        lastMessageText: last?.body || "(No messages yet)",
        messages: c.messages,
      };
    });

    return [...wa, ...ig].sort(
      (a, b) =>
        new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  }, [waConversations, igConversations]);

  const counts = useMemo(
    () => ({
      ALL: threads.length,
      WHATSAPP: waConversations.length,
      INSTAGRAM: igConversations.length,
      TAKEOVER: threads.filter((t) => t.aiPaused).length,
      WAITING: threads.filter((t) => t.status === "WAITING_FOR_OWNER").length,
      UNREAD: threads.filter((t) => t.unreadCount > 0).length,
    }),
    [threads, waConversations.length, igConversations.length]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (channelFilter === "WHATSAPP" && t.channel !== "WHATSAPP") return false;
      if (channelFilter === "INSTAGRAM" && t.channel !== "INSTAGRAM") return false;
      if (channelFilter === "TAKEOVER" && !t.aiPaused) return false;
      if (channelFilter === "WAITING" && t.status !== "WAITING_FOR_OWNER") return false;
      if (channelFilter === "UNREAD" && t.unreadCount <= 0) return false;
      if (!q) return true;
      return (
        t.customerName.toLowerCase().includes(q) ||
        t.contactLabel.toLowerCase().includes(q) ||
        t.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [threads, channelFilter, search]);

  const activeThread =
    filtered.find((t) => t.key === selectedKey) ?? filtered[0] ?? null;

  const customerOrders = useMemo(() => {
    if (!activeThread?.customerId) return [];
    return orders.filter((o) => o.customerId === activeThread.customerId);
  }, [activeThread, orders]);

  const customerCakes = useMemo(() => {
    if (!activeThread?.customerId) return [];
    return customCakes.filter((c) => c.customerId === activeThread.customerId);
  }, [activeThread, customCakes]);

  const handleSelectThread = (key: string) => {
    setSelectedKey(key);
    setMobileChatOpen(true);
    setErrorMsg(null);
  };

  const handleToggleAi = async () => {
    if (!activeThread) return;
    setBusy(true);
    setErrorMsg(null);
    if (activeThread.channel === "WHATSAPP") {
      await onToggleWaAiPaused(activeThread.id);
    } else {
      await onUpdateIgConversation(activeThread.id, {
        aiPaused: !activeThread.aiPaused,
      });
    }
    setBusy(false);
  };

  const handleAssignStaff = async (userId: string) => {
    if (!activeThread) return;
    const nextVal = userId || null;
    if (activeThread.channel === "WHATSAPP") {
      await onAssignWaConversation(activeThread.id, nextVal);
    } else {
      await onUpdateIgConversation(activeThread.id, { assignedUserId: nextVal });
    }
  };

  const handleGenerateDraft = async () => {
    if (!activeThread) return;
    setBusy(true);
    setErrorMsg(null);
    const res =
      activeThread.channel === "WHATSAPP"
        ? await onGenerateWaDraft(activeThread.id)
        : await onGenerateIgDraft(activeThread.id);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Unable to generate AI draft.");
    } else if (res.draft) {
      setReplyText(res.draft);
    }
  };

  const handleSendManualOrApproved = async (
    e: React.FormEvent,
    approveDraft = false
  ) => {
    e.preventDefault();
    if (!activeThread) return;
    const text = approveDraft
      ? (activeThread.pendingAiDraft || replyText).trim()
      : replyText.trim();
    if (!text) return;

    setBusy(true);
    setErrorMsg(null);
    const res =
      activeThread.channel === "WHATSAPP"
        ? await onSendWaMessage(activeThread.id, text, {
            approveAiDraft: approveDraft,
          })
        : await onSendIgReply(activeThread.id, text, {
            approveAiDraft: approveDraft,
          });
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(
        res.error || "Failed to send message via official channel API."
      );
      return;
    }
    setReplyText("");
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Unified Customer Inbox"
        subtitle="All WhatsApp and Instagram customer conversations, order context, custom cake enquiries, and AI takeover controls in one inbox."
        actions={
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="burgundy">
              WhatsApp: {waConversations.length}
            </Badge>
            <Badge variant="gold">
              Instagram: {igConversations.length}
            </Badge>
          </div>
        }
      />

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-3 shadow-xs">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "ALL", label: "All" },
              { id: "WHATSAPP", label: "WhatsApp" },
              { id: "INSTAGRAM", label: "Instagram" },
              { id: "TAKEOVER", label: "Owner Takeover" },
              { id: "WAITING", label: "Waiting" },
              { id: "UNREAD", label: "Unread" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setChannelFilter(f.id);
                setMobileChatOpen(false);
              }}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                channelFilter === f.id
                  ? "bg-burgundy text-white shadow-xs"
                  : "bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  channelFilter === f.id
                    ? "bg-white/20 text-white"
                    : "bg-surface text-ink-muted"
                }`}
              >
                {counts[f.id]}
              </span>
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Search conversations"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer, phone, @handle..."
          className="w-full min-w-0 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none sm:w-64"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No matching customer conversations"
          description="Incoming WhatsApp and Instagram customer messages will appear together here cleanly."
        />
      ) : (
        <div className="grid overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs lg:grid-cols-3">
          {/* Conversation List (Left on Desktop, Default Screen on Mobile) */}
          <div
            className={`min-w-0 border-b border-border-subtle lg:block lg:border-r lg:border-b-0 ${
              mobileChatOpen ? "hidden" : "block"
            }`}
          >
            <div className="border-b border-border-subtle bg-canvas px-4 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Conversations ({filtered.length})
              </p>
            </div>
            <div className="max-h-[560px] divide-y divide-border-subtle overflow-y-auto">
              {filtered.map((t) => {
                const isSelected = activeThread?.key === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => handleSelectThread(t.key)}
                    className={`w-full min-w-0 overflow-hidden px-4 py-3.5 text-left transition ${
                      isSelected
                        ? "border-l-2 border-l-[#286C9F] bg-sky-soft/75"
                        : "hover:bg-surface-muted/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-ink">
                        {t.channel === "WHATSAPP" ? (
                          <MessageCircle className="h-3.5 w-3.5 shrink-0 text-sky-text" />
                        ) : (
                          <Camera className="h-3.5 w-3.5 shrink-0 text-gold" />
                        )}
                        <span className="truncate">{t.customerName}</span>
                      </span>
                      {t.unreadCount > 0 && (
                        <span className="shrink-0 rounded-full bg-[#286C9F] px-2 py-0.5 text-[10px] font-semibold text-white">
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={t.channel === "WHATSAPP" ? "burgundy" : "gold"}
                        className="text-[10px]"
                      >
                        {t.channel === "WHATSAPP" ? "WhatsApp" : "Instagram"}
                      </Badge>
                      <Badge
                        variant={t.aiPaused ? "warning" : "neutral"}
                        className="text-[10px]"
                      >
                        {t.aiPaused ? "Owner Takeover" : "AI Active"}
                      </Badge>
                      {t.assignedUserName && (
                        <Badge variant="neutral" className="text-[10px]">
                          {t.assignedUserName}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1.5 truncate text-[11px] text-ink-muted">
                      {t.contactLabel} · {t.status}
                    </p>
                    <p className="mt-1 truncate text-xs text-ink-muted">
                      {t.lastMessageText}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Chat Thread (Right on Desktop, Dedicated View + Back Button on Mobile) */}
          <div
            className={`min-w-0 flex-col lg:col-span-2 lg:flex ${
              mobileChatOpen ? "flex" : "hidden"
            }`}
          >
            {activeThread && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-canvas px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMobileChatOpen(false)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-border-subtle bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:border-burgundy lg:hidden"
                      aria-label="Back to conversation list"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-serif text-base font-semibold text-ink">
                          {activeThread.customerName}
                        </h3>
                        <Badge
                          variant={
                            activeThread.channel === "WHATSAPP"
                              ? "burgundy"
                              : "gold"
                          }
                        >
                          {activeThread.channel === "WHATSAPP"
                            ? "WhatsApp"
                            : "Instagram"}
                        </Badge>
                      </div>
                      <p className="break-words text-xs text-ink-muted">
                        {activeThread.contactLabel} · Status: {activeThread.status}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      aria-label="Assign conversation to staff"
                      value={activeThread.assignedUserId || ""}
                      onChange={(e) => void handleAssignStaff(e.target.value)}
                      className="min-h-[36px] rounded-xl border border-border-subtle bg-surface px-2.5 py-1 text-xs text-ink"
                    >
                      <option value="">Unassigned</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName} ({m.role})
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleAi()}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-border-subtle bg-surface px-3 py-1 font-semibold text-ink hover:border-burgundy"
                    >
                      {activeThread.aiPaused ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-sky-text" />
                          Resume AI
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-gold" />
                          Take Over (Pause AI)
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Linked Order & Custom Cake Customer Context */}
                <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle bg-surface-muted/40 px-4 py-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
                    <UserCheck className="h-3.5 w-3.5" />
                    Customer Context:
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate("orders")}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:border-burgundy"
                  >
                    <ShoppingBag className="h-3 w-3 text-burgundy" />
                    {customerOrders.length} Orders
                    {customerOrders[0] &&
                      ` (Latest: ${customerOrders[0].orderNumber} · ${formatCurrency(
                        customerOrders[0].totalAmount,
                        currency
                      )})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("custom-cakes")}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:border-burgundy"
                  >
                    <CakeSlice className="h-3 w-3 text-gold" />
                    {customerCakes.length} Custom Cake Requests
                    {customerCakes[0] && ` (${customerCakes[0].status})`}
                  </button>
                </div>

                {/* Messages History */}
                <div className="max-h-[360px] flex-1 space-y-2.5 overflow-y-auto bg-canvas/70 p-4">
                  {activeThread.messages.map((m) => {
                    const isCust = m.senderType === "CUSTOMER";
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isCust ? "justify-start" : "justify-end"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs shadow-xs ${
                            isCust
                              ? "border border-border-subtle bg-surface text-ink"
                              : m.senderType === "AI_ASSISTANT"
                                ? "bg-burgundy text-white"
                                : "border border-gold/40 bg-gold-soft text-ink"
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-1.5 text-[10px] opacity-80">
                            {m.senderType === "AI_ASSISTANT" && (
                              <Bot className="h-3 w-3" />
                            )}
                            <span className="font-semibold">{m.senderType}</span>
                            <span>· {m.sentAt}</span>
                          </div>
                          <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pending Draft Review Bar */}
                {activeThread.pendingAiDraft && (
                  <div className="space-y-2 border-t border-gold/40 bg-gold-soft/50 p-3.5 text-xs">
                    <p className="inline-flex items-center gap-1.5 font-semibold text-ink">
                      <Sparkles className="h-3.5 w-3.5 text-gold" />
                      AI Draft Waiting for Owner Approval
                    </p>
                    <p className="whitespace-pre-wrap rounded-xl border border-border-subtle bg-surface p-2.5 text-ink">
                      {activeThread.pendingAiDraft}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(e) => void handleSendManualOrApproved(e, true)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-burgundy px-3.5 py-1.5 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve &amp; Send AI Draft
                    </button>
                  </div>
                )}

                {/* Manual Reply & Generate Draft Form */}
                <form
                  onSubmit={(e) => void handleSendManualOrApproved(e, false)}
                  className="space-y-2 border-t border-border-subtle bg-surface p-3.5 text-xs"
                >
                  {errorMsg && (
                    <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-900">
                      {errorMsg}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      aria-label="Reply message"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a manual reply (auto-pauses AI until resumed)..."
                      className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGenerateDraft()}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-burgundy bg-canvas px-3 py-1.5 font-semibold text-burgundy hover:bg-burgundy hover:text-white disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Draft AI
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !replyText.trim()}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-burgundy px-4 py-1.5 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Manual
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
