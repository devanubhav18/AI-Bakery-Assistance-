"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  LifeBuoy,
  MessageCircle,
  Phone,
  ShieldCheck,
  Store,
} from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import type { DashboardSectionId } from "@/types/navigation";

const SUPPORT_WHATSAPP_DISPLAY = "+91 9196101123";
const SUPPORT_WHATSAPP_E164 = "919196101123";

interface HelpSupportViewProps {
  shopName?: string;
  onNavigate: (section: DashboardSectionId) => void;
}

export function buildSupportWhatsAppUrl(params: {
  shopName?: string;
  issueText?: string;
}): string {
  const safeBakery = params.shopName?.trim();
  const safeIssue =
    params.issueText?.trim() || "[Please describe your problem]";

  const lines = [
    "Hello Support Team,",
    "",
    "I need assistance with my Bakery Pro dashboard.",
    ...(safeBakery ? ["", `Bakery Name: ${safeBakery}`] : []),
    "",
    "My Issue:",
    safeIssue,
    "",
    "Please help me resolve this issue.",
  ];

  const encoded = encodeURIComponent(lines.join("\n"));
  return `https://wa.me/${SUPPORT_WHATSAPP_E164}?text=${encoded}`;
}

export function HelpSupportView({
  shopName,
  onNavigate,
}: HelpSupportViewProps) {
  const [issueText, setIssueText] = useState("");

  const whatsappHref = useMemo(
    () => buildSupportWhatsAppUrl({ shopName, issueText }),
    [shopName, issueText]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="How can we help you?"
        subtitle="Need help with your bakery dashboard? Contact our support team directly on WhatsApp."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Primary Support Card */}
        <section className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-6 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-burgundy text-white">
                <LifeBuoy className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-serif text-lg font-semibold text-ink">
                  Direct WhatsApp Support
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Opens WhatsApp with a pre-filled support message you can
                  review and edit before sending.
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-ink">
              <Phone className="h-3.5 w-3.5 text-burgundy" />
              <span>{SUPPORT_WHATSAPP_DISPLAY}</span>
            </div>
          </div>

          {shopName && (
            <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs text-ink">
              <Store className="h-4 w-4 shrink-0 text-burgundy" />
              <span>
                Authenticated Bakery: <strong>{shopName}</strong> (auto-included
                in your draft support message)
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="support-issue-input"
              className="block text-xs font-semibold text-ink"
            >
              My Issue (Optional — edit here or inside WhatsApp before sending)
            </label>
            <textarea
              id="support-issue-input"
              rows={4}
              value={issueText}
              onChange={(e) => setIssueText(e.target.value)}
              placeholder="[Please describe your problem]"
              className="mt-1.5 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-burgundy px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-burgundy-hover"
            >
              <MessageCircle className="h-4 w-4" />
              Chat with Support on WhatsApp
              <ExternalLink className="h-3.5 w-3.5 opacity-80" />
            </a>
            <span className="text-xs text-ink-muted">
              Support Number:{" "}
              <strong className="text-ink">{SUPPORT_WHATSAPP_DISPLAY}</strong>
            </span>
          </div>
        </section>

        {/* Quick Dashboard Shortcuts & Policies */}
        <aside className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs text-xs">
          <h3 className="font-serif text-base font-semibold text-ink">
            Quick Self-Service Links
          </h3>
          <div className="space-y-2">
            {(
              [
                { section: "integrations", label: "Check Channel Integrations" },
                { section: "printers", label: "Printer Setup & Queue Retry" },
                { section: "billing", label: "POS Billing & GST Settings" },
                { section: "subscription", label: "Subscription & Invoices" },
                { section: "settings", label: "Password & Data Export" },
              ] as const
            ).map((item) => (
              <button
                key={item.section}
                type="button"
                onClick={() => onNavigate(item.section)}
                className="flex min-h-[38px] w-full items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-left font-medium text-ink transition hover:border-burgundy hover:text-burgundy"
              >
                <span>{item.label}</span>
                <span>→</span>
              </button>
            ))}
          </div>

          <div className="border-t border-border-subtle pt-3">
            <Link
              href="/legal"
              className="inline-flex items-center gap-1.5 font-semibold text-burgundy underline hover:text-burgundy-hover"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy, Terms &amp; Refund Policy
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
