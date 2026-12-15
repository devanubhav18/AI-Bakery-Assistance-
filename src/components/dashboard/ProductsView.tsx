"use client";

import React, { useState } from "react";
import { Expand, Package, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import {
  ProductDetailModal,
  ProductFormModal,
  type ProductFormValues,
} from "@/components/dashboard/ProductModals";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import type { Category, Product, ProductImage } from "@/types/database";

interface ProductsViewProps {
  products: Product[];
  categories: Category[];
  currency?: string;
  searchQuery: string;
  selectedCategoryFilter: string;
  onChangeCategoryFilter: (categoryId: string) => void;
  onAddProduct: (values: ProductFormValues) => void;
  onUpdateProduct: (productId: string, values: ProductFormValues) => void;
  onDeleteProduct: (productId: string) => void;
  onToggleAvailability: (productId: string) => void;
}

export function ProductsView({
  products,
  categories,
  currency = DEFAULT_CURRENCY,
  searchQuery,
  selectedCategoryFilter,
  onChangeCategoryFilter,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onToggleAvailability,
}: ProductsViewProps) {
  const [detailProductId, setDetailProductId] = useState<string | null>(null);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "add" | "edit";
    product?: Product | null;
  }>({ open: false, mode: "add", product: null });
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    open: boolean;
    images: ProductImage[];
    index: number;
    name: string;
  }>({ open: false, images: [], index: 0, name: "" });

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const filtered = products.filter((p) => {
    const matchesCat =
      selectedCategoryFilter === "ALL" ||
      p.categoryId === selectedCategoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.sku?.toLowerCase().includes(q) ?? false) ||
      (p.description?.toLowerCase().includes(q) ?? false);
    return matchesCat && matchesSearch;
  });

  const activeDetailProduct =
    products.find((p) => p.id === detailProductId) ?? null;

  const openLightbox = (
    images: ProductImage[],
    index: number,
    name: string
  ) => {
    if (images.length === 0) return;
    setLightboxState({ open: true, images, index, name });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Products Catalog"
        subtitle="Click any product card to view details, edit owner pricing, or preview images."
        actions={
          <button
            type="button"
            onClick={() =>
              setFormState({ open: true, mode: "add", product: null })
            }
            className="inline-flex items-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-burgundy-hover"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        }
      />

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChangeCategoryFilter("ALL")}
          className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
            selectedCategoryFilter === "ALL"
              ? "bg-burgundy text-white"
              : "border border-border-subtle bg-surface text-ink-muted hover:text-ink"
          }`}
        >
          All Categories ({products.length})
        </button>
        {categories.map((cat) => {
          const count = products.filter((p) => p.categoryId === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onChangeCategoryFilter(cat.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                selectedCategoryFilter === cat.id
                  ? "bg-burgundy text-white"
                  : "border border-border-subtle bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              {cat.name} ({count})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No products match this view"
          description="Add a new bakery item with owner-controlled pricing or reset your category/search filter."
          actionLabel={
            selectedCategoryFilter !== "ALL"
              ? "Reset category filter"
              : "Add first product"
          }
          onAction={
            selectedCategoryFilter !== "ALL"
              ? () => onChangeCategoryFilter("ALL")
              : () => setFormState({ open: true, mode: "add", product: null })
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((product) => {
            const images = product.images ?? [];
            const primaryImage =
              images.find((img) => img.isPrimary) ?? images[0];

            return (
              <div
                key={product.id}
                role="button"
                tabIndex={0}
                onClick={() => setDetailProductId(product.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setDetailProductId(product.id);
                  }
                }}
                className="group flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs transition hover:-translate-y-0.5 hover:border-gold/70 hover:shadow-md focus:border-burgundy focus:outline-none"
              >
                <div>
                  {/* Clickable Product Image Preview */}
                  {primaryImage && (
                    <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border-subtle bg-canvas">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLightbox(images, 0, product.name);
                        }}
                        className="block h-full w-full text-left"
                        aria-label={`Preview ${product.name} image`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={primaryImage.url}
                          alt={primaryImage.altText || product.name}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                        <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-[10px] font-medium text-white opacity-90 transition group-hover:bg-burgundy">
                          <Expand className="h-3 w-3" />
                          {images.length > 1
                            ? `Preview (${images.length})`
                            : "Preview"}
                        </span>
                      </button>
                    </div>
                  )}

                  <div className="p-5 pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <Badge variant="neutral">
                        {categoryMap.get(product.categoryId) ?? "Uncategorized"}
                      </Badge>
                      <Badge variant={product.isAvailable ? "success" : "danger"}>
                        {product.isAvailable ? "Available" : "Paused"}
                      </Badge>
                    </div>
                    <h3 className="mt-3 font-serif text-lg font-semibold text-ink transition group-hover:text-burgundy">
                      {product.name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                      {product.description || "No description provided."}
                    </p>
                  </div>
                </div>

                <div className="p-5 pt-4">
                  <div className="flex items-end justify-between border-t border-border-subtle pt-4">
                    <div>
                      <p className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                        <ShieldCheck className="h-3.5 w-3.5 text-gold" />
                        Owner-Set Price
                      </p>
                      <p className="font-serif text-xl font-semibold text-burgundy">
                        {product.priceOnRequest || product.price <= 0
                          ? "Price on Request"
                          : formatCurrency(product.price, currency)}{" "}
                        <span className="font-sans text-xs font-normal text-ink-muted">
                          / {product.unit}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFormState({
                            open: true,
                            mode: "edit",
                            product,
                          });
                        }}
                        className="rounded-lg border border-border-subtle bg-canvas p-2 text-ink-muted transition hover:border-burgundy hover:text-burgundy"
                        aria-label={`Edit ${product.name}`}
                        title="Edit product"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(product);
                        }}
                        className="rounded-lg border border-border-subtle bg-canvas p-2 text-ink-muted transition hover:border-rose-400 hover:text-rose-700"
                        aria-label={`Delete ${product.name}`}
                        title="Delete product"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Details Modal */}
      <ProductDetailModal
        key={activeDetailProduct?.id ?? "none"}
        product={activeDetailProduct}
        currency={currency}
        categoryName={
          activeDetailProduct
            ? (categoryMap.get(activeDetailProduct.categoryId) ?? "Uncategorized")
            : ""
        }
        onClose={() => setDetailProductId(null)}
        onEdit={(prod) => {
          setDetailProductId(null);
          setFormState({ open: true, mode: "edit", product: prod });
        }}
        onRequestDelete={(prod) => setDeleteTarget(prod)}
        onToggleAvailability={onToggleAvailability}
        onOpenLightbox={openLightbox}
      />

      {/* Add / Edit Product Modal */}
      {formState.open && (
        <ProductFormModal
          key={formState.product?.id ?? "new-product"}
          open={formState.open}
          mode={formState.mode}
          initialProduct={formState.product}
          categories={categories}
          currency={currency}
          defaultCategoryId={
            selectedCategoryFilter !== "ALL"
              ? selectedCategoryFilter
              : undefined
          }
          onClose={() =>
            setFormState({ open: false, mode: "add", product: null })
          }
          onSubmit={(values) => {
            if (formState.mode === "edit" && formState.product) {
              onUpdateProduct(formState.product.id, values);
            } else {
              onAddProduct(values);
            }
          }}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          if (detailProductId === deleteTarget.id) {
            setDetailProductId(null);
          }
          onDeleteProduct(deleteTarget.id);
        }}
        title="Delete Product"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This removes it from your current demo catalog.`
            : ""
        }
        confirmLabel="Delete Product"
      />

      {/* Image Lightbox */}
      <ImageLightbox
        open={lightboxState.open}
        images={lightboxState.images}
        activeIndex={lightboxState.index}
        productName={lightboxState.name}
        onChangeIndex={(idx) =>
          setLightboxState((prev) => ({ ...prev, index: idx }))
        }
        onClose={() =>
          setLightboxState((prev) => ({ ...prev, open: false }))
        }
      />
    </div>
  );
}
