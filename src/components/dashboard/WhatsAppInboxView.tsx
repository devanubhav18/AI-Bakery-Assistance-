"use client";

import React, { useState } from "react";
import {
  Bot,
  CakeSlice,
  MessageCircle,
  Send,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeader } from "@/components/ui/SectionHeader";
import type {
  AiProductMediaAttachment,
  IntegrationStatusView,
  WhatsAppConversation,
} from "@/types/database";
import type { DashboardSectionId } from "@/types/navigation";

interface WhatsAppInboxViewProps {
  conversations: WhatsAppConversation[];
  integrations: IntegrationStatusView | null;
  onToggleAiPaused: (conversationId: string) => Promise<void>;
  onSendMessage: (
    conversationId: string,
    body: string,
    options?: { approveAiDraft?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  onGenerateAiDraft?: (
    conversationId: string
  ) => Promise<{ ok: boolean; draft?: string; error?: string }>;
  onClearAiDraft?: (conversationId: string) => Promise<void>;
  onTestAiAssistant: (
    message: string
  ) => Promise<{
    reply?: string;
    mediaAttachments?: AiProductMediaAttachment[];
    customCakeIntentDetected?: boolean;
    error?: string;
  }>;
  onNavigate: (section: DashboardSectionId) => void;
}

export function WhatsAppInboxView({
  conversations,
  integrations,
  onToggleAiPaused,
  onSendMessage,
  onGenerateAiDraft,
  onClearAiDraft,
  onTestAiAssistant,
  onNavigate,
}: WhatsAppInboxViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    conversations[0]?.id ?? ""
  );
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [draftThreadId, setDraftThreadId] = useState("");
  const [draftEdit, setDraftEdit] = useState("");
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [approvingDraft, setApprovingDraft] = useState(false);

  const [aiInput, setAiInput] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiOutput, setAiOutput] = useState<{
    reply?: string;
    mediaAttachments?: AiProductMediaAttachment[];
    customCakeIntentDetected?: boolean;
    error?: string;
  } | null>(null);

  const activeThread =
    conversations.find((c) => c.id === selectedId) ?? conversations[0];

  const waConfigured = Boolean(integrations?.whatsapp.configured);
  const aiConfigured = Boolean(integrations?.ai.configured);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setSending(true);
    setSendError(null);
    const res = await onSendMessage(activeThread.id, replyText.trim());
    setSending(false);
    if (res.ok) {
      setReplyText("");
    } else {
      setSendError(res.error || "Unable to send WhatsApp message.");
    }
  };

  const handleTestAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiInput.trim()) return;
    setAiLoading(true);
    setAiOutput(null);
    const res = await onTestAiAssistant(aiInput.trim());
    setAiLoading(false);
    setAiOutput(res);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="WhatsApp Inbox & AI Assistant"
        subtitle="Official WhatsApp Cloud API inbox and catalog-grounded AI customer assistant."
        actions={
          <div className="flex flex-wrap gap-2">
            <Badge variant={waConfigured ? "success" : "warning"}>
              {waConfigured
                ? "WhatsApp Cloud API Connected"
                : "WhatsApp Credentials Needed"}
            </Badge>
            <Badge variant={aiConfigured ? "success" : "neutral"}>
              {aiConfigured
                ? `AI Assistant (${integrations?.ai.provider})`
                : "Configure AI in Manage Assistant"}
            </Badge>
          </div>
        }
      />

      {!waConfigured && (
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <strong>WhatsApp Cloud API not configured yet:</strong> Add{" "}
          <code className="rounded bg-black/10 px-1 py-0.5">
            {integrations?.whatsapp.missingVars.join(", ") ||
              "WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN"}
          </code>{" "}
          to your server environment and point Meta&apos;s webhook to{" "}
          <code className="rounded bg-black/10 px-1 py-0.5">
            /api/webhooks/whatsapp
          </code>
          .
        </div>
      )}

      {conversations.length === 0 ? (
        <EmptyState
          icon={MessageCircle}
          title="No WhatsApp conversations yet"
          description="Incoming customer messages sent to your connected WhatsApp Business webhook (/api/webhooks/whatsapp) will appear here automatically."
        />
      ) : (
        <div className="grid overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs lg:grid-cols-3">
          {/* Thread List */}
          <div className="min-w-0 border-b border-border-subtle lg:border-r lg:border-b-0">
            <div className="border-b border-border-subtle bg-canvas px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Customer Threads ({conversations.length})
              </p>
            </div>
            <div className="divide-y divide-border-subtle">
              {conversations.map((conv) => {
                const isSelected = activeThread?.id === conv.id;
                const lastMsg = conv.messages[conv.messages.length - 1];
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    className={`w-full min-w-0 overflow-hidden px-4 py-3.5 text-left transition ${
                      isSelected
                        ? "bg-burgundy-soft/70"
                        : "hover:bg-surface-muted/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-ink">
                        {conv.customerName}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="rounded-full bg-burgundy px-2 py-0.5 text-[10px] font-semibold text-white">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge
                        variant={conv.aiPaused ? "gold" : "success"}
                        className="text-[10px]"
                      >
                        {conv.aiPaused ? "Owner Takeover" : "AI Intake Active"}
                      </Badge>
                    </div>
                    {lastMsg && (
                      <p className="mt-1.5 truncate text-xs text-ink-muted">
                        {lastMsg.body}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Conversation */}
          <div className="flex min-w-0 flex-col lg:col-span-2">
            {activeThread && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-canvas px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <h3 className="truncate font-serif text-base font-semibold text-ink">
                      {activeThread.customerName}
                    </h3>
                    <p className="break-words text-xs text-ink-muted">
                      {activeThread.customerPhone} · Thread{" "}
                      {activeThread.waThreadId}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleAiPaused(activeThread.id)}
                      className="rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-burgundy hover:text-burgundy"
                    >
                      {activeThread.aiPaused
                        ? "Resume AI Intake"
                        : "Take Over as Owner"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate("custom-cakes")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-burgundy px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-burgundy-hover"
                    >
                      <CakeSlice className="h-3.5 w-3.5 text-gold" />
                      Review Custom Quotes
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-3 bg-canvas/50 p-5">
                  {activeThread.messages.map((msg) => {
                    const isCustomer = msg.senderType === "CUSTOMER";
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${
                          isCustomer ? "justify-start" : "justify-end"
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-xs ${
                            isCustomer
                              ? "border border-border-subtle bg-surface text-ink"
                              : msg.senderType === "OWNER"
                                ? "bg-burgundy text-white"
                                : "border border-gold/30 bg-gold-soft text-ink"
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
                            {msg.senderType === "AI_ASSISTANT" && (
                              <>
                                <Bot className="h-3.5 w-3.5" />
                                <span>AI Assistant (No Pricing Authority)</span>
                              </>
                            )}
                            {msg.senderType === "OWNER" && (
                              <>
                                <UserCheck className="h-3.5 w-3.5 text-gold" />
                                <span>Bakery Owner</span>
                              </>
                            )}
                            {isCustomer && (
                              <span>{activeThread.customerName}</span>
                            )}
                            <span>· {msg.sentAt}</span>
                            {!isCustomer && msg.deliveryStatus && (
                              <span className="rounded bg-black/15 px-1.5 py-0.5 text-[10px]">
                                {msg.deliveryStatus}
                              </span>
                            )}
                          </div>
                          {msg.mediaType === "IMAGE" &&
                            msg.mediaUrl &&
                            (msg.mediaUrl.startsWith("/") ||
                              msg.mediaUrl.startsWith("https://")) && (
                              <div className="mb-2 overflow-hidden rounded-xl border border-border-subtle">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={msg.mediaUrl}
                                  alt={msg.body || "Product image"}
                                  className="max-h-48 w-full object-cover"
                                />
                              </div>
                            )}
                          <p className="leading-relaxed">{msg.body}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {activeThread.pendingAiDraft && (
                  <div className="mx-4 my-2 space-y-2 rounded-2xl border border-gold/40 bg-gold-soft/40 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        <Sparkles className="h-3.5 w-3.5 text-gold" />
                        WhatsApp AI Reply Draft Awaiting Owner Approval
                      </span>
                      {onClearAiDraft && (
                        <button
                          type="button"
                          onClick={() => void onClearAiDraft(activeThread.id)}
                          className="min-h-[30px] px-2 py-1 font-semibold text-ink-muted hover:text-ink"
                        >
                          Discard
                        </button>
                      )}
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
                    {activeThread.pendingAiMedia &&
                      activeThread.pendingAiMedia.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {activeThread.pendingAiMedia.map((m) => (
                            <div
                              key={m.productId}
                              className="flex items-center gap-2 rounded-xl border border-border-subtle bg-surface p-1.5"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={m.imageUrl}
                                alt={m.name}
                                className="h-10 w-10 rounded-lg object-cover"
                              />
                              <span className="max-w-[160px] truncate text-[11px] font-medium text-ink">
                                {m.caption}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={approvingDraft}
                        onClick={() =>
                          void (async () => {
                            const txt =
                              (draftThreadId === activeThread.id
                                ? draftEdit
                                : activeThread.pendingAiDraft) || "";
                            if (!txt.trim()) return;
                            setApprovingDraft(true);
                            setSendError(null);
                            const res = await onSendMessage(
                              activeThread.id,
                              txt.trim(),
                              { approveAiDraft: true }
                            );
                            setApprovingDraft(false);
                            if (!res.ok) {
                              setSendError(
                                res.error || "Failed to send approved WhatsApp draft."
                              );
                            } else {
                              setDraftEdit("");
                            }
                          })()
                        }
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {approvingDraft ? "Sending..." : "Approve & Send"}
                      </button>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={handleSend}
                  className="space-y-2 border-t border-border-subtle bg-surface p-4"
                >
                  {sendError && (
                    <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      {sendError}
                    </p>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Type a WhatsApp reply to customer..."
                      className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
                    />
                    <div className="flex gap-2">
                      {onGenerateAiDraft && (
                        <button
                          type="button"
                          disabled={generatingDraft || activeThread.aiPaused}
                          onClick={() =>
                            void (async () => {
                              setGeneratingDraft(true);
                              setSendError(null);
                              const res = await onGenerateAiDraft(activeThread.id);
                              setGeneratingDraft(false);
                              if (!res.ok) {
                                setSendError(
                                  res.error || "Unable to draft WhatsApp AI reply."
                                );
                              } else if (res.draft) {
                                setDraftThreadId(activeThread.id);
                                setDraftEdit(res.draft);
                              }
                            })()
                          }
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:border-burgundy disabled:opacity-50"
                        >
                          <Bot className="h-3.5 w-3.5 text-burgundy" />
                          {generatingDraft ? "Drafting..." : "AI Draft"}
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={sending}
                        className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-sm font-medium text-white transition hover:bg-burgundy-hover disabled:opacity-60"
                      >
                        <Send className="h-4 w-4" />
                        {sending ? "Sending..." : "Send"}
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* AI Catalog Assistant Test Panel */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-gold" />
            <h3 className="font-serif text-base font-semibold text-ink">
              AI Bakery Assistant Catalog Check
            </h3>
          </div>
          <Badge variant={aiConfigured ? "success" : "warning"}>
            {aiConfigured ? "Live AI Ready" : "AI_API_KEY Unset"}
          </Badge>
        </div>
        <p className="mb-3 text-xs text-ink-muted">
          Tests how the AI answers customer questions using only your real
          database catalog—and verifies it never invents custom cake prices.
        </p>

        <form onSubmit={handleTestAi} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={aiInput}
            onChange={(e) => setAiInput(e.target.value)}
            placeholder="Ask e.g. How much is the Dark Chocolate Entremet? or Can I order a 3-tier wedding cake?"
            className="flex-1 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
          />
          <button
            type="submit"
            disabled={aiLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-xs font-semibold text-white transition hover:bg-burgundy-hover disabled:opacity-60"
          >
            <Bot className="h-4 w-4" />
            {aiLoading ? "Thinking..." : "Test AI Reply"}
          </button>
        </form>

        {aiOutput && (
          <div className="mt-3 rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs">
            {aiOutput.error ? (
              <p className="font-medium text-amber-800 dark:text-amber-300">
                {aiOutput.error}
              </p>
            ) : (
              <div className="space-y-1.5">
                <p className="text-ink">{aiOutput.reply}</p>
                {aiOutput.mediaAttachments &&
                  aiOutput.mediaAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {aiOutput.mediaAttachments.map((m) => (
                        <div
                          key={m.productId}
                          className="flex items-center gap-2 rounded-xl border border-border-subtle bg-surface p-2"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={m.imageUrl}
                            alt={m.name}
                            className="h-10 w-10 rounded-lg object-cover"
                          />
                          <span className="text-[11px] font-medium text-ink">
                            {m.caption}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                {aiOutput.customCakeIntentDetected && (
                  <Badge variant="gold">
                    Custom Cake Intent Detected — No Price Estimated (Flagged
                    for Owner)
                  </Badge>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
