"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Expand,
  ImagePlus,
  Pencil,
  ShieldCheck,
  Tag,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import type { Category, Product, ProductImage } from "@/types/database";

export interface ProductFormValues {
  name: string;
  categoryId: string;
  price: number;
  priceOnRequest?: boolean;
  unit: string;
  flavors?: string;
  weights?: string;
  isEggless?: boolean;
  ingredients?: string;
  sku: string;
  leadTimeHours: number;
  description: string;
  isAvailable: boolean;
  isCustomOnly: boolean;
  trackStock?: boolean;
  stockQty?: number;
  lowStockThreshold?: number;
  costPrice?: number;
  itemGstRate?: number;
  imageUrls: string[];
}

const PRESET_PRODUCT_IMAGES = [
  {
    label: "Dark Chocolate Cake",
    url: "/images/products/dark-chocolate-entremet.svg",
  },
  {
    label: "Pistachio & Raspberry",
    url: "/images/products/pistachio-raspberry.svg",
  },
  {
    label: "Butter Croissants",
    url: "/images/products/butter-croissants.svg",
  },
  {
    label: "Caramel & Fig Tart",
    url: "/images/products/caramel-fig-tart.svg",
  },
  {
    label: "Country Sourdough",
    url: "/images/products/country-sourdough.svg",
  },
  {
    label: "Macaron Coffret",
    url: "/images/products/macaron-coffret.svg",
  },
];

interface ProductDetailModalProps {
  product: Product | null;
  categoryName: string;
  currency?: string;
  onClose: () => void;
  onEdit: (product: Product) => void;
  onRequestDelete: (product: Product) => void;
  onToggleAvailability: (productId: string) => void;
  onOpenLightbox: (images: ProductImage[], index: number, name: string) => void;
}

export function ProductDetailModal({
  product,
  categoryName,
  currency = DEFAULT_CURRENCY,
  onClose,
  onEdit,
  onRequestDelete,
  onToggleAvailability,
  onOpenLightbox,
}: ProductDetailModalProps) {
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);

  if (!product) return null;

  const images = product.images ?? [];
  const safeIdx = selectedImageIdx < images.length ? selectedImageIdx : 0;
  const activeImage = images[safeIdx];

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title={product.name}
      subtitle={`${categoryName} · SKU ${product.sku || "Not set"}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="grid gap-6 md:grid-cols-2">
        {/* Left: Clickable Image Gallery */}
        <div className="space-y-3">
          {activeImage ? (
            <button
              type="button"
              onClick={() => onOpenLightbox(images, safeIdx, product.name)}
              className="group relative block aspect-[4/3] w-full overflow-hidden rounded-xl border border-border-subtle bg-canvas text-left"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeImage.url}
                alt={activeImage.altText || product.name}
                className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
              />
              <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white">
                <Expand className="h-3.5 w-3.5" />
                Click to enlarge
              </span>
            </button>
          ) : (
            <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-canvas text-center text-xs text-ink-muted">
              <ImagePlus className="mb-2 h-6 w-6 text-gold" />
              No image attached yet. Click Edit Product to add one.
            </div>
          )}

          {images.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImageIdx(idx)}
                  className={`h-14 w-20 overflow-hidden rounded-lg border-2 transition ${
                    idx === safeIdx
                      ? "border-burgundy"
                      : "border-border-subtle opacity-70 hover:opacity-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.altText || `${product.name} preview ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Product Info & Owner Actions */}
        <div className="flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">{categoryName}</Badge>
              <Badge variant={product.isAvailable ? "success" : "danger"}>
                {product.isAvailable ? "Available" : "Paused"}
              </Badge>
              {product.isCustomOnly && <Badge variant="gold">Custom Only</Badge>}
            </div>

            <div className="rounded-xl border border-gold/40 bg-gold-soft p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[#96553E] dark:text-gold">
                <ShieldCheck className="h-4 w-4" />
                Owner-Controlled Catalog Price
              </p>
              <p className="mt-1 font-serif text-2xl font-semibold text-burgundy">
                {formatCurrency(product.price, currency)}{" "}
                <span className="font-sans text-xs font-normal text-ink-muted">
                  / {product.unit}
                </span>
              </p>
            </div>

            <p className="text-sm leading-relaxed text-ink">
              {product.description || "No product description added."}
            </p>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                <span className="flex items-center gap-1 text-ink-muted">
                  <Tag className="h-3.5 w-3.5 text-gold" /> SKU
                </span>
                <p className="mt-1 font-semibold text-ink">
                  {product.sku || "—"}
                </p>
              </div>
              <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                <span className="flex items-center gap-1 text-ink-muted">
                  <Clock className="h-3.5 w-3.5 text-gold" /> Lead Time
                </span>
                <p className="mt-1 font-semibold text-ink">
                  {product.leadTimeHours} hours
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-border-subtle pt-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onEdit(product)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-burgundy px-4 py-2 text-sm font-semibold text-white transition hover:bg-burgundy-hover"
              >
                <Pencil className="h-4 w-4" />
                Edit Product
              </button>
              <button
                type="button"
                onClick={() => onToggleAvailability(product.id)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-muted"
              >
                <CheckCircle2 className="h-4 w-4 text-gold" />
                {product.isAvailable ? "Pause Item" : "Mark Available"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => onRequestDelete(product)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 transition hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
            >
              <Trash2 className="h-4 w-4" />
              Delete Product
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

interface ProductFormModalProps {
  open: boolean;
  mode: "add" | "edit";
  initialProduct?: Product | null;
  categories: Category[];
  currency?: string;
  defaultCategoryId?: string;
  onClose: () => void;
  onSubmit: (values: ProductFormValues) => void;
}

export function ProductFormModal({
  open,
  mode,
  initialProduct,
  categories,
  currency = DEFAULT_CURRENCY,
  defaultCategoryId,
  onClose,
  onSubmit,
}: ProductFormModalProps) {
  const [name, setName] = useState(initialProduct?.name ?? "");
  const [categoryId, setCategoryId] = useState(
    initialProduct?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? ""
  );
  const [price, setPrice] = useState(
    initialProduct ? String(initialProduct.price) : ""
  );
  const [priceOnRequest, setPriceOnRequest] = useState(
    initialProduct?.priceOnRequest ?? false
  );
  const [unit, setUnit] = useState(initialProduct?.unit ?? "item");
  const [flavors, setFlavors] = useState(initialProduct?.flavors ?? "");
  const [weights, setWeights] = useState(initialProduct?.weights ?? "");
  const [isEggless, setIsEggless] = useState(initialProduct?.isEggless ?? false);
  const [ingredients, setIngredients] = useState(
    initialProduct?.ingredients ?? ""
  );
  const [sku, setSku] = useState(initialProduct?.sku ?? "");
  const [leadTimeHours, setLeadTimeHours] = useState(
    initialProduct ? String(initialProduct.leadTimeHours) : "24"
  );
  const [description, setDescription] = useState(
    initialProduct?.description ?? ""
  );
  const [isAvailable, setIsAvailable] = useState(
    initialProduct?.isAvailable ?? true
  );
  const [isCustomOnly, setIsCustomOnly] = useState(
    initialProduct?.isCustomOnly ?? false
  );
  const [trackStock, setTrackStock] = useState(
    initialProduct?.trackStock ?? false
  );
  const [stockQty, setStockQty] = useState(
    initialProduct?.stockQty !== undefined ? String(initialProduct.stockQty) : "0"
  );
  const [lowStockThreshold, setLowStockThreshold] = useState(
    initialProduct?.lowStockThreshold !== undefined
      ? String(initialProduct.lowStockThreshold)
      : "5"
  );
  const [costPrice, setCostPrice] = useState(
    initialProduct?.costPrice !== undefined ? String(initialProduct.costPrice) : ""
  );
  const [itemGstRate, setItemGstRate] = useState(
    initialProduct?.itemGstRate !== undefined ? String(initialProduct.itemGstRate) : ""
  );
  const [imageUrls, setImageUrls] = useState<string[]>(
    initialProduct?.images?.map((i) => i.url) ?? []
  );
  const [newImageUrl, setNewImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setErrorMsg(data.error || "Image upload failed.");
      } else {
        setImageUrls((prev) =>
          prev.includes(data.url!) ? prev : [...prev, data.url!]
        );
      }
    } catch {
      setErrorMsg("Failed to upload image file.");
    } finally {
      setUploading(false);
    }
  };

  const handleAddImageUrl = () => {
    const trimmed = newImageUrl.trim();
    if (!trimmed) {
      setErrorMsg("Enter an image URL or path before adding.");
      return;
    }
    if (imageUrls.includes(trimmed)) {
      setErrorMsg("That image is already attached to this product.");
      return;
    }
    setImageUrls((prev) => [...prev, trimmed]);
    setNewImageUrl("");
    setErrorMsg(null);
  };

  const handleSelectPreset = (url: string) => {
    if (!imageUrls.includes(url)) {
      setImageUrls((prev) => [...prev, url]);
    }
    setErrorMsg(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number.parseFloat(price);
    const parsedLead = Number.parseInt(leadTimeHours, 10);

    if (!name.trim()) {
      setErrorMsg("Product name is required.");
      return;
    }
    if (!categoryId) {
      setErrorMsg("Please select a category (create a category first if empty).");
      return;
    }
    if (!priceOnRequest && (Number.isNaN(parsedPrice) || parsedPrice <= 0)) {
      setErrorMsg(
        "Enter a valid owner-set price greater than 0, or enable 'Price on Request'."
      );
      return;
    }
    if (!unit.trim()) {
      setErrorMsg("Unit is required (e.g. 8-inch cake, box of 6, loaf).");
      return;
    }
    if (Number.isNaN(parsedLead) || parsedLead < 0) {
      setErrorMsg("Lead time must be 0 or more hours.");
      return;
    }

    onSubmit({
      name: name.trim(),
      categoryId,
      price: priceOnRequest ? 0 : parsedPrice,
      priceOnRequest,
      unit: unit.trim(),
      flavors: flavors.trim(),
      weights: weights.trim(),
      isEggless,
      ingredients: ingredients.trim(),
      sku: sku.trim(),
      leadTimeHours: parsedLead,
      description: description.trim(),
      isAvailable,
      isCustomOnly,
      trackStock,
      stockQty: Math.max(0, Number.parseInt(stockQty || "0", 10) || 0),
      lowStockThreshold: Math.max(
        0,
        Number.parseInt(lowStockThreshold || "5", 10) || 5
      ),
      costPrice:
        costPrice.trim() && Number.isFinite(Number.parseFloat(costPrice))
          ? Math.max(0, Number.parseFloat(costPrice))
          : undefined,
      itemGstRate:
        itemGstRate.trim() && Number.isFinite(Number.parseFloat(itemGstRate))
          ? Math.max(0, Number.parseFloat(itemGstRate))
          : undefined,
      imageUrls,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "add" ? "Add Bakery Product" : `Edit ${initialProduct?.name}`}
      subtitle="All catalog prices are set exclusively by the bakery owner and stored in the database."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink">
              Product Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Valrhona Dark Chocolate Entremet"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              Category *
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            >
              {categories.length === 0 && (
                <option value="">No categories available</option>
              )}
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              Owner Price ({currency}) {!priceOnRequest && "*"}
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              disabled={priceOnRequest}
              value={priceOnRequest ? "0" : price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="550"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none disabled:opacity-60"
            />
            <label className="mt-1.5 inline-flex items-center gap-2 text-[11px] text-ink-muted">
              <input
                type="checkbox"
                checked={priceOnRequest}
                onChange={(e) => setPriceOnRequest(e.target.checked)}
              />
              Price on Request (Keep price unset — AI never quotes ₹0)
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              Unit *
            </label>
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="8-inch cake / loaf / box of 6"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink">SKU</label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="CAKE-001"
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink">
                Lead Time (h)
              </label>
              <input
                type="number"
                min="0"
                value={leadTimeHours}
                onChange={(e) => setLeadTimeHours(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              Flavours (AI Knowledge)
            </label>
            <input
              type="text"
              value={flavors}
              onChange={(e) => setFlavors(e.target.value)}
              placeholder="Pineapple, Belgian Chocolate, Vanilla"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink">
              Available Weights / Sizes
            </label>
            <input
              type="text"
              value={weights}
              onChange={(e) => setWeights(e.target.value)}
              placeholder="500g, 1kg, 2kg"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-ink">
              <input
                type="checkbox"
                checked={isEggless}
                onChange={(e) => setIsEggless(e.target.checked)}
              />
              Eggless / 100% Vegetarian Option Available
            </label>
            <input
              type="text"
              value={ingredients}
              onChange={(e) => setIngredients(e.target.value)}
              placeholder="Optional dietary / allergen notes (nuts, dairy, gluten-free)"
              className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
          </div>

          <div className="sm:col-span-2 grid gap-3 rounded-xl border border-border-subtle bg-canvas p-3 text-xs sm:grid-cols-4">
            <label className="sm:col-span-4 inline-flex items-center gap-2 font-semibold text-ink">
              <input
                type="checkbox"
                checked={trackStock}
                onChange={(e) => setTrackStock(e.target.checked)}
              />
              Enable POS Inventory Stock Tracking (optional — leave off for made-to-order cakes)
            </label>
            {trackStock && (
              <>
                <div>
                  <label className="block font-medium text-ink">Stock Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  />
                </div>
                <div>
                  <label className="block font-medium text-ink">Low-Stock Alert</label>
                  <input
                    type="number"
                    min="0"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block font-medium text-ink">Cost Price (₹ Optional)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="Profit tracking"
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
              />
            </div>
            <div>
              <label className="block font-medium text-ink">Item GST % (Override)</label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={itemGstRate}
                onChange={(e) => setItemGstRate(e.target.value)}
                placeholder="Shop default"
                className="mt-1 w-full rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-ink"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tasting notes, ingredients, and presentation details..."
              className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-burgundy focus:outline-none"
            />
          </div>
        </div>

        {/* Product Images */}
        <div className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Product Images</p>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-burgundy/30 bg-burgundy-soft px-2.5 py-1 text-[11px] font-semibold text-burgundy transition hover:bg-burgundy hover:text-white">
              <ImagePlus className="h-3.5 w-3.5" />
              <span>{uploading ? "Uploading..." : "Upload File"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUploadFile}
                className="hidden"
              />
            </label>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newImageUrl}
              onChange={(e) => setNewImageUrl(e.target.value)}
              placeholder="/images/products/dark-chocolate-entremet.svg or https://..."
              className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink focus:border-burgundy focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddImageUrl}
              className="min-h-[34px] shrink-0 rounded-xl border border-burgundy/30 bg-burgundy-soft px-3 py-1.5 text-xs font-semibold text-burgundy transition hover:bg-burgundy hover:text-white"
            >
              Add Image
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-muted">Quick presets:</span>
            {PRESET_PRODUCT_IMAGES.map((preset) => (
              <button
                key={preset.url}
                type="button"
                onClick={() => handleSelectPreset(preset.url)}
                className="min-h-[32px] rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] text-ink-muted transition hover:border-gold hover:text-ink"
              >
                + {preset.label}
              </button>
            ))}
          </div>

          {imageUrls.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {imageUrls.map((url, idx) => (
                <div
                  key={url}
                  className="group relative h-16 w-24 overflow-hidden rounded-lg border border-border-subtle bg-surface"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`Attachment ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setImageUrls((prev) => prev.filter((u) => u !== url))
                    }
                    className="absolute top-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-700"
                    aria-label="Remove image"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-5 pt-1 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              className="h-4 w-4 accent-burgundy"
            />
            Available for orders
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={isCustomOnly}
              onChange={(e) => setIsCustomOnly(e.target.checked)}
              className="h-4 w-4 accent-burgundy"
            />
            Custom order only
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-border-subtle pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 text-sm font-medium text-ink transition hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-burgundy px-5 py-2 text-sm font-semibold text-white transition hover:bg-burgundy-hover"
          >
            {mode === "add" ? "Create Product" : "Save Changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
