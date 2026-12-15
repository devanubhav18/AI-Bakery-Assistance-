"use client";

import React, { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChefHat, Lock, ShieldCheck, Store } from "lucide-react";

const REGISTER_DRAFT_KEY = "bakery_pro_register_draft";
const REGISTER_DRAFT_EVENT = "bakery-pro-register-draft";
const EMPTY_DRAFT_JSON = "{}";

interface RegisterDraft {
  shopName?: string;
  fullName?: string;
  phone?: string;
  email?: string;
}

function getDraftSnapshot(): string {
  if (typeof window === "undefined") return EMPTY_DRAFT_JSON;
  try {
    return window.sessionStorage.getItem(REGISTER_DRAFT_KEY) || EMPTY_DRAFT_JSON;
  } catch {
    return EMPTY_DRAFT_JSON;
  }
}

function getServerDraftSnapshot(): string {
  return EMPTY_DRAFT_JSON;
}

function subscribeToDraft(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(REGISTER_DRAFT_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(REGISTER_DRAFT_EVENT, callback);
  };
}

function writeDraft(next: RegisterDraft) {
  try {
    window.sessionStorage.setItem(REGISTER_DRAFT_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(REGISTER_DRAFT_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function clearDraftStorage() {
  try {
    window.sessionStorage.removeItem(REGISTER_DRAFT_KEY);
    window.dispatchEvent(new Event(REGISTER_DRAFT_EVENT));
  } catch {
    // Ignore
  }
}

export function RegisterBakeryView() {
  const router = useRouter();
  const draftJson = useSyncExternalStore(
    subscribeToDraft,
    getDraftSnapshot,
    getServerDraftSnapshot
  );

  let parsedDraft: RegisterDraft = {};
  try {
    parsedDraft = JSON.parse(draftJson) as RegisterDraft;
  } catch {
    parsedDraft = {};
  }

  const [shopNameInput, setShopNameInput] = useState<string | null>(null);
  const [fullNameInput, setFullNameInput] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const shopName = shopNameInput ?? parsedDraft.shopName ?? "";
  const fullName = fullNameInput ?? parsedDraft.fullName ?? "";
  const phone = phoneInput ?? parsedDraft.phone ?? "";
  const email = emailInput ?? parsedDraft.email ?? "";

  const handleClearAndExit = () => {
    setShopNameInput("");
    setFullNameInput("");
    setPhoneInput("");
    setEmailInput("");
    setPassword("");
    clearDraftStorage();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedShop = shopName.trim();
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedShop) {
      setErrorMsg("Bakery / Shop Name is required.");
      return;
    }
    if (!trimmedName) {
      setErrorMsg("Owner Full Name is required.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setErrorMsg("Password must be at least 8 characters long.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register-shop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopName: trimmedShop,
          fullName: trimmedName,
          email: trimmedEmail,
          password,
          phone: phone.trim(),
          startTrial: true,
        }),
      });
      const data = (await res.json()) as { error?: string };

      if (!res.ok) {
        // Keep all entered form fields intact on validation/API error
        setErrorMsg(data.error || "Unable to register bakery.");
        return;
      }

      handleClearAndExit();
      router.push("/");
      router.refresh();
    } catch {
      setErrorMsg("Network error connecting to registration service.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-8 text-ink sm:py-10">
      <div className="w-full max-w-md space-y-6 rounded-3xl border border-border-subtle bg-surface p-6 shadow-sm sm:p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#172638] text-[#83C5F2] shadow-xs">
            <ChefHat className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-serif text-2xl font-semibold text-ink">
              AI Bakery Assistant Pro
            </h1>
            <p className="text-xs font-medium text-sky-text">
              Multi-Tenant SaaS · Register New Bakery
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 rounded-xl border border-border-subtle bg-canvas p-1 text-xs font-semibold">
          <Link
            href="/"
            onClick={handleClearAndExit}
            className="rounded-lg py-2 text-center text-ink-muted transition hover:text-ink"
          >
            Sign In
          </Link>
          <span className="rounded-lg bg-burgundy py-2 text-center text-white shadow-xs">
            Register New Bakery
          </span>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="register-shop-name"
              className="block text-xs font-semibold text-ink"
            >
              Bakery / Shop Name *
            </label>
            <input
              id="register-shop-name"
              type="text"
              required
              value={shopName}
              onChange={(e) => {
                const val = e.target.value;
                setShopNameInput(val);
                writeDraft({ shopName: val, fullName, phone, email });
              }}
              placeholder="e.g. Étoile Patisserie"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="register-full-name"
              className="block text-xs font-semibold text-ink"
            >
              Owner Full Name *
            </label>
            <input
              id="register-full-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => {
                const val = e.target.value;
                setFullNameInput(val);
                writeDraft({ shopName, fullName: val, phone, email });
              }}
              placeholder="Your full name"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="register-phone"
              className="block text-xs font-semibold text-ink"
            >
              Phone
            </label>
            <input
              id="register-phone"
              type="text"
              value={phone}
              onChange={(e) => {
                const val = e.target.value;
                setPhoneInput(val);
                writeDraft({ shopName, fullName, phone: val, email });
              }}
              placeholder="+91 98XXXXXXXX"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="block text-xs font-semibold text-ink"
            >
              Email Address *
            </label>
            <input
              id="register-email"
              type="email"
              required
              value={email}
              onChange={(e) => {
                const val = e.target.value;
                setEmailInput(val);
                writeDraft({ shopName, fullName, phone, email: val });
              }}
              placeholder="owner@yourbakery.com"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-xs font-semibold text-ink"
            >
              Password (8+ characters) *
            </label>
            <input
              id="register-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <p className="rounded-xl border border-gold/30 bg-gold-soft px-3 py-2 text-[11px] font-medium text-[#96553E] dark:text-gold">
            New eligible bakeries automatically start a genuine 3-day Free Trial (₹0, no auto-charge upon expiry).
          </p>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-burgundy px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-burgundy-hover disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {loading ? "Creating Bakery..." : "Create Bakery & Sign In"}
            </button>
            <Link
              href="/"
              onClick={handleClearAndExit}
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-border-subtle bg-canvas px-4 py-2.5 text-sm font-medium text-ink-muted transition hover:border-burgundy hover:text-ink"
            >
              Cancel
            </Link>
          </div>
        </form>

        <div className="space-y-2 rounded-2xl border border-border-subtle bg-canvas p-3.5 text-[11px] text-ink-muted">
          <p className="flex items-center gap-1.5 font-semibold text-burgundy">
            <ShieldCheck className="h-3.5 w-3.5" />
            Isolated Multi-Tenant Bakery Workspace
          </p>
          <p>
            Customer submitting a custom cake inquiry?{" "}
            <Link
              href="/request-cake/maison-doree"
              className="inline-flex items-center gap-1 font-semibold text-burgundy underline hover:text-burgundy-hover"
            >
              <Store className="h-3 w-3" />
              Open Public Custom Cake Form
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
