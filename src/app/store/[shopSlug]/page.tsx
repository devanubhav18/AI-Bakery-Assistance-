import React, { Suspense } from "react";
import type { Metadata } from "next";
import { MiniWebsiteStorefront } from "@/components/public/MiniWebsiteStorefront";

export const metadata: Metadata = {
  title: "Artisan Bakery Storefront | AI Bakery Assistant Pro",
  description:
    "Browse freshly baked cakes, pastries, prices in INR, and order online.",
};

export default function PublicStorePage({
  params,
}: {
  params: Promise<{ shopSlug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#16111F] text-white">
          Loading bakery storefront...
        </div>
      }
    >
      <MiniWebsiteStorefront params={params} />
    </Suspense>
  );
}
