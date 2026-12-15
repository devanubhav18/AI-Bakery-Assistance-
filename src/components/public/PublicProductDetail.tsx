"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CakeSlice,
  Clock,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";

interface StoreProductDetailData {
  shop: {
    name: string;
    slug: string;
    currency: string;
    whatsappPhoneNumber?: string;
    miniSiteShowPrices: boolean;
    miniSiteAllowOrders: boolean;
    miniSitePrimaryColor: string;
  };
  products: {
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
  }[];
  categories: { id: string; name: string }[];
}

export function PublicProductDetail({
  params,
}: {
  params: Promise<{ shopSlug: string; productSlug: string }>;
}) {
  const [slug, setSlug] = useState("");
  const [data, setData] = useState<StoreProductDetailData | null>(null);
  const [productSlug, setProductSlug] = useState("");
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    params.then(async (p) => {
      if (!active) return;
      setSlug(p.shopSlug);
      setProductSlug(p.productSlug);
      try {
        const res = await fetch(`/api/public/storefront/${p.shopSlug}`, {
          cache: "no-store",
        });
        if (res.ok && active) {
          const json = (await res.json()) as StoreProductDetailData;
          setData(json);
          const found = json.products.find((pr) => pr.slug === p.productSlug);
          if (found) {
            document.title = `${found.name} — ${json.shop.name}`;
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [params]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#16111F] text-white">
        Loading product details...
      </div>
    );
  }

  const product = data?.products.find((p) => p.slug === productSlug);
  const category = data?.categories.find((c) => c.id === product?.categoryId);

  if (!data || !product) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FFF9FA] p-6 text-center text-[#28151E]">
        <h1 className="font-serif text-2xl font-semibold">Product Not Found</h1>
        <Link
          href={slug ? `/store/${slug}` : "/"}
          className="mt-4 text-xs font-semibold text-[#7C2D53] underline"
        >
          Return to Bakery Storefront
        </Link>
      </div>
    );
  }

  const waDigits = data.shop.whatsappPhoneNumber?.replace(/[^\d]/g, "") || "";
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(`Hello ${data.shop.name}, I would like to order ${qty}x ${product.name}.`)}`
    : undefined;

  return (
    <div className="min-h-screen bg-[#FFF9FA] px-4 py-8 text-[#28151E] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <Link
          href={`/store/${data.shop.slug}`}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#7C2D53] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {data.shop.name}
        </Link>

        <div className="grid gap-6 overflow-hidden rounded-3xl border border-[#F1DAE2] bg-white p-6 shadow-sm md:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-[#F1DAE2] bg-[#FFF9FA]">
            {product.images[0]?.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.images[0].url}
                alt={product.name}
                className="h-80 w-full object-cover"
              />
            ) : (
              <div className="flex h-80 w-full items-center justify-center">
                <CakeSlice className="h-14 w-14 text-[#D96B9D]/40" />
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              {category && (
                <span className="inline-block rounded-full bg-[#F8E7EE] px-3 py-1 text-[11px] font-semibold text-[#7C2D53]">
                  {category.name}
                </span>
              )}
              <h1 className="font-serif text-3xl font-semibold">
                {product.name}
              </h1>
              {data.shop.miniSiteShowPrices && product.price !== null && (
                <p
                  className="font-serif text-2xl font-bold"
                  style={{ color: data.shop.miniSitePrimaryColor }}
                >
                  {formatCurrency(product.price, data.shop.currency)}{" "}
                  <span className="font-sans text-xs font-normal text-[#6E4D5D]">
                    / {product.unit}
                  </span>
                </p>
              )}
              <p className="inline-flex items-center gap-1.5 text-xs text-[#6E4D5D]">
                <Clock className="h-3.5 w-3.5" /> Fresh to order · Lead time ~
                {product.leadTimeHours}h
              </p>
              <p className="text-sm leading-relaxed text-[#4E3541]">
                {product.description ||
                  "Handcrafted daily in our kitchen with premium ingredients."}
              </p>
            </div>

            <div className="space-y-3 border-t border-[#F1DAE2] pt-4">
              {data.shop.miniSiteAllowOrders && !product.isCustomOnly && (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="inline-flex w-fit items-center gap-2 rounded-xl border border-[#E6CFD7] px-2 py-1">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[24px] text-center text-sm font-semibold">
                      {qty}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => setQty((q) => q + 1)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <Link
                    href={`/store/${data.shop.slug}?add=${encodeURIComponent(product.id)}&qty=${qty}`}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110"
                    style={{
                      backgroundColor: data.shop.miniSitePrimaryColor,
                    }}
                  >
                    <ShoppingBag className="h-4 w-4" />
                    Add to Order &amp; Checkout
                  </Link>
                </div>
              )}

              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" />
                  Order on WhatsApp
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
