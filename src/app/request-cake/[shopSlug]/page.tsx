import React, { Suspense } from "react";
import { PublicCustomCakeForm } from "@/components/public/PublicCustomCakeForm";

export default function PublicCustomCakePage({
  params,
}: {
  params: Promise<{ shopSlug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#16111F] text-white">
          Loading custom cake inquiry form...
        </div>
      }
    >
      <PublicCustomCakeForm params={params} />
    </Suspense>
  );
}
