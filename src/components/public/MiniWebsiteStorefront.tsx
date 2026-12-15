"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CakeSlice,
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Store,
  Trash2,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import type { MiniSiteTheme, WebsiteLayout } from "@/types/database";

interface StorefrontShop {
  name: string;
  slug: string;
  email: string;
  phone?: string;
  address?: string;
  currency: string;
  timezone?: string;
  logoUrl?: string;
  instagramHandle?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  openingHours?: string;
  websiteLayout?: WebsiteLayout;
  footerText?: string;
  whatsappPhoneNumber?: string;
  publicIntakeEnabled: boolean;
  miniSiteHeadline?: string;
  miniSiteAbout?: string;
  miniSiteHeroImageUrl?: string;
  miniSiteTheme: MiniSiteTheme;
  miniSitePrimaryColor: string;
  miniSiteAccentColor: string;
  miniSiteShowPrices: boolean;
  miniSiteAllowOrders: boolean;
}

interface StorefrontCategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
}

interface StorefrontProduct {
  id: string;
  slug: string;
  categoryId: string;
  name: string;
  description?: string;
  unit: string;
  isCustomOnly: boolean;
  leadTimeHours: number;
  price: number | null;
  images: { id: string; url: string; altText?: string }[];
}

function getThemeStyles(theme: MiniSiteTheme) {
  switch (theme) {
    case "WARM_ARTISAN":
      return {
        pageBg: "bg-[#FDF8F2] text-[#2B1E16]",
        cardBg: "bg-white border-[#EBD8C3]",
        navBg: "bg-[#FAF1E4]/95 border-[#EBD8C3]",
        headerBg:
          "bg-gradient-to-br from-[#3D2516] via-[#5B3721] to-[#2B1A10] text-[#FDF8F2]",
        muted: "text-[#6E5343]",
      };
    case "MIDNIGHT_GOLD":
      return {
        pageBg: "bg-[#111017] text-[#FAF6EE]",
        cardBg: "bg-[#1B1924] border-[#352F44]",
        navBg: "bg-[#15131D]/95 border-[#352F44]",
        headerBg:
          "bg-gradient-to-br from-[#1B1726] via-[#2A2238] to-[#0E0C14] text-white",
        muted: "text-[#B8AFC8]",
      };
    case "SAGE_PATISSERIE":
      return {
        pageBg: "bg-[#F4F7F4] text-[#1D2B22]",
        cardBg: "bg-white border-[#D4E2D7]",
        navBg: "bg-[#ECF3EC]/95 border-[#D4E2D7]",
        headerBg:
          "bg-gradient-to-br from-[#1F3A2B] via-[#2D503C] to-[#172C20] text-[#F5FAF6]",
        muted: "text-[#4D6857]",
      };
    case "VELVET_ROSE":
    default:
      return {
        pageBg: "bg-[#FFF9FA] text-[#28151E]",
        cardBg: "bg-white border-[#F1DAE2]",
        navBg: "bg-white/95 border-[#F1DAE2]",
        headerBg:
          "bg-gradient-to-br from-[#4D1732] via-[#7A2750] to-[#341022] text-white",
        muted: "text-[#6E4D5D]",
      };
  }
}

export function MiniWebsiteStorefront({
  params,
}: {
  params: Promise<{ shopSlug: string }>;
}) {
  const [slug, setSlug] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shop, setShop] = useState<StorefrontShop | null>(null);
  const [categories, setCategories] = useState<StorefrontCategory[]>([]);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [activeTab, setActiveTab] = useState<"catalog" | "custom-cake">(
    "catalog"
  );
  const [activeCatId, setActiveCatId] = useState<string>("ALL");

  // Order cart + review flow
  const [cart, setCart] = useState<Record<string, number>>({});
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [fulfillmentType, setFulfillmentType] = useState<"PICKUP" | "DELIVERY">(
    "PICKUP"
  );
  const [scheduledFor, setScheduledFor] = useState("2026-12-03");
  const [customerNotes, setCustomerNotes] = useState("");
  const [reviewStep, setReviewStep] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Embedded Custom Cake Request state (Module 4)
  const [ccName, setCcName] = useState("");
  const [ccPhone, setCcPhone] = useState("");
  const [ccFlavor, setCcFlavor] = useState("");
  const [ccWeight, setCcWeight] = useState("1 kg");
  const [ccMessage, setCcMessage] = useState("");
  const [ccDate, setCcDate] = useState("");
  const [ccTime, setCcTime] = useState("18:00");
  const [ccNotes, setCcNotes] = useState("");
  const [ccImages, setCcImages] = useState<string[]>([]);
  const [ccUploading, setCcUploading] = useState(false);
  const [ccSubmitting, setCcSubmitting] = useState(false);
  const [ccErr, setCcErr] = useState<string | null>(null);
  const [ccSuccess, setCcSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    params.then(async (p) => {
      if (!active) return;
      setSlug(p.shopSlug);
      setScheduledFor(
        new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
      );
      try {
        const res = await fetch(`/api/public/storefront/${p.shopSlug}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as {
          shop?: StorefrontShop;
          categories?: StorefrontCategory[];
          products?: StorefrontProduct[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.shop) {
          setError(data.error || "Bakery website not found.");
        } else {
          setShop(data.shop);
          setCategories(data.categories ?? []);
          setProducts(data.products ?? []);
          document.title = `${data.shop.name} — Fresh Bakery & Online Ordering`;
          if (typeof window !== "undefined") {
            const urlParams = new URLSearchParams(window.location.search);
            const addProdId = urlParams.get("add");
            const addQty = Number(urlParams.get("qty") || 1);
            if (addProdId && addQty >= 1) {
              setCart({ [addProdId]: addQty });
            }
            if (urlParams.get("tab") === "custom-cake") {
              setActiveTab("custom-cake");
            }
          }
        }
      } catch {
        if (active) setError("Unable to load bakery website.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [params]);

  const visibleProducts = useMemo(() => {
    if (activeCatId === "ALL") return products;
    return products.filter((p) => p.categoryId === activeCatId);
  }, [products, activeCatId]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const product = products.find((p) => p.id === id);
        return product ? { product, qty } : null;
      })
      .filter(
        (row): row is { product: StorefrontProduct; qty: number } =>
          row !== null
      );
  }, [cart, products]);

  const cartTotal = useMemo(() => {
    return cartItems.reduce(
      (sum, row) => sum + (row.product.price ?? 0) * row.qty,
      0
    );
  }, [cartItems]);

  const handleAdjustCart = (productId: string, delta: number) => {
    setReviewStep(false);
    setOrderError(null);
    setOrderMessage(null);
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      setIdempotencyKey(crypto.randomUUID());
    }
    setCart((prev) => {
      const nextQty = Math.max(0, (prev[productId] ?? 0) + delta);
      if (nextQty === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: nextQty };
    });
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError(null);
    if (cartItems.length === 0) {
      setOrderError("Add at least one item to your cart.");
      return;
    }
    if (!customerName.trim() || customerPhone.replace(/\D/g, "").length < 7) {
      setOrderError("Please enter your name and valid 10-digit mobile number.");
      return;
    }
    if (fulfillmentType === "DELIVERY" && !deliveryAddress.trim()) {
      setOrderError("Please enter your delivery address.");
      return;
    }
    setReviewStep(true);
  };

  const handleConfirmOrder = async () => {
    if (!shop || cartItems.length === 0) return;
    setPlacingOrder(true);
    setOrderError(null);
    setOrderMessage(null);
    try {
      const res = await fetch(`/api/public/storefront/${slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone,
          deliveryAddress,
          fulfillmentType,
          scheduledFor,
          customerNotes,
          idempotencyKey: idempotencyKey || undefined,
          items: cartItems.map((c) => ({
            productId: c.product.id,
            quantity: c.qty,
          })),
        }),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        deduplicated?: boolean;
      };
      if (!res.ok) {
        setOrderError(data.error || "Unable to submit website order.");
        return;
      }
      setOrderMessage(data.message || "Order placed successfully!");
      setCart({});
      setReviewStep(false);
      setCustomerNotes("");
    } catch {
      setOrderError("Network error submitting your order.");
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleUploadCustomImage = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCcUploading(true);
    setCcErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("shopSlug", slug);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setCcErr(data.error || "Image upload failed (JPG/PNG/WebP max 4MB).");
      } else {
        setCcImages((prev) => [...prev, data.url!]);
      }
    } catch {
      setCcErr("Network error uploading reference image.");
    } finally {
      setCcUploading(false);
    }
  };

  const handleSubmitCustomCake = async (e: React.FormEvent) => {
    e.preventDefault();
    setCcSubmitting(true);
    setCcErr(null);
    setCcSuccess(null);
    try {
      const res = await fetch("/api/public/custom-cake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopSlug: slug,
          customerName: ccName,
          customerPhone: ccPhone,
          flavorProfile: ccFlavor,
          weight: ccWeight,
          cakeMessage: ccMessage,
          eventDate: ccDate,
          deliveryTime: ccTime,
          designNotes: ccNotes,
          referenceImageUrls: ccImages,
          source: "MINI_WEBSITE",
          servings: ccWeight.includes("2") ? 20 : ccWeight.includes("3") ? 35 : 10,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setCcErr(data.error || "Failed to submit custom cake request.");
        return;
      }
      setCcSuccess(
        data.message ||
          "Request received! Our bakery owner will review your design and send the official quotation."
      );
      setCcMessage("");
      setCcNotes("");
      setCcImages([]);
    } catch {
      setCcErr("Network error submitting custom cake request.");
    } finally {
      setCcSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#16111F] text-white">
        <p className="font-serif text-lg">Loading bakery website...</p>
      </div>
    );
  }

  if (error || !shop) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#16111F] p-6 text-center text-white">
        <Store className="h-10 w-10 text-[#F48FB1]" />
        <h1 className="mt-4 font-serif text-2xl font-semibold">
          Bakery Storefront Unavailable
        </h1>
        <p className="mt-2 max-w-md text-sm text-[#D6C6EA]">
          {error || "This bakery website is currently unpublished."}
        </p>
      </div>
    );
  }

  const theme = getThemeStyles(shop.miniSiteTheme);
  const waDigits = shop.whatsappPhoneNumber?.replace(/[^\d]/g, "") || "";
  const waOrderText =
    cartItems.length > 0
      ? `Hello ${shop.name}, I would like to order:\n${cartItems
          .map((c) => `• ${c.qty}x ${c.product.name}`)
          .join("\n")}`
      : `Hello ${shop.name}, I'd like to inquire about ordering from your bakery.`;
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waOrderText)}`
    : undefined;

  const gridClass =
    shop.websiteLayout === "BOUTIQUE_CARDS"
      ? "grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
      : shop.websiteLayout === "EDITORIAL_SHOWCASE"
        ? "space-y-4"
        : "grid gap-4 sm:grid-cols-2";

  return (
    <div className={`min-h-screen ${theme.pageBg}`}>
      {/* Mobile-Friendly Sticky Nav */}
      <nav className={`sticky top-0 z-30 border-b backdrop-blur ${theme.navBg}`}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            {shop.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shop.logoUrl}
                alt={shop.name}
                className="h-9 w-9 shrink-0 rounded-xl border border-black/10 bg-white object-cover"
              />
            ) : (
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: shop.miniSitePrimaryColor }}
              >
                <CakeSlice className="h-5 w-5" />
              </div>
            )}
            <span className="truncate font-serif text-base font-semibold sm:text-lg">
              {shop.name}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold sm:gap-4">
            <button
              type="button"
              onClick={() => setActiveTab("catalog")}
              className={`inline-flex min-h-[36px] items-center rounded-lg px-3 py-1.5 transition ${
                activeTab === "catalog" ? "text-white" : ""
              }`}
              style={
                activeTab === "catalog"
                  ? { backgroundColor: shop.miniSitePrimaryColor }
                  : undefined
              }
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("custom-cake")}
              className={`inline-flex min-h-[36px] items-center rounded-lg px-3 py-1.5 transition ${
                activeTab === "custom-cake" ? "text-white" : ""
              }`}
              style={
                activeTab === "custom-cake"
                  ? { backgroundColor: shop.miniSitePrimaryColor }
                  : undefined
              }
            >
              Custom Cake
            </button>
            <a href="#contact-section" className="hidden sm:inline hover:underline">
              Contact
            </a>
            {activeTab === "catalog" &&
              shop.miniSiteAllowOrders &&
              cartItems.length > 0 && (
                <a
                  href="#storefront-cart"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-white shadow-xs lg:hidden"
                  style={{ backgroundColor: shop.miniSitePrimaryColor }}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Cart ({cartItems.reduce((s, i) => s + i.qty, 0)})</span>
                </a>
              )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">WhatsApp Order</span>
              </a>
            )}
          </div>
        </div>
      </nav>

      {/* Hero Cover Banner */}
      <header
        className={`${theme.headerBg} border-b border-black/10 px-4 py-12 sm:px-8`}
        style={{
          backgroundImage: shop.miniSiteHeroImageUrl
            ? `linear-gradient(rgba(18,12,20,0.65), rgba(18,12,20,0.82)), url(${shop.miniSiteHeroImageUrl})`
            : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
              {shop.name}
            </h1>
            <p className="mt-2 text-sm opacity-90 sm:text-base">
              {shop.miniSiteHeadline ||
                "Fresh handcrafted cakes, pastries & custom celebration creations."}
            </p>
            <div className="mt-4 flex flex-wrap gap-4 text-xs opacity-85">
              {shop.openingHours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" /> {shop.openingHours}
                </span>
              )}
              {shop.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" /> {shop.phone}
                </span>
              )}
              {shop.address && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> {shop.address}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab("custom-cake")}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:brightness-110"
              style={{ backgroundColor: shop.miniSiteAccentColor }}
            >
              <CakeSlice className="h-4 w-4" />
              Request Custom Cake
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-8">
        {activeTab === "catalog" ? (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Catalog Section */}
            <section
              className={
                shop.miniSiteAllowOrders ? "lg:col-span-8" : "lg:col-span-12"
              }
            >
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveCatId("ALL")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeCatId === "ALL"
                      ? "text-white shadow-xs"
                      : `${theme.cardBg} border`
                  }`}
                  style={
                    activeCatId === "ALL"
                      ? { backgroundColor: shop.miniSitePrimaryColor }
                      : undefined
                  }
                >
                  All Products ({products.length})
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveCatId(c.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      activeCatId === c.id
                        ? "text-white shadow-xs"
                        : `${theme.cardBg} border`
                    }`}
                    style={
                      activeCatId === c.id
                        ? { backgroundColor: shop.miniSitePrimaryColor }
                        : undefined
                    }
                  >
                    {c.name}
                  </button>
                ))}
              </div>

              {visibleProducts.length === 0 ? (
                <div
                  className={`rounded-2xl border p-8 text-center ${theme.cardBg}`}
                >
                  <p className={`text-sm ${theme.muted}`}>
                    No products available in this category right now.
                  </p>
                </div>
              ) : (
                <div className={gridClass}>
                  {visibleProducts.map((p) => {
                    const img = p.images[0]?.url;
                    const qty = cart[p.id] ?? 0;
                    const detailHref = `/store/${shop.slug}/product/${p.slug}`;
                    return (
                      <div
                        key={p.id}
                        className={`flex flex-col overflow-hidden rounded-2xl border shadow-xs transition hover:shadow-md ${theme.cardBg} ${
                          shop.websiteLayout === "EDITORIAL_SHOWCASE"
                            ? "sm:flex-row"
                            : ""
                        }`}
                      >
                        <Link
                          href={detailHref}
                          className={
                            shop.websiteLayout === "EDITORIAL_SHOWCASE"
                              ? "block sm:w-56 shrink-0"
                              : "block"
                          }
                        >
                          {img ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={img}
                              alt={p.name}
                              className="h-44 w-full object-cover transition hover:opacity-95"
                            />
                          ) : (
                            <div className="flex h-44 w-full items-center justify-center bg-black/5">
                              <CakeSlice className="h-10 w-10 opacity-30" />
                            </div>
                          )}
                        </Link>

                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                href={detailHref}
                                className="font-serif text-lg font-semibold hover:underline"
                              >
                                {p.name}
                              </Link>
                              {shop.miniSiteShowPrices && p.price !== null && (
                                <span
                                  className="shrink-0 rounded-lg px-2.5 py-0.5 text-xs font-semibold text-white"
                                  style={{
                                    backgroundColor: shop.miniSitePrimaryColor,
                                  }}
                                >
                                  {formatCurrency(p.price, shop.currency)}
                                </span>
                              )}
                            </div>
                            <p className={`mt-1 text-xs ${theme.muted}`}>
                              {p.unit} · Fresh to order ({p.leadTimeHours}h notice)
                            </p>
                            {p.description && (
                              <p
                                className={`mt-2 line-clamp-2 text-xs ${theme.muted}`}
                              >
                                {p.description}
                              </p>
                            )}
                          </div>

                          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3">
                            <Link
                              href={detailHref}
                              className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-xs font-semibold underline-offset-2 hover:underline"
                            >
                              View Details
                            </Link>
                            {shop.miniSiteAllowOrders && !p.isCustomOnly && (
                              qty === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleAdjustCart(p.id, 1)}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition hover:brightness-110"
                                  style={{
                                    backgroundColor: shop.miniSitePrimaryColor,
                                  }}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Add to Cart
                                </button>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-label={`Decrease quantity for ${p.name}`}
                                    onClick={() => handleAdjustCart(p.id, -1)}
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/15"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="min-w-[20px] text-center text-xs font-semibold">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase quantity for ${p.name}`}
                                    onClick={() => handleAdjustCart(p.id, 1)}
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/15"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${p.name} from cart`}
                                    onClick={() => handleAdjustCart(p.id, -qty)}
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Cart & Review Checkout Sidebar */}
            {shop.miniSiteAllowOrders && (
              <aside id="storefront-cart" className="lg:col-span-4">
                <div
                  className={`sticky top-20 space-y-4 rounded-2xl border p-5 shadow-md ${theme.cardBg}`}
                >
                  <div className="flex items-center justify-between">
                    <h2 className="inline-flex items-center gap-2 font-serif text-lg font-semibold">
                      <ShoppingBag className="h-5 w-5" />
                      {reviewStep ? "Review Your Order" : "Your Order Cart"}
                    </h2>
                    <span className="text-xs font-semibold">
                      {cartItems.reduce((s, i) => s + i.qty, 0)} items
                    </span>
                  </div>

                  {orderMessage && (
                    <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{orderMessage}</span>
                    </div>
                  )}
                  {orderError && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-900">
                      {orderError}
                    </div>
                  )}

                  {cartItems.length === 0 ? (
                    <p
                      className={`rounded-xl border border-dashed p-4 text-center text-xs ${theme.muted}`}
                    >
                      Add bakery treats from the menu to place your order.
                    </p>
                  ) : (
                    <div className="space-y-2 border-b border-black/10 pb-3">
                      {cartItems.map(({ product, qty }) => (
                        <div
                          key={product.id}
                          className="flex items-center justify-between text-xs"
                        >
                          <span>
                            {qty}× {product.name}
                          </span>
                          {shop.miniSiteShowPrices && product.price !== null && (
                            <span className="font-semibold">
                              {formatCurrency(
                                product.price * qty,
                                shop.currency
                              )}
                            </span>
                          )}
                        </div>
                      ))}
                      {shop.miniSiteShowPrices && (
                        <div className="flex items-center justify-between pt-2 text-sm font-semibold">
                          <span>Order Total</span>
                          <span>
                            {formatCurrency(cartTotal, shop.currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {reviewStep ? (
                    <div className="space-y-3 text-xs">
                      <div className="space-y-1 rounded-xl border border-black/10 p-3">
                        <p>
                          <strong>Customer:</strong> {customerName} ({customerPhone})
                        </p>
                        <p>
                          <strong>Fulfillment:</strong> {fulfillmentType} on{" "}
                          {scheduledFor}
                        </p>
                        {deliveryAddress && (
                          <p>
                            <strong>Address:</strong> {deliveryAddress}
                          </p>
                        )}
                        {customerNotes && (
                          <p>
                            <strong>Notes:</strong> {customerNotes}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setReviewStep(false)}
                          className="inline-flex items-center gap-1 rounded-xl border border-black/15 px-3 py-2 font-semibold"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={placingOrder}
                          onClick={() => void handleConfirmOrder()}
                          className="flex-1 rounded-xl py-2 font-semibold text-white shadow-sm disabled:opacity-50"
                          style={{ backgroundColor: shop.miniSitePrimaryColor }}
                        >
                          {placingOrder
                            ? "Submitting..."
                            : "Confirm & Submit Order"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleProceedToReview}
                      className="space-y-2.5 text-xs"
                    >
                      <div>
                        <label className="block font-semibold">Your Name *</label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Full name"
                          className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold">
                          Mobile Number *
                        </label>
                        <input
                          type="tel"
                          required
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-semibold">
                            Fulfillment
                          </label>
                          <select
                            value={fulfillmentType}
                            onChange={(e) =>
                              setFulfillmentType(
                                e.target.value as "PICKUP" | "DELIVERY"
                              )
                            }
                            className="mt-1 w-full rounded-xl border border-black/15 bg-white px-2.5 py-2 text-black"
                          >
                            <option value="PICKUP">Store Pickup</option>
                            <option value="DELIVERY">Home Delivery</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold">Date</label>
                          <input
                            type="date"
                            value={scheduledFor}
                            onChange={(e) => setScheduledFor(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-2.5 py-2"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-semibold">
                          Delivery Address{" "}
                          {fulfillmentType === "DELIVERY" ? "*" : "(optional)"}
                        </label>
                        <input
                          type="text"
                          required={fulfillmentType === "DELIVERY"}
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Flat / Street / Landmark"
                          className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold">
                          Order Notes
                        </label>
                        <textarea
                          rows={2}
                          value={customerNotes}
                          onChange={(e) => setCustomerNotes(e.target.value)}
                          placeholder="Eggless preference, cake message..."
                          className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={cartItems.length === 0}
                        className="w-full rounded-xl py-2.5 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                        style={{ backgroundColor: shop.miniSitePrimaryColor }}
                      >
                        Review Order
                      </button>
                    </form>
                  )}
                </div>
              </aside>
            )}
          </div>
        ) : (
          /* MODULE 4: CUSTOM CAKE REQUESTS IN WEBSITE */
          <section className="mx-auto max-w-2xl">
            <form
              onSubmit={handleSubmitCustomCake}
              className={`space-y-4 rounded-2xl border p-6 shadow-sm ${theme.cardBg}`}
            >
              <div>
                <h2 className="font-serif text-2xl font-semibold">
                  Request a Custom Celebration Cake
                </h2>
                <p className={`mt-1 text-xs ${theme.muted}`}>
                  Share your design idea, flavor, weight, and date. Our bakery
                  owner reviews every request personally and confirms the final{" "}
                  {shop.currency} quotation—no automated pricing is guessed.
                </p>
              </div>

              {ccErr && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-900">
                  {ccErr}
                </div>
              )}
              {ccSuccess && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{ccSuccess}</span>
                </div>
              )}

              <div className="grid gap-3 text-xs sm:grid-cols-2">
                <div>
                  <label className="block font-semibold">Your Name *</label>
                  <input
                    type="text"
                    required
                    value={ccName}
                    onChange={(e) => setCcName(e.target.value)}
                    placeholder="Full name"
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={ccPhone}
                    onChange={(e) => setCcPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Cake Flavor *</label>
                  <input
                    type="text"
                    required
                    value={ccFlavor}
                    onChange={(e) => setCcFlavor(e.target.value)}
                    placeholder="e.g. Belgian Chocolate Truffle"
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold">Weight *</label>
                  <input
                    type="text"
                    required
                    value={ccWeight}
                    onChange={(e) => setCcWeight(e.target.value)}
                    placeholder="e.g. 1.5 kg / 2 kg"
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold">
                    Required Delivery Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={ccDate}
                    onChange={(e) => setCcDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold">
                    Required Delivery Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={ccTime}
                    onChange={(e) => setCcTime(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold">Message on Cake</label>
                  <input
                    type="text"
                    value={ccMessage}
                    onChange={(e) => setCcMessage(e.target.value)}
                    placeholder="e.g. Happy Birthday Aarav!"
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold">
                    Reference Image Upload (JPG/PNG/WebP max 4MB)
                  </label>
                  <div className="mt-1 flex flex-wrap items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-black/15 px-3 py-2 font-semibold">
                      <ImagePlus className="h-4 w-4" />
                      {ccUploading ? "Uploading..." : "Upload Cake Photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={handleUploadCustomImage}
                      />
                    </label>
                    {ccImages.map((imgUrl) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={imgUrl}
                        src={imgUrl}
                        alt="Reference cake"
                        className="h-12 w-12 rounded-lg border border-black/15 object-cover"
                      />
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold">
                    Additional Instructions
                  </label>
                  <textarea
                    rows={3}
                    value={ccNotes}
                    onChange={(e) => setCcNotes(e.target.value)}
                    placeholder="Eggless, theme colors, floral topper, fondant details..."
                    className="mt-1 w-full rounded-xl border border-black/15 bg-transparent px-3 py-2"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={ccSubmitting}
                className="w-full rounded-xl py-2.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                style={{ backgroundColor: shop.miniSitePrimaryColor }}
              >
                {ccSubmitting
                  ? "Sending Custom Cake Request..."
                  : "Submit Request for Owner Quotation"}
              </button>
            </form>
          </section>
        )}

        {/* About & Contact Section */}
        <section
          id="contact-section"
          className={`grid gap-6 rounded-2xl border p-6 md:grid-cols-2 ${theme.cardBg}`}
        >
          <div>
            <h2 className="font-serif text-xl font-semibold">
              About {shop.name}
            </h2>
            <p className={`mt-2 text-xs leading-relaxed ${theme.muted}`}>
              {shop.miniSiteAbout ||
                "Freshly baked pastries, signature celebration cakes, and artisanal bread crafted daily using premium ingredients."}
            </p>
            {shop.openingHours && (
              <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium">
                <Clock className="h-3.5 w-3.5" /> Hours: {shop.openingHours}
              </p>
            )}
          </div>

          <div className="space-y-2 text-xs">
            <h3 className="font-serif text-lg font-semibold">Contact &amp; Socials</h3>
            {shop.phone && (
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5" /> {shop.phone}
              </p>
            )}
            {shop.email && (
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5" /> {shop.email}
              </p>
            )}
            {shop.address && (
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5" /> {shop.address}
              </p>
            )}
            <div className="flex flex-wrap gap-3 pt-2">
              {shop.instagramHandle && (
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Camera className="h-3.5 w-3.5" /> {shop.instagramHandle}
                </span>
              )}
              {shop.facebookUrl && (
                <a
                  href={shop.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline"
                >
                  Facebook
                </a>
              )}
              {shop.youtubeUrl && (
                <a
                  href={shop.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline"
                >
                  YouTube
                </a>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-black/10 px-4 py-6 text-center text-xs opacity-75">
        {shop.footerText ||
          `© ${shop.name} · Fresh Artisan Bakery Storefront (${shop.currency})`}
      </footer>
    </div>
  );
}
