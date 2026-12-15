"use client";

import React, { useEffect } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { ProductImage } from "@/types/database";

interface ImageLightboxProps {
  open: boolean;
  images: ProductImage[];
  activeIndex: number;
  productName: string;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
}

export function ImageLightbox({
  open,
  images,
  activeIndex,
  productName,
  onChangeIndex,
  onClose,
}: ImageLightboxProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && images.length > 1) {
        onChangeIndex((activeIndex + 1) % images.length);
      }
      if (e.key === "ArrowLeft" && images.length > 1) {
        onChangeIndex((activeIndex - 1 + images.length) % images.length);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, activeIndex, images.length, onChangeIndex, onClose]);

  if (!open || images.length === 0) return null;

  const current = images[activeIndex] ?? images[0];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`${productName} image preview`}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border-subtle bg-canvas px-5 py-3">
          <div>
            <p className="font-serif text-base font-semibold text-ink">
              {productName}
            </p>
            <p className="text-xs text-ink-muted">
              {current.altText || "Product image preview"} · Image{" "}
              {activeIndex + 1} of {images.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted transition hover:bg-surface-muted hover:text-ink"
            aria-label="Close image preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative flex aspect-[16/10] items-center justify-center bg-canvas p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={current.url}
            alt={current.altText || productName}
            className="max-h-full max-w-full rounded-xl object-contain"
          />

          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  onChangeIndex((activeIndex - 1 + images.length) % images.length)
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full border border-border-subtle bg-surface/90 p-2 text-ink shadow-md transition hover:bg-burgundy hover:text-white"
                aria-label="Previous image"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onChangeIndex((activeIndex + 1) % images.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full border border-border-subtle bg-surface/90 p-2 text-ink shadow-md transition hover:bg-burgundy hover:text-white"
                aria-label="Next image"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>

        {images.length > 1 && (
          <div className="flex items-center justify-center gap-2 border-t border-border-subtle bg-surface px-4 py-3">
            {images.map((img, idx) => (
              <button
                key={img.id}
                type="button"
                onClick={() => onChangeIndex(idx)}
                className={`h-12 w-16 overflow-hidden rounded-lg border-2 transition ${
                  idx === activeIndex
                    ? "border-burgundy"
                    : "border-transparent opacity-65 hover:opacity-100"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={img.altText || `${productName} ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
