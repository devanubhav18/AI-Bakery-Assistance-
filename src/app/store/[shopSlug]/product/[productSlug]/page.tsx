import React, { Suspense } from "react";
import type { Metadata } from "next";
import { PublicProductDetail } from "@/components/public/PublicProductDetail";

export const metadata: Metadata = {
  title: "Bakery Product Details | AI Bakery Assistant Pro",
  description:
    "Freshly crafted bakery treats available to order online in INR.",
};

export default function PublicProductPage({
  params,
}: {
  params: Promise<{ shopSlug: string; productSlug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#16111F] text-white">
          Loading product details...
        </div>
      }
    >
      <PublicProductDetail params={params} />
    </Suspense>
  );
}
