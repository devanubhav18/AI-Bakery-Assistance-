import React from "react";
import { ArrowRight, type LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  accent?: "burgundy" | "gold";
  onClick?: () => void;
  actionLabel?: string;
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "burgundy",
  onClick,
  actionLabel,
}: StatCardProps) {
  const iconWrap =
    accent === "gold"
      ? "bg-gold-soft text-[#96553E] dark:text-gold"
      : "bg-burgundy-soft text-burgundy";

  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
            {label}
          </p>
          <p className="mt-2 font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {value}
          </p>
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconWrap}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-muted">
        <span>{hint}</span>
        {onClick && (
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-burgundy">
            {actionLabel ?? "Open"}
            <ArrowRight className="h-3 w-3" />
          </span>
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full cursor-pointer rounded-2xl border border-border-subtle bg-surface p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-gold/70 hover:shadow-md focus:border-burgundy focus:outline-none"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
      {content}
    </div>
  );
}
