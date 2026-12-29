"use client";

import React, { useMemo, useState } from "react";
import { Download, Expand, FileSpreadsheet, Globe2, Package, Pencil, Plus, ShieldCheck, Sparkles, Tags, Trash2 } from "lucide-react";
import { BulkImportModal } from "@/components/dashboard/pos/BulkImportModal";
import { BulkPriceModal } from "@/components/dashboard/pos/BulkPriceModal";
import { ProductLibraryImage } from "@/components/dashboard/pos/ProductLibraryImage";
import { UniversalCatalogModal } from "@/components/dashboard/pos/UniversalCatalogModal";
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
  onRefreshCatalog?: () => Promise<void>;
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
  onRefreshCatalog,
}: ProductsViewProps) {
  const [detailProductId, setDetailProductId] = useState<string | null>(null);
  const [universalOpen, setUniversalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [selectedBrandFilter, setSelectedBrandFilter] = useState<string>("ALL");
  const [loadingStarter, setLoadingStarter] = useState(false);
  const [catalogNotice, setCatalogNotice] = useState<string | null>(null);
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

  const brandOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.brand?.trim()) set.add(p.brand.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filtered = products.filter((p) => {
    const matchesCat =
      selectedCategoryFilter === "ALL" ||
      p.categoryId === selectedCategoryFilter;
    const matchesBrand =
      selectedBrandFilter === "ALL" ||
      (p.brand?.trim().toLowerCase() ?? "") === selectedBrandFilter.toLowerCase();
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.brand?.toLowerCase().includes(q) ?? false) ||
      (p.barcode?.toLowerCase().includes(q) ?? false) ||
      (p.sku?.toLowerCase().includes(q) ?? false) ||
      (p.aliases?.toLowerCase().includes(q) ?? false) ||
      (p.description?.toLowerCase().includes(q) ?? false);
    return matchesCat && matchesBrand && matchesSearch;
  });

  const handleLoadStarterPack = async () => {
    if (!onRefreshCatalog) return;
    setLoadingStarter(true);
    setCatalogNotice(null);
    try {
      const res = await fetch("/api/universal-catalog/starter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultStockQty: 25 }),
      });
      const data = (await res.json()) as {
        createdProducts?: number;
        createdVariants?: number;
        skippedExisting?: number;
        error?: string;
      };
      if (!res.ok) {
        setCatalogNotice(data.error || "Could not load starter catalog.");
      } else {
        await onRefreshCatalog();
        setCatalogNotice(
          data.createdProducts && data.createdProducts > 0
            ? `Added ${data.createdProducts} starter products (${data.createdVariants ?? 0} size SKUs) — now live in Products & POS!`
            : `All ${data.skippedExisting ?? 0} starter products are already in your catalog (no duplicates added).`
        );
      }
    } catch {
      setCatalogNotice("Network error while loading starter snacks catalog.");
    } finally {
      setLoadingStarter(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Product Name",
      "Brand",
      "Category",
      "Packet Weight",
      "Variant SKU",
      "Barcode",
      "MRP",
      "Selling Price",
      "Purchase Price",
      "Stock Qty",
      "Available",
    ];
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "");
      return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const rows: string[][] = [];
    for (const p of filtered) {
      const cat = categoryMap.get(p.categoryId) ?? "";
      if ((p.variants?.length ?? 0) > 0) {
        for (const v of p.variants!) {
          rows.push([
            p.name,
            p.brand ?? "",
            cat,
            v.packSize || p.packSize || p.unit,
            v.sku || p.sku || "",
            v.barcode || p.barcode || "",
            String(v.mrp ?? p.mrp ?? ""),
            String(v.price),
            String(p.costPrice ?? ""),
            String(v.stockQty ?? p.stockQty ?? 0),
            v.isAvailable && p.isAvailable ? "Yes" : "No",
          ]);
        }
      } else {
        rows.push([
          p.name,
          p.brand ?? "",
          cat,
          p.packSize || p.unit,
          p.sku || "",
          p.barcode || "",
          String(p.mrp ?? ""),
          String(p.price),
          String(p.costPrice ?? ""),
          String(p.stockQty ?? 0),
          p.isAvailable ? "Yes" : "No",
        ]);
      }
    }
    const csv = [headers, ...rows].map((r) => r.map(escapeCsv).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "bakery-pro-product-catalog.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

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
        subtitle="Real packaging catalog synced directly with POS Billing, Inventory & Stock Ledger."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {onRefreshCatalog && (
              <>
                <button
                  type="button"
                  disabled={loadingStarter}
                  onClick={() => void handleLoadStarterPack()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {loadingStarter ? "Loading..." : "Load 44 Starter SKUs"}
                </button>
                <button
                  type="button"
                  onClick={() => setUniversalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-border bg-sky-soft px-3 py-2 text-xs font-semibold text-sky-text transition hover:border-burgundy"
                >
                  <Globe2 className="h-4 w-4" />
                  Universal Catalogue
                </button>
                <button
                  type="button"
                  onClick={() => setBulkPriceOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs font-semibold text-ink transition hover:border-burgundy"
                >
                  <Tags className="h-3.5 w-3.5 text-sky-text" />
                  Bulk Price Edit
                </button>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs font-semibold text-ink transition hover:border-burgundy"
                >
                  <FileSpreadsheet className="h-4 w-4 text-burgundy" />
                  Import CSV/XLSX
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs font-semibold text-ink transition hover:border-burgundy"
            >
              <Download className="h-3.5 w-3.5 text-sky-text" />
              Export CSV
            </button>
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
          </div>
        }
      />

      {catalogNotice && (
        <div className="rounded-xl border border-sky-border bg-sky-soft/50 px-4 py-2.5 text-xs font-medium text-sky-text">
          {catalogNotice}
        </div>
      )}

      {/* Category Pills + Brand Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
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

        <select
          aria-label="Filter products by brand"
          value={selectedBrandFilter}
          onChange={(e) => setSelectedBrandFilter(e.target.value)}
          className="rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-ink"
        >
          <option value="ALL">All Brands ({brandOptions.length})</option>
          {brandOptions.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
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
                  <div
                    className={`relative aspect-[16/10] w-full overflow-hidden border-b border-border-subtle ${
                      primaryImage?.url?.startsWith("/images/universal/")
                        ? "bg-white"
                        : "bg-canvas"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        if (primaryImage) {
                          e.stopPropagation();
                          openLightbox(images, 0, product.name);
                        }
                      }}
                      className="block h-full w-full text-left"
                      aria-label={`Preview ${product.name} image`}
                    >
                      <ProductLibraryImage
                        src={primaryImage?.url}
                        alt={primaryImage?.altText || product.name}
                        categoryName={categoryMap.get(product.categoryId)}
                        fit={
                          primaryImage?.url?.startsWith("/images/universal/")
                            ? "contain"
                            : "cover"
                        }
                        className="transition duration-300 group-hover:scale-[1.03]"
                      />
                      {primaryImage && (
                        <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-[10px] font-medium text-white opacity-90 transition group-hover:bg-burgundy">
                          <Expand className="h-3 w-3" />
                          {images.length > 1
                            ? `Preview (${images.length})`
                            : "Preview"}
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="p-4 sm:p-5 pb-0 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <Badge variant="neutral">
                        {categoryMap.get(product.categoryId) ?? "Uncategorized"}
                      </Badge>
                      <div className="flex flex-wrap gap-1">
                        {(() => {
                          const trackedVars = (product.variants ?? []).filter(
                            (v) => v.trackStock
                          );
                          if (trackedVars.length > 0) {
                            const totalVarStock = trackedVars.reduce(
                              (sum, v) => sum + (v.stockQty ?? 0),
                              0
                            );
                            const anyZero = trackedVars.some(
                              (v) => (v.stockQty ?? 0) <= 0
                            );
                            const anyLow = trackedVars.some(
                              (v) =>
                                (v.stockQty ?? 0) > 0 &&
                                (v.stockQty ?? 0) <= (v.lowStockThreshold ?? 5)
                            );
                            return (
                              <Badge
                                variant={
                                  totalVarStock <= 0
                                    ? "danger"
                                    : anyZero || anyLow
                                      ? "warning"
                                      : "neutral"
                                }
                              >
                                {totalVarStock <= 0
                                  ? "Out of Stock"
                                  : anyZero
                                    ? `Stock: ${totalVarStock} (size out)`
                                    : `Stock: ${totalVarStock}`}
                              </Badge>
                            );
                          }
                          if (product.trackStock) {
                            return (
                              <Badge
                                variant={
                                  (product.stockQty ?? 0) <= 0
                                    ? "danger"
                                    : (product.stockQty ?? 0) <=
                                        (product.lowStockThreshold ?? 5)
                                      ? "warning"
                                      : "neutral"
                                }
                              >
                                {(product.stockQty ?? 0) <= 0
                                  ? "Out of Stock"
                                  : `Stock: ${product.stockQty}`}
                              </Badge>
                            );
                          }
                          return null;
                        })()}
                        <Badge variant={product.isAvailable ? "success" : "danger"}>
                          {product.isAvailable ? "Available" : "Paused"}
                        </Badge>
                      </div>
                    </div>
                    {(product.brand || product.packSize || product.sku) && (
                      <p className="mt-2.5 break-words text-[10px] font-bold uppercase tracking-wider text-sky-text">
                        {product.brand || "Brand N/A"}
                        {product.packSize ? ` · ${product.packSize}` : ""}
                        {product.barcode
                          ? ` · Barcode: ${product.barcode}`
                          : product.sku
                            ? ` · SKU: ${product.sku}`
                            : ""}
                      </p>
                    )}
                    <h3 className="mt-1 font-serif text-lg font-semibold text-ink transition group-hover:text-burgundy">
                      {product.name}
                    </h3>
                    {(product.variants?.length ?? 0) > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {product.variants!.map((v) => {
                          const vOut = v.trackStock && (v.stockQty ?? 0) <= 0;
                          const vLow =
                            v.trackStock &&
                            !vOut &&
                            (v.stockQty ?? 0) <= (v.lowStockThreshold ?? 5);
                          return (
                            <span
                              key={v.id}
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                vOut
                                  ? "border-rose-300 bg-rose-50 text-rose-700"
                                  : vLow
                                    ? "border-amber-300 bg-amber-50 text-amber-800"
                                    : "border-sky-border bg-sky-soft/50 text-sky-text"
                              }`}
                            >
                              {v.packSize || v.name} · {formatCurrency(v.price, currency)}
                              {v.trackStock ? ` (${v.stockQty ?? 0})` : ""}
                            </span>
                          );
                        })}
                      </div>
                    )}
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
                        Owner Selling Price
                        {product.mrp !== undefined && product.mrp > 0 && (
                          <span className="ml-1 rounded bg-canvas px-1.5 py-0.5 text-[10px] font-semibold">
                            MRP {formatCurrency(product.mrp, currency)}
                          </span>
                        )}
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

      {onRefreshCatalog && (
        <>
          <UniversalCatalogModal
            open={universalOpen}
            onClose={() => setUniversalOpen(false)}
            currency={currency}
            categories={categories}
            onAdopted={onRefreshCatalog}
          />
          <BulkImportModal
            open={importOpen}
            onClose={() => setImportOpen(false)}
            onImported={onRefreshCatalog}
          />
          <BulkPriceModal
            open={bulkPriceOpen}
            onClose={() => setBulkPriceOpen(false)}
            products={products}
            currency={currency}
            onSaved={onRefreshCatalog}
          />
        </>
      )}
    </div>
  );
}
