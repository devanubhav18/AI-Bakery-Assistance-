import React, { Suspense } from "react";
import { MiniWebsiteStorefront } from "@/components/public/MiniWebsiteStorefront";

export default function PublicMiniStorefrontPage({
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
