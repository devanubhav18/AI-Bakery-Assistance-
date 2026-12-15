"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChefHat, Lock, ShieldCheck, Store } from "lucide-react";

interface AuthScreenProps {
  onAuthenticated: () => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg("Email and password are required.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const data = (await res.json()) as { error?: string };

      if (!res.ok) {
        setErrorMsg(data.error || "Authentication failed.");
        return;
      }

      onAuthenticated();
    } catch {
      setErrorMsg("Network error connecting to authentication service.");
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
              Multi-Tenant SaaS · Secure Owner &amp; Staff Portal
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 rounded-xl border border-border-subtle bg-canvas p-1 text-xs font-semibold">
          <span className="rounded-lg bg-burgundy py-2 text-center text-white shadow-xs">
            Sign In
          </span>
          <Link
            href="/register"
            className="rounded-lg py-2 text-center text-ink-muted transition hover:text-ink"
          >
            Register New Bakery
          </Link>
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
              htmlFor="login-email"
              className="block text-xs font-semibold text-ink"
            >
              Email Address *
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@yourbakery.com"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-ink"
            >
              Password *
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burgundy focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-burgundy px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-burgundy-hover disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {loading ? "Signing In..." : "Sign In to Dashboard"}
          </button>
        </form>

        <div className="space-y-2 rounded-2xl border border-border-subtle bg-canvas p-3.5 text-[11px] text-ink-muted">
          <p className="flex items-center gap-1.5 font-semibold text-burgundy">
            <ShieldCheck className="h-3.5 w-3.5" />
            Role-Based Access &amp; Tenant Isolation Active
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
          <p className="flex flex-wrap gap-3 pt-1 text-[11px]">
            <Link
              href="/register"
              className="font-medium text-burgundy underline hover:text-burgundy-hover"
            >
              Register New Bakery (3-Day Free Trial)
            </Link>
            <Link
              href="/legal"
              className="font-medium text-ink-muted underline hover:text-ink"
            >
              Privacy, Terms &amp; Refund Policy
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
