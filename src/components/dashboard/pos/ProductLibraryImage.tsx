"use client";

import React, { useState } from "react";
import { CakeSlice, Candy, Coffee, Cookie, Package, ShoppingBag, Sparkles, Utensils } from "lucide-react";

interface ProductLibraryImageProps {
  src?: string | null;
  alt: string;
  categoryName?: string;
  fit?: "cover" | "contain";
  className?: string;
}

function CategoryFallbackIcon({ categoryName }: { categoryName?: string }) {
  const c = (categoryName || "").toLowerCase();
  if (c.includes("choc") || c.includes("candy") || c.includes("confection")) {
    return <Candy className="h-5 w-5" />;
  }
  if (c.includes("biscuit") || c.includes("cookie")) {
    return <Cookie className="h-5 w-5" />;
  }
  if (
    c.includes("cake") ||
    c.includes("pastry") ||
    c.includes("pastries") ||
    c.includes("tart")
  ) {
    return <CakeSlice className="h-5 w-5" />;
  }
  if (c.includes("drink") || c.includes("beverage") || c.includes("coffee")) {
    return <Coffee className="h-5 w-5" />;
  }
  if (c.includes("snack")) {
    return <Utensils className="h-5 w-5" />;
  }
  if (c.includes("grocery")) {
    return <ShoppingBag className="h-5 w-5" />;
  }
  if (c.includes("bakery") || c.includes("bread") || c.includes("viennoiserie")) {
    return <Sparkles className="h-5 w-5" />;
  }
  return <Package className="h-5 w-5" />;
}

export function ProductLibraryImage({
  src,
  alt,
  categoryName,
  fit = "cover",
  className = "",
}: ProductLibraryImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = (src || "").trim();
  const showImg = Boolean(cleanSrc) && failedSrc !== cleanSrc;

  if (showImg) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={cleanSrc}
        alt={alt}
        loading="lazy"
        onError={() => setFailedSrc(cleanSrc)}
        className={`h-full w-full ${fit === "contain" ? "object-contain p-2" : "object-cover"} ${className}`}
      />
    );
  }

  const initials = alt
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-sky-soft via-surface-muted to-sky/20 p-3 text-center ${className}`}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-border bg-surface/90 text-sky-text shadow-xs">
        <CategoryFallbackIcon categoryName={categoryName} />
      </div>
      <span className="mt-1.5 text-[11px] font-bold tracking-wider text-sky-text">
        {initials || "ITEM"}
      </span>
    </div>
  );
}
