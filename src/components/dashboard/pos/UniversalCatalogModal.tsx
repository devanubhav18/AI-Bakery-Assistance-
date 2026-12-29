"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FolderPlus,
  Globe2,
  ImageOff,
  Info,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { ProductLibraryImage } from "@/components/dashboard/pos/ProductLibraryImage";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { formatCurrency } from "@/lib/currency";
import type {
  Category,
  UniversalCategoryView,
  UniversalProductVariantPreset,
  UniversalProductView,
} from "@/types/database";

interface UniversalCatalogModalProps {
  open: boolean;
  onClose: () => void;
  currency: string;
  categories: Category[];
  initialSearch?: string;
  onAdopted: () => Promise<void>;
}

interface CatalogStats {
  totalProducts: number;
  verifiedImages: number;
  pendingImages: number;
}

interface AdminSummary {
  totalCategories: number;
  totalProducts: number;
  activeProducts: number;
  inactiveProducts: number;
  totalVariants: number;
  verifiedImages: number;
  pendingImages: number;
  mrpPopulatedCount: number;
  licenseBreakdown: { sourceLicense: string; count: number }[];
}

export function UniversalCatalogModal({
  open,
  onClose,
  currency,
  categories,
  initialSearch = "",
  onAdopted,
}: UniversalCatalogModalProps) {
  const [mode, setMode] = useState<"browse" | "admin">("browse");
  const [query, setQuery] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [imageFilter, setImageFilter] = useState<"ALL" | "VERIFIED" | "IMAGE_PENDING">("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  const [items, setItems] = useState<UniversalProductView[]>([]);
  const [masterCategories, setMasterCategories] = useState<string[]>([]);
  const [categoryDetails, setCategoryDetails] = useState<UniversalCategoryView[]>([]);
  const [stats, setStats] = useState<CatalogStats | null>(null);
  const [canManageMaster, setCanManageMaster] = useState(false);
  const [providerInfo, setProviderInfo] = useState<{
    id: string;
    configured: boolean;
    status: string;
    note: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Per-card variant selection
  const [selectedVariantByCard, setSelectedVariantByCard] = useState<Record<string, number>>({});

  // Shop adoption form state
  const [adoptTarget, setAdoptTarget] = useState<UniversalProductView | null>(null);
  const [sellingPrice, setSellingPrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [itemGstRate, setItemGstRate] = useState("");
  const [priceOnRequest, setPriceOnRequest] = useState(false);
  const [shopCategoryId, setShopCategoryId] = useState("");
  const [shopSku, setShopSku] = useState("");
  const [trackStock, setTrackStock] = useState(true);
  const [stockQty, setStockQty] = useState("10");
  const [showInPos, setShowInPos] = useState(true);
  const [showInWhatsapp, setShowInWhatsapp] = useState(true);
  const [allowAiImageShare, setAllowAiImageShare] = useState(true);
  const [allowAiPriceShare, setAllowAiPriceShare] = useState(true);
  const [variantChecked, setVariantChecked] = useState<Record<number, boolean>>({});
  const [variantPrices, setVariantPrices] = useState<Record<number, string>>({});
  const [variantStocks, setVariantStocks] = useState<Record<number, string>>({});
  const [adopting, setAdopting] = useState(false);

  // Admin panel state
  const [adminSummary, setAdminSummary] = useState<AdminSummary | null>(null);
  const [adminProducts, setAdminProducts] = useState<UniversalProductView[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");
  const [editingMaster, setEditingMaster] = useState<Partial<UniversalProductView> | null>(null);
  const [adminUploading, setAdminUploading] = useState(false);
  const [adminSaving, setAdminSaving] = useState(false);

  const loadMaster = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (selectedCategory !== "ALL") params.set("category", selectedCategory);
      if (imageFilter !== "ALL") params.set("imageStatus", imageFilter);
      params.set("page", String(page));
      params.set("pageSize", "24");

      const res = await fetch(`/api/universal-catalog?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        items?: UniversalProductView[];
        categories?: string[];
        categoryDetails?: UniversalCategoryView[];
        pagination?: { page: number; totalPages: number; totalItems: number };
        stats?: CatalogStats;
        canManageMaster?: boolean;
        externalProvider?: {
          id: string;
          configured: boolean;
          status: string;
          note: string;
        };
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to load universal product catalogue.");
        return;
      }
      setItems(data.items ?? []);
      setMasterCategories(data.categories ?? []);
      setCategoryDetails(data.categoryDetails ?? []);
      setTotalPages(data.pagination?.totalPages ?? 1);
      setTotalItems(data.pagination?.totalItems ?? (data.items?.length ?? 0));
      setStats(data.stats ?? null);
      setCanManageMaster(Boolean(data.canManageMaster));
      setProviderInfo(data.externalProvider ?? null);
    } catch {
      setError("Network error loading universal product catalogue.");
    } finally {
      setLoading(false);
    }
  }, [open, query, selectedCategory, imageFilter, page]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadMaster();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadMaster]);

  const loadAdminData = useCallback(async () => {
    if (!open || mode !== "admin" || !canManageMaster) return;
    setAdminLoading(true);
    try {
      const res = await fetch("/api/universal-catalog/admin", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        summary?: AdminSummary;
        products?: UniversalProductView[];
      };
      setAdminSummary(data.summary ?? null);
      setAdminProducts(data.products ?? []);
    } finally {
      setAdminLoading(false);
    }
  }, [open, mode, canManageMaster]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAdminData();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAdminData]);

  const startAdopt = (item: UniversalProductView) => {
    setAdoptTarget(item);
    setSellingPrice(""); // NEVER auto-copy MRP into selling price
    setCostPrice("");
    setItemGstRate("");
    setPriceOnRequest(false);
    setShopSku(item.sku || "");
    const matchingCat = categories.find(
      (c) => c.name.toLowerCase() === item.categoryName.toLowerCase()
    );
    setShopCategoryId(matchingCat?.id || "");
    setTrackStock(true);
    setStockQty("10");
    setShowInPos(true);
    setShowInWhatsapp(true);
    setAllowAiImageShare(true);
    setAllowAiPriceShare(true);

    const cardVarIdx = selectedVariantByCard[item.id] ?? 0;
    const initChecked: Record<number, boolean> = {};
    const initStocks: Record<number, string> = {};
    if (item.variants.length > 0 && item.variants[cardVarIdx]) {
      initChecked[cardVarIdx] = true;
    }
    item.variants.forEach((_, idx) => {
      initStocks[idx] = "10";
    });
    setVariantChecked(initChecked);
    setVariantPrices({});
    setVariantStocks(initStocks);
    setError(null);
    setStatusMsg(null);
  };

  const handleAdoptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adoptTarget) return;

    const sp = Number.parseFloat(sellingPrice);
    if (!priceOnRequest && (!Number.isFinite(sp) || sp <= 0)) {
      setError(
        "Enter your shop's selling price (> 0), or check 'Price on Request'. MRP is reference-only and never auto-filled."
      );
      return;
    }

    const chosenVariants = adoptTarget.variants
      .map((v, idx) => ({ v, idx }))
      .filter(({ idx }) => variantChecked[idx])
      .map(({ v, idx }) => ({
        name: v.name,
        packSize: v.packSize,
        unit: v.unit,
        sku: v.sku,
        barcode: v.barcode,
        mrp: v.mrp,
        imageUrl: v.imageUrl,
        sellingPrice: priceOnRequest ? 0 : Number.parseFloat(variantPrices[idx] || sellingPrice || ""),
        trackStock,
        stockQty: Math.max(0, Number.parseInt(variantStocks[idx] || stockQty || "0", 10) || 0),
      }));

    for (const cv of chosenVariants) {
      if (!priceOnRequest && (!Number.isFinite(cv.sellingPrice) || cv.sellingPrice <= 0)) {
        setError(`Enter a valid selling price (> 0) for selected variant "${cv.name}".`);
        return;
      }
    }

    setAdopting(true);
    setError(null);
    try {
      const cpNum = costPrice.trim() ? Number.parseFloat(costPrice) : undefined;
      const gstNum = itemGstRate.trim() ? Number.parseFloat(itemGstRate) : undefined;

      const res = await fetch("/api/universal-catalog/adopt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          universalProductId: adoptTarget.id,
          categoryId: shopCategoryId || undefined,
          sellingPrice: priceOnRequest ? 0 : sp,
          costPrice: cpNum !== undefined && Number.isFinite(cpNum) ? cpNum : undefined,
          itemGstRate: gstNum !== undefined && Number.isFinite(gstNum) ? gstNum : undefined,
          priceOnRequest,
          shopSku: shopSku.trim() || undefined,
          trackStock,
          stockQty: Math.max(0, Number.parseInt(stockQty || "0", 10) || 0),
          showInPos,
          showInWhatsapp,
          allowAiImageShare,
          allowAiPriceShare,
          variants: chosenVariants,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to add product to shop.");
        return;
      }
      setStatusMsg(
        priceOnRequest
          ? `Added "${adoptTarget.name}" to your shop catalog (Price on Request).`
          : `Added "${adoptTarget.name}" to your shop catalog at ${formatCurrency(sp, currency)}.`
      );
      setAdoptTarget(null);
      await onAdopted();
      await loadMaster();
    } catch {
      setError("Network error adding product to shop.");
    } finally {
      setAdopting(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setAdminSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/universal-catalog/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_CATEGORY",
          name: newCatName.trim(),
          description: newCatDesc.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to create universal category.");
        return;
      }
      setNewCatName("");
      setNewCatDesc("");
      setStatusMsg(`Created master category "${newCatName.trim()}".`);
      await Promise.all([loadAdminData(), loadMaster()]);
    } finally {
      setAdminSaving(false);
    }
  };

  const handleAdminImageUpload = async (file: File) => {
    setAdminUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || "Upload failed.");
        return;
      }
      setEditingMaster((prev) =>
        prev
          ? {
              ...prev,
              imageUrl: data.url,
              imageStatus: "VERIFIED",
              imageSource: prev.imageSource || "Admin Verified Upload",
              imageLicense: prev.imageLicense || "Commercial Permitted",
            }
          : prev
      );
    } finally {
      setAdminUploading(false);
    }
  };

  const handleQuickCardPhotoUpload = async (
    productId: string,
    productName: string,
    file: File
  ) => {
    setAdminUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const upRes = await fetch("/api/uploads", { method: "POST", body: fd });
      const upData = (await upRes.json()) as { url?: string; error?: string };
      if (!upRes.ok || !upData.url) {
        setError(upData.error || "Image upload failed.");
        return;
      }
      const patchRes = await fetch("/api/universal-catalog/admin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: productId,
          imageUrl: upData.url,
          imageStatus: "VERIFIED",
          imageSource: "Owner / Admin Packshot Upload",
          imageLicense: "OWNER_VERIFIED_ASSET",
        }),
      });
      const patchData = (await patchRes.json()) as { error?: string };
      if (!patchRes.ok) {
        setError(patchData.error || "Failed to update master product photo.");
        return;
      }
      setStatusMsg(`Uploaded verified packshot for "${productName}".`);
      await loadMaster();
    } finally {
      setAdminUploading(false);
    }
  };

  const handleSaveMasterProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaster) return;
    setAdminSaving(true);
    setError(null);
    try {
      const isEdit = Boolean(editingMaster.id);
      const res = await fetch("/api/universal-catalog/admin", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingMaster),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save master product.");
        return;
      }
      setStatusMsg(
        isEdit
          ? `Updated master product "${editingMaster.name}".`
          : `Created master product "${editingMaster.name}".`
      );
      setEditingMaster(null);
      await Promise.all([loadAdminData(), loadMaster()]);
    } finally {
      setAdminSaving(false);
    }
  };

  const getCategoryCount = (catName: string): number | undefined => {
    return categoryDetails.find((c) => c.name === catName)?.productCount;
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Universal Bakery & Retail Catalogue"
      subtitle="Add verified common Indian chocolates, chips, biscuits, cold drinks, cakes, and accessories to your shop in seconds."
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4 text-xs">
        {/* Top Status & Mode Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-border bg-sky-soft px-3.5 py-2.5 text-sky-text">
          <div className="flex flex-wrap items-center gap-2">
            <Globe2 className="h-4 w-4 shrink-0" />
            <span>
              <strong>Master Catalogue:</strong>{" "}
              {stats
                ? stats.pendingImages > 0
                  ? `${stats.totalProducts} products · ${stats.verifiedImages} verified photos · ${stats.pendingImages} pending`
                  : `${stats.totalProducts} verified products · Ready to add`
                : "Ready to browse"}
            </span>
            {providerInfo && (
              <Badge variant={providerInfo.configured ? "success" : "warning"}>
                {providerInfo.id}: {providerInfo.configured ? "Connected" : "Internal Active"}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {canManageMaster && (
              <>
                <button
                  type="button"
                  onClick={() => setMode("browse")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    mode === "browse"
                      ? "bg-burgundy text-white"
                      : "bg-surface text-ink hover:bg-canvas"
                  }`}
                >
                  Browse &amp; Add to Shop
                </button>
                <button
                  type="button"
                  onClick={() => setMode("admin")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    mode === "admin"
                      ? "bg-burgundy text-white"
                      : "bg-surface text-ink hover:bg-canvas"
                  }`}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Admin Manager
                </button>
              </>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 font-medium text-rose-900">
            {error}
          </div>
        )}

        {mode === "admin" && canManageMaster ? (
          <div className="space-y-4">
            {adminSummary && (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[10px] font-semibold uppercase text-ink-muted">Categories</p>
                  <p className="mt-0.5 text-lg font-bold text-ink">{adminSummary.totalCategories}</p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[10px] font-semibold uppercase text-ink-muted">Master Products</p>
                  <p className="mt-0.5 text-lg font-bold text-ink">
                    {adminSummary.activeProducts} <span className="text-xs font-normal text-ink-muted">/ {adminSummary.totalProducts}</span>
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[10px] font-semibold uppercase text-ink-muted">Pack Variants</p>
                  <p className="mt-0.5 text-lg font-bold text-ink">{adminSummary.totalVariants}</p>
                </div>
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase text-emerald-800">Verified Photos</p>
                  <p className="mt-0.5 text-lg font-bold text-emerald-900">{adminSummary.verifiedImages}</p>
                </div>
                <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase text-amber-800">Image Pending</p>
                  <p className="mt-0.5 text-lg font-bold text-amber-900">{adminSummary.pendingImages}</p>
                </div>
              </div>
            )}

            {editingMaster ? (
              <form
                onSubmit={handleSaveMasterProduct}
                className="space-y-3 rounded-2xl border border-sky-border bg-canvas p-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-base font-semibold text-ink">
                    {editingMaster.id ? `Edit: ${editingMaster.name}` : "Add New Universal Product"}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingMaster(null)}
                    className="rounded-lg border border-border-subtle bg-surface px-3 py-1 font-semibold text-ink"
                  >
                    Back
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block font-semibold text-ink">Product Name *</label>
                    <input
                      type="text"
                      required
                      value={editingMaster.name || ""}
                      onChange={(e) =>
                        setEditingMaster((p) => ({ ...p, name: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-ink">Brand</label>
                    <input
                      type="text"
                      value={editingMaster.brand || ""}
                      onChange={(e) =>
                        setEditingMaster((p) => ({ ...p, brand: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-ink">Category *</label>
                    <select
                      value={editingMaster.categoryName || masterCategories[0] || "Chocolates"}
                      onChange={(e) =>
                        setEditingMaster((p) => ({ ...p, categoryName: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                    >
                      {masterCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-ink">Verified Barcode</label>
                    <input
                      type="text"
                      value={editingMaster.barcode || ""}
                      onChange={(e) =>
                        setEditingMaster((p) => ({ ...p, barcode: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-ink">Pack Size</label>
                    <input
                      type="text"
                      value={editingMaster.packSize || ""}
                      onChange={(e) =>
                        setEditingMaster((p) => ({ ...p, packSize: e.target.value }))
                      }
                      placeholder="e.g. 50g, 1L, 1 pc"
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-ink">Verified Reference MRP ({currency})</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editingMaster.mrp ?? ""}
                      onChange={(e) =>
                        setEditingMaster((p) => ({
                          ...p,
                          mrp: e.target.value ? Number.parseFloat(e.target.value) : undefined,
                        }))
                      }
                      placeholder="Leave blank if unknown"
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-ink">
                      Verified Photograph URL or Upload
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        type="text"
                        value={editingMaster.imageUrl || ""}
                        onChange={(e) =>
                          setEditingMaster((p) => ({
                            ...p,
                            imageUrl: e.target.value,
                            imageStatus: e.target.value.trim() ? "VERIFIED" : "IMAGE_PENDING",
                          }))
                        }
                        placeholder="/images/universal/... or https://..."
                        className="flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-sky-border bg-sky-soft px-3 py-1.5 font-semibold text-sky-text">
                        <Upload className="h-3.5 w-3.5" />
                        {adminUploading ? "Uploading..." : "Upload"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleAdminImageUpload(f);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-ink">Image Source / License</label>
                    <input
                      type="text"
                      value={editingMaster.imageLicense || ""}
                      onChange={(e) =>
                        setEditingMaster((p) => ({ ...p, imageLicense: e.target.value }))
                      }
                      placeholder="e.g. CC-BY-SA-3.0 / Official"
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <label className="inline-flex items-center gap-2 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={editingMaster.isActive ?? true}
                      onChange={(e) =>
                        setEditingMaster((p) => ({ ...p, isActive: e.target.checked }))
                      }
                    />
                    Active in Universal Catalogue (uncheck to discontinue)
                  </label>
                  <button
                    type="submit"
                    disabled={adminSaving}
                    className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-60"
                  >
                    {adminSaving ? "Saving..." : "Save Master Product"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3">
                  <form onSubmit={handleCreateCategory} className="flex flex-wrap items-center gap-2">
                    <FolderPlus className="h-4 w-4 text-sky-text" />
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="New category name"
                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-ink"
                    />
                    <input
                      type="text"
                      value={newCatDesc}
                      onChange={(e) => setNewCatDesc(e.target.value)}
                      placeholder="Description (optional)"
                      className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-ink"
                    />
                    <button
                      type="submit"
                      disabled={adminSaving}
                      className="rounded-lg bg-sky-soft px-3 py-1 font-semibold text-sky-text border border-sky-border"
                    >
                      Add Category
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingMaster({
                        name: "",
                        categoryName: masterCategories[0] || "Chocolates",
                        unit: "item",
                        isActive: true,
                        imageStatus: "IMAGE_PENDING",
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-burgundy px-3 py-1.5 font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Master Product
                  </button>
                </div>

                {adminSummary && adminSummary.licenseBreakdown.length > 0 && (
                  <div className="flex flex-wrap gap-2 rounded-xl border border-border-subtle bg-canvas p-3">
                    <span className="font-semibold text-ink">Image Licenses:</span>
                    {adminSummary.licenseBreakdown.map((b) => (
                      <Badge key={b.sourceLicense} variant="neutral">
                        {b.sourceLicense}: {b.count}
                      </Badge>
                    ))}
                  </div>
                )}

                {adminLoading ? (
                  <p className="py-6 text-center text-ink-muted">Loading admin catalogue...</p>
                ) : (
                  <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-border-subtle">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-canvas text-ink-muted">
                        <tr>
                          <th className="p-2">Product</th>
                          <th className="p-2">Category</th>
                          <th className="p-2">Photo Status &amp; License</th>
                          <th className="p-2">Barcode / MRP</th>
                          <th className="p-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {adminProducts.map((p) => (
                          <tr key={p.id} className={!p.isActive ? "opacity-50" : ""}>
                            <td className="p-2 font-semibold text-ink">
                              {p.name}
                              {p.brand ? (
                                <span className="block font-normal text-ink-muted">{p.brand} · {p.packSize}</span>
                              ) : null}
                            </td>
                            <td className="p-2 text-ink-muted">{p.categoryName}</td>
                            <td className="p-2">
                              {p.imageStatus === "VERIFIED" && p.imageUrl ? (
                                <span className="text-emerald-700 font-medium">
                                  VERIFIED ({p.imageSource || "Verified"} · {p.imageLicense || "Permitted"})
                                </span>
                              ) : (
                                <Badge variant="warning">IMAGE_PENDING</Badge>
                              )}
                            </td>
                            <td className="p-2 font-mono text-[10px] text-ink-muted">
                              {p.barcode || "No barcode"}
                              {p.mrp !== undefined ? ` · MRP ${formatCurrency(p.mrp, currency)}` : ""}
                            </td>
                            <td className="p-2 text-right">
                              <button
                                type="button"
                                onClick={() => setEditingMaster(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 py-1 font-semibold text-ink hover:border-burgundy"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : adoptTarget ? (
          <form
            onSubmit={handleAdoptSubmit}
            className="space-y-4 rounded-2xl border border-sky-border bg-canvas p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-border-subtle bg-white">
                  <ProductLibraryImage
                    src={
                      adoptTarget.variants[selectedVariantByCard[adoptTarget.id] ?? 0]
                        ?.imageUrl || adoptTarget.imageUrl
                    }
                    alt={adoptTarget.name}
                    categoryName={adoptTarget.categoryName}
                    fit="contain"
                  />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-text">
                    Add to My Shop Catalogue
                  </p>
                  <h3 className="font-serif text-lg font-semibold text-ink">
                    {adoptTarget.name}
                  </h3>
                  <p className="text-ink-muted">
                    {adoptTarget.brand ? `${adoptTarget.brand} · ` : ""}
                    {adoptTarget.packSize || adoptTarget.unit}
                    {adoptTarget.barcode ? ` · Barcode: ${adoptTarget.barcode}` : ""}
                    {adoptTarget.mrp !== undefined
                      ? ` · Ref MRP: ${formatCurrency(adoptTarget.mrp, currency)}`
                      : ""}
                  </p>
                  {adoptTarget.imageAttribution && (
                    <p className="mt-0.5 text-[10px] text-ink-subtle">
                      Photo: {adoptTarget.imageAttribution}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdoptTarget(null)}
                className="rounded-xl border border-border-subtle bg-surface px-3 py-1.5 font-semibold text-ink"
              >
                Back to Catalogue
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Your bakery controls its own selling price, stock, and tax rules. Unverified MRPs are never assumed or copied into your selling price.
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block font-semibold text-ink">
                    Selling Price ({currency}) {!priceOnRequest ? "*" : ""}
                  </label>
                  {adoptTarget.mrp !== undefined && (
                    <button
                      type="button"
                      onClick={() => {
                        setPriceOnRequest(false);
                        setSellingPrice(String(adoptTarget.mrp));
                        const nextVp: Record<number, string> = { ...variantPrices };
                        adoptTarget.variants.forEach((v, idx) => {
                          if (v.mrp !== undefined) nextVp[idx] = String(v.mrp);
                        });
                        setVariantPrices(nextVp);
                      }}
                      className="rounded-lg border border-sky-border bg-sky-soft px-2 py-0.5 text-[10px] font-semibold text-sky-text transition hover:border-burgundy"
                    >
                      Copy MRP ({formatCurrency(adoptTarget.mrp, currency)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  required={!priceOnRequest}
                  disabled={priceOnRequest}
                  min="0.01"
                  step="0.01"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="Enter your selling price"
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-ink disabled:opacity-50"
                />
                <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
                  <input
                    type="checkbox"
                    checked={priceOnRequest}
                    onChange={(e) => setPriceOnRequest(e.target.checked)}
                  />
                  Price on request (custom/quote)
                </label>
              </div>
              <div>
                <label className="block font-semibold text-ink">
                  Purchase Price ({currency}, optional)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="Wholesale / cost price"
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-ink"
                />
                <label className="mt-1.5 block font-semibold text-ink">
                  GST % Override (optional)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={itemGstRate}
                  onChange={(e) => setItemGstRate(e.target.value)}
                  placeholder="Use shop default GST"
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">Shop Category</label>
                <select
                  value={shopCategoryId}
                  onChange={(e) => setShopCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-ink"
                >
                  <option value="">
                    Auto-create / match &quot;{adoptTarget.categoryName}&quot;
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <label className="mt-1.5 block font-semibold text-ink">Shop SKU</label>
                <input
                  type="text"
                  value={shopSku}
                  onChange={(e) => setShopSku(e.target.value)}
                  placeholder="Optional shop SKU"
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-ink"
                />
              </div>
              <div>
                <label className="block font-semibold text-ink">Opening Stock</label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trackStock}
                    onChange={(e) => setTrackStock(e.target.checked)}
                    title="Track stock"
                  />
                  <input
                    type="number"
                    min="0"
                    disabled={!trackStock}
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-ink disabled:opacity-50"
                  />
                </div>
                <p className="mt-1 text-[10px] text-ink-muted">
                  Only checked items/quantities are added to your inventory.
                </p>
              </div>
            </div>

            {/* Channel & AI Permissions */}
            <div className="grid gap-2 rounded-xl border border-border-subtle bg-surface p-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="inline-flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={showInPos}
                  onChange={(e) => setShowInPos(e.target.checked)}
                />
                Show in POS
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={showInWhatsapp}
                  onChange={(e) => setShowInWhatsapp(e.target.checked)}
                />
                Show in WhatsApp
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={allowAiImageShare}
                  onChange={(e) => setAllowAiImageShare(e.target.checked)}
                />
                Allow AI Image Share
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={allowAiPriceShare}
                  onChange={(e) => setAllowAiPriceShare(e.target.checked)}
                />
                Allow AI Price Share
              </label>
            </div>

            {adoptTarget.variants.length > 0 && (
              <div className="space-y-2 rounded-xl border border-border-subtle bg-surface p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-ink">
                    Select Pack Variants &amp; Enter Selling Price
                  </p>
                  {adoptTarget.variants.some((v) => v.mrp !== undefined) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPriceOnRequest(false);
                        const nextVp: Record<number, string> = { ...variantPrices };
                        adoptTarget.variants.forEach((v, idx) => {
                          if (v.mrp !== undefined) nextVp[idx] = String(v.mrp);
                        });
                        setVariantPrices(nextVp);
                      }}
                      className="rounded-lg border border-sky-border bg-sky-soft px-2.5 py-1 text-[10px] font-semibold text-sky-text"
                    >
                      Copy All Variant MRPs
                    </button>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {adoptTarget.variants.map((v: UniversalProductVariantPreset, idx: number) => {
                    const checked = Boolean(variantChecked[idx]);
                    return (
                      <div
                        key={`${v.name}_${idx}`}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                          checked
                            ? "border-sky-border bg-sky-soft/40"
                            : "border-border-subtle bg-canvas"
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setVariantChecked((prev) => ({
                                ...prev,
                                [idx]: e.target.checked,
                              }))
                            }
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">{v.name}</p>
                            <p className="truncate text-[10px] text-ink-muted">
                              {v.packSize || v.unit || ""}
                              {v.barcode ? ` · ${v.barcode}` : ""}
                              {v.mrp !== undefined
                                ? ` · Ref MRP ${formatCurrency(v.mrp, currency)}`
                                : ""}
                            </p>
                          </div>
                        </label>
                        {checked && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              disabled={priceOnRequest}
                              value={variantPrices[idx] ?? sellingPrice}
                              onChange={(e) =>
                                setVariantPrices((prev) => ({
                                  ...prev,
                                  [idx]: e.target.value,
                                }))
                              }
                              placeholder="Sell ₹"
                              className="w-20 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink disabled:opacity-50"
                            />
                            {trackStock && (
                              <input
                                type="number"
                                min="0"
                                value={variantStocks[idx] ?? stockQty}
                                onChange={(e) =>
                                  setVariantStocks((prev) => ({
                                    ...prev,
                                    [idx]: e.target.value,
                                  }))
                                }
                                title="Opening stock"
                                className="w-14 rounded-lg border border-border-subtle bg-surface px-1.5 py-1 text-ink"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdoptTarget(null)}
                className="rounded-xl border border-border-subtle bg-surface px-4 py-2 font-medium text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adopting}
                className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-60"
              >
                {adopting ? "Adding..." : "Add to My Shop"}
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Search & Image Status Row */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search thousands of products by name, brand, barcode, category..."
                  className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pl-8 pr-3 text-ink"
                />
              </div>
              {(stats?.pendingImages ?? 0) > 0 && (
                <select
                  value={imageFilter}
                  onChange={(e) => {
                    setImageFilter(e.target.value as "ALL" | "VERIFIED" | "IMAGE_PENDING");
                    setPage(1);
                  }}
                  className="rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-ink"
                >
                  <option value="ALL">All Photos ({stats?.totalProducts ?? 0})</option>
                  <option value="VERIFIED">Verified Photos ({stats?.verifiedImages ?? 0})</option>
                  <option value="IMAGE_PENDING">Image Pending ({stats?.pendingImages ?? 0})</option>
                </select>
              )}
            </div>

            {/* Category Filter Pills */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("ALL");
                  setPage(1);
                }}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  selectedCategory === "ALL"
                    ? "border-sky-border bg-sky-soft text-sky-text"
                    : "border-border-subtle bg-canvas text-ink-muted hover:text-ink"
                }`}
              >
                All Categories
              </button>
              {masterCategories.map((c) => {
                const count = getCategoryCount(c);
                if (!count) return null;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(c);
                      setPage(1);
                    }}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      selectedCategory === c
                        ? "border-sky-border bg-sky-soft text-sky-text"
                        : "border-border-subtle bg-canvas text-ink-muted hover:text-ink"
                    }`}
                  >
                    {c}
                    {count !== undefined ? ` (${count})` : ""}
                  </button>
                );
              })}
            </div>

            {loading ? (
              <p className="py-10 text-center text-ink-muted">
                Loading universal bakery catalogue...
              </p>
            ) : items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-subtle p-8 text-center text-ink-muted">
                <Info className="mx-auto mb-2 h-5 w-5 text-sky-text" />
                No universal catalogue items matched your filter.
              </div>
            ) : (
              <>
                <div className="grid max-h-[54vh] gap-3.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => {
                    const selectedIdx = selectedVariantByCard[item.id] ?? 0;
                    const activeVariant =
                      item.variants.length > 0 ? item.variants[selectedIdx] : undefined;
                    const hasVariantSpecificImages = item.variants.some((v) =>
                      Boolean(v.imageUrl)
                    );
                    const displayImg = activeVariant
                      ? hasVariantSpecificImages
                        ? activeVariant.imageUrl || null
                        : item.imageUrl
                      : item.imageUrl;
                    const displayPack = activeVariant?.packSize || item.packSize || item.unit;
                    const displayBarcode = activeVariant?.barcode || item.barcode;
                    const displayMrp = activeVariant?.mrp ?? item.mrp;
                    const isVerified = item.imageStatus === "VERIFIED" && Boolean(displayImg);

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs transition hover:border-sky-border"
                      >
                        <div>
                          {/* Clean White Square Product Image Frame */}
                          <div className="relative aspect-square w-full overflow-hidden border-b border-border-subtle bg-white">
                            <ProductLibraryImage
                              src={displayImg}
                              alt={item.name}
                              categoryName={item.categoryName}
                              fit="contain"
                            />
                            <span className="absolute top-2 left-2 rounded-lg bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                              {item.categoryName}
                            </span>
                            {!isVerified && (
                              <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                <ImageOff className="h-3 w-3" />
                                IMAGE_PENDING
                              </span>
                            )}
                            {!isVerified && canManageMaster && (
                              <label className="absolute right-2 bottom-2 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-border bg-white/95 px-2 py-1 text-[10px] font-semibold text-sky-text shadow-xs transition hover:border-burgundy">
                                <Upload className="h-3 w-3" />
                                {adminUploading ? "Uploading..." : "Upload Photo"}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                      void handleQuickCardPhotoUpload(item.id, item.name, f);
                                    }
                                  }}
                                />
                              </label>
                            )}
                          </div>

                          <div className="space-y-1.5 p-3">
                            {item.brand && (
                              <p className="text-[10px] font-bold uppercase tracking-wider text-sky-text">
                                {item.brand}
                              </p>
                            )}
                            <h4 className="font-serif text-sm font-semibold text-ink">
                              {item.name}
                            </h4>
                            <p className="text-[11px] text-ink-muted">
                              Pack: <strong className="text-ink">{displayPack}</strong>
                              {displayMrp !== undefined ? (
                                <span className="ml-1.5 inline-flex items-center rounded-md bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800">
                                  MRP {formatCurrency(displayMrp, currency)}
                                </span>
                              ) : (
                                " · Owner sets price"
                              )}
                            </p>

                            {item.variants.length > 0 && (
                              <select
                                aria-label={`Select variant for ${item.name}`}
                                value={selectedIdx}
                                onChange={(e) =>
                                  setSelectedVariantByCard((prev) => ({
                                    ...prev,
                                    [item.id]: Number.parseInt(e.target.value, 10) || 0,
                                  }))
                                }
                                className="w-full rounded-lg border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-ink"
                              >
                                {item.variants.map((v, vIdx) => (
                                  <option key={`${v.name}_${vIdx}`} value={vIdx}>
                                    {v.name} {v.packSize ? `(${v.packSize})` : ""}
                                  </option>
                                ))}
                              </select>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-ink-subtle">
                              {displayBarcode && (
                                <span className="font-mono">{displayBarcode}</span>
                              )}
                              {item.imageSource && (
                                <span title={item.imageAttribution || ""}>
                                  {item.imageSource} · {item.imageLicense}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="border-t border-border-subtle p-3">
                          {item.adoptedInShop ? (
                            <Badge variant="success">Active in My Shop</Badge>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startAdopt(item)}
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1D6CE0] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#1558BD]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add to my shop
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination Bar */}
                {totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-ink-muted">
                    <span>
                      Showing page {page} of {totalPages} ({totalItems} products)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 font-semibold text-ink disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 font-semibold text-ink disabled:opacity-40"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
