"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { CakeSlice, CheckCircle2, ImagePlus, ShieldCheck } from "lucide-react";

export function PublicCustomCakeForm({
  params,
}: {
  params: Promise<{ shopSlug: string }>;
}) {
  const { shopSlug } = use(params);
  const [shopName, setShopName] = useState<string>("");
  const [loadError, setLoadError] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [occasion, setOccasion] = useState("");
  const [flavorProfile, setFlavorProfile] = useState("");
  const [fillingAndFrosting, setFillingAndFrosting] = useState("");
  const [servings, setServings] = useState("30");
  const [tiers, setTiers] = useState("2");
  const [eventDate, setEventDate] = useState("");
  const [designNotes, setDesignNotes] = useState("");
  const [dietaryNotes, setDietaryNotes] = useState("");
  const [referenceImageUrls, setReferenceImageUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/public/custom-cake?shopSlug=${encodeURIComponent(shopSlug)}`)
      .then(async (r) => {
        const data = (await r.json()) as {
          shop?: { name: string };
          error?: string;
        };
        if (!active) return;
        if (!r.ok || !data.shop) {
          setLoadError(data.error || "Bakery not found.");
        } else {
          setShopName(data.shop.name);
        }
      })
      .catch(() => {
        if (active) setLoadError("Unable to load bakery intake form.");
      });
    return () => {
      active = false;
    };
  }, [shopSlug]);

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("shopSlug", shopSlug);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setErrorMsg(data.error || "Upload failed.");
      } else {
        setReferenceImageUrls((prev) => [...prev, data.url!]);
      }
    } catch {
      setErrorMsg("Failed to upload reference image.");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/public/custom-cake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopSlug,
          customerName,
          customerPhone,
          customerEmail,
          occasion,
          flavorProfile,
          fillingAndFrosting,
          servings: Number(servings),
          tiers: Number(tiers),
          eventDate,
          designNotes,
          dietaryNotes,
          referenceImageUrls,
        }),
      });
      const data = (await res.json()) as {
        customCake?: { requestNumber: string };
        error?: string;
      };
      if (!res.ok || !data.customCake) {
        setErrorMsg(data.error || "Failed to submit custom cake request.");
      } else {
        setSubmittedRef(data.customCake.requestNumber);
      }
    } catch {
      setErrorMsg("Network error submitting request.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#16111F] p-6 text-white">
        <div className="max-w-md rounded-2xl border border-[#3B2954] bg-[#1E172C] p-6 text-center">
          <p className="font-serif text-xl font-semibold">{loadError}</p>
          <Link
            href="/"
            className="mt-4 inline-block text-xs font-semibold text-[#F7B2CD] underline"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#16111F] via-[#211632] to-[#130E1B] px-4 py-10 text-[#FAF5FC]">
      <div className="mx-auto max-w-2xl rounded-3xl border border-[#3B2854] bg-[#1E172C]/95 p-6 shadow-2xl sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-4 border-b border-[#34244C] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8D2C6E] to-[#D96B9D] text-white">
              <CakeSlice className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold text-white">
                {shopName || "Artisan Bakery"} — Custom Cake Inquiry
              </h1>
              <p className="text-xs text-[#C6B7DB]">
                Share your vision &amp; reference photos. Our bakery owner will
                review and send your official quotation.
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="shrink-0 text-xs font-semibold text-[#F7B2CD] underline"
          >
            Owner Login
          </Link>
        </div>

        {submittedRef ? (
          <div className="space-y-4 rounded-2xl border border-emerald-400/30 bg-emerald-950/30 p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-300" />
            <h2 className="font-serif text-xl font-semibold text-white">
              Request {submittedRef} Received
            </h2>
            <p className="text-sm text-[#D6C6EA]">
              Thank you! Our bakery owner will personally review your cake
              specifications and approve an official quotation.
            </p>
            <button
              type="button"
              onClick={() => {
                setSubmittedRef(null);
                setOccasion("");
                setDesignNotes("");
                setReferenceImageUrls([]);
              }}
              className="rounded-xl bg-gradient-to-r from-[#8D2C6E] to-[#D96B9D] px-5 py-2 text-xs font-semibold text-white"
            >
              Submit Another Inquiry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  Your Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  WhatsApp / Phone *
                </label>
                <input
                  type="text"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+15551234567"
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  Email
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  Event Date *
                </label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  Occasion *
                </label>
                <input
                  type="text"
                  required
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  placeholder="Wedding, Birthday, Anniversary..."
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  Flavor Profile *
                </label>
                <input
                  type="text"
                  required
                  value={flavorProfile}
                  onChange={(e) => setFlavorProfile(e.target.value)}
                  placeholder="Dark Chocolate, Lemon Elderflower..."
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  Servings *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={servings}
                  onChange={(e) => setServings(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#EADFF7]">
                  Tiers *
                </label>
                <input
                  type="number"
                  min="1"
                  max="8"
                  required
                  value={tiers}
                  onChange={(e) => setTiers(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#EADFF7]">
                Filling &amp; Frosting
              </label>
              <input
                type="text"
                value={fillingAndFrosting}
                onChange={(e) => setFillingAndFrosting(e.target.value)}
                placeholder="Swiss meringue buttercream, raspberry curd..."
                className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#EADFF7]">
                Design Notes *
              </label>
              <textarea
                rows={3}
                required
                value={designNotes}
                onChange={(e) => setDesignNotes(e.target.value)}
                placeholder="Colors, florals, inscription, style..."
                className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#EADFF7]">
                Dietary Requirements
              </label>
              <input
                type="text"
                value={dietaryNotes}
                onChange={(e) => setDietaryNotes(e.target.value)}
                placeholder="Nut-free, eggless, gluten-friendly..."
                className="mt-1 w-full rounded-xl border border-[#3B2954] bg-[#161022] px-3.5 py-2 text-sm text-white focus:border-[#F48FB1] focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-[#3B2954] bg-[#161022] p-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#F7B2CD]">
                <ImagePlus className="h-4 w-4" />
                <span>
                  {uploading
                    ? "Uploading photo..."
                    : "Upload Reference Photo (JPG/PNG/WebP)"}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadPhoto}
                  className="hidden"
                />
              </label>
              {referenceImageUrls.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {referenceImageUrls.map((url) => (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      key={url}
                      src={url}
                      alt="Reference cake inspiration"
                      className="h-16 w-20 rounded-lg border border-[#3B2954] object-cover"
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#34244C] bg-[#161022] px-3.5 py-2.5 text-xs text-[#C6B7DB]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#F48FB1]" />
              <span>
                Final pricing is set exclusively by the bakery owner after
                reviewing your design.
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-gradient-to-r from-[#8D2C6E] via-[#B4417F] to-[#D96B9D] px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 disabled:opacity-60"
            >
              {submitting
                ? "Submitting Request..."
                : "Submit Custom Cake Request"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
