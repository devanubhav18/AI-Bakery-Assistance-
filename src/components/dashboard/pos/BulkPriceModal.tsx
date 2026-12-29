"use client";

import React, { useMemo, useState } from "react";
import { Save, Search, Tags } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatCurrency } from "@/lib/currency";
import type { Product } from "@/types/database";

interface BulkPriceModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  currency: string;
  onSaved: () => Promise<void>;
}

interface RowDraft {
  price: string;
  mrp: string;
  costPrice: string;
  stockQty: string;
  lowStockThreshold: string;
  isAvailable: boolean;
  variantPrices: Record<string, string>;
  variantStocks: Record<string, string>;
}

export function BulkPriceModal({
  open,
  onClose,
  products,
  currency,
  onSaved,
}: BulkPriceModalProps) {
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const getDraft = (p: Product): RowDraft => {
    if (drafts[p.id]) return drafts[p.id];
    const variantPrices: Record<string, string> = {};
    const variantStocks: Record<string, string> = {};
    for (const v of p.variants ?? []) {
      variantPrices[v.id] = String(v.price);
      variantStocks[v.id] = String(v.stockQty ?? 0);
    }
    return {
      price: String(p.price),
      mrp: p.mrp !== undefined ? String(p.mrp) : "",
      costPrice: p.costPrice !== undefined ? String(p.costPrice) : "",
      stockQty: String(p.stockQty ?? 0),
      lowStockThreshold: String(p.lowStockThreshold ?? 5),
      isAvailable: p.isAvailable,
      variantPrices,
      variantStocks,
    };
  };

  const updateDraft = (p: Product, patch: Partial<RowDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [p.id]: { ...getDraft(p), ...patch },
    }));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.brand?.toLowerCase().includes(q) ?? false) ||
        (p.sku?.toLowerCase().includes(q) ?? false)
    );
  }, [products, search]);

  const modifiedIds = Object.keys(drafts);

  const handleSaveAll = async () => {
    if (modifiedIds.length === 0) {
      setError("Modify at least one product or size SKU price/stock first.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updates = modifiedIds
        .map((productId) => {
          const prod = products.find((x) => x.id === productId);
          const d = drafts[productId];
          if (!prod || !d) return null;
          return {
            productId,
            price: Number.parseFloat(d.price),
            mrp: d.mrp.trim() ? Number.parseFloat(d.mrp) : null,
            costPrice: d.costPrice.trim() ? Number.parseFloat(d.costPrice) : null,
            stockQty: Math.max(0, Number.parseInt(d.stockQty || "0", 10) || 0),
            lowStockThreshold: Math.max(
              0,
              Number.parseInt(d.lowStockThreshold || "5", 10) || 5
            ),
            isAvailable: d.isAvailable,
            variants: (prod.variants ?? []).map((v) => ({
              variantId: v.id,
              price: Number.parseFloat(d.variantPrices[v.id] ?? String(v.price)),
              stockQty: Math.max(
                0,
                Number.parseInt(d.variantStocks[v.id] ?? String(v.stockQty ?? 0), 10) || 0
              ),
            })),
          };
        })
        .filter(Boolean);

      const res = await fetch("/api/products/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = (await res.json()) as { updatedCount?: number; error?: string };
      if (!res.ok) {
        setError(data.error || "Bulk update failed.");
        return;
      }
      setDrafts({});
      await onSaved();
      setNotice(`Saved changes to ${data.updatedCount ?? updates.length} product(s).`);
    } catch {
      setError("Network error while saving bulk updates.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Bulk Price & Stock Editor"
      subtitle="Update selling prices, MRP, owner purchase costs, size SKUs, and stock quantities at once. Never assumes purchase cost."
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4 text-xs">
        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-800">
            {notice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter products by name, brand, or SKU..."
              className="w-full rounded-xl border border-border-subtle bg-canvas py-2 pl-8 pr-3 text-ink"
            />
          </div>
          <button
            type="button"
            disabled={saving || modifiedIds.length === 0}
            onClick={() => void handleSaveAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-burgundy px-4 py-2 font-semibold text-white transition hover:bg-burgundy-hover disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving
              ? "Saving..."
              : `Save Changes (${modifiedIds.length})`}
          </button>
        </div>

        <div className="max-h-[56vh] overflow-auto rounded-xl border border-border-subtle">
          <table className="w-full text-left text-[11px]">
            <thead className="sticky top-0 z-10 bg-canvas text-ink-muted border-b border-border-subtle">
              <tr>
                <th className="p-2.5">Product &amp; Size SKUs</th>
                <th className="p-2.5">Selling ₹</th>
                <th className="p-2.5">MRP ₹</th>
                <th className="p-2.5">Purchase Cost ₹</th>
                <th className="p-2.5">Profit / Unit</th>
                <th className="p-2.5">Stock Qty</th>
                <th className="p-2.5">Active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {filtered.map((p) => {
                const d = getDraft(p);
                const sellNum = Number.parseFloat(d.price);
                const costNum = Number.parseFloat(d.costPrice);
                const hasProfit =
                  d.costPrice.trim() !== "" &&
                  Number.isFinite(costNum) &&
                  Number.isFinite(sellNum);
                const unitProfit = hasProfit ? sellNum - costNum : null;

                return (
                  <tr
                    key={p.id}
                    className={
                      drafts[p.id] ? "bg-sky-soft/25" : "hover:bg-canvas/70"
                    }
                  >
                    <td className="p-2.5 align-top">
                      <p className="font-semibold text-ink">{p.name}</p>
                      <p className="text-[10px] text-ink-muted">
                        {p.brand ? `${p.brand} · ` : ""}
                        {p.packSize || p.unit}
                        {p.sku ? ` · ${p.sku}` : ""}
                      </p>
                      {(p.variants?.length ?? 0) > 0 && (
                        <div className="mt-1.5 space-y-1 border-t border-border-subtle/60 pt-1.5">
                          {p.variants!.map((v) => (
                            <div
                              key={v.id}
                              className="flex flex-wrap items-center gap-1.5 text-[10px]"
                            >
                              <Tags className="h-3 w-3 text-sky-text" />
                              <span className="min-w-[85px] font-medium text-ink">
                                {v.packSize || v.name}
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                aria-label={`Selling price ${v.name}`}
                                value={d.variantPrices[v.id] ?? String(v.price)}
                                onChange={(e) =>
                                  updateDraft(p, {
                                    variantPrices: {
                                      ...d.variantPrices,
                                      [v.id]: e.target.value,
                                    },
                                  })
                                }
                                className="w-16 rounded border border-border-subtle bg-surface px-1.5 py-0.5 text-ink"
                              />
                              <span className="text-ink-muted">Stock:</span>
                              <input
                                type="number"
                                min="0"
                                aria-label={`Stock ${v.name}`}
                                value={
                                  d.variantStocks[v.id] ??
                                  String(v.stockQty ?? 0)
                                }
                                onChange={(e) =>
                                  updateDraft(p, {
                                    variantStocks: {
                                      ...d.variantStocks,
                                      [v.id]: e.target.value,
                                    },
                                  })
                                }
                                className="w-14 rounded border border-border-subtle bg-surface px-1.5 py-0.5 text-ink"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="p-2.5 align-top">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={d.price}
                        onChange={(e) => updateDraft(p, { price: e.target.value })}
                        className="w-20 rounded-lg border border-border-subtle bg-surface px-2 py-1 font-semibold text-ink"
                      />
                    </td>
                    <td className="p-2.5 align-top">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={d.mrp}
                        onChange={(e) => updateDraft(p, { mrp: e.target.value })}
                        placeholder="Optional"
                        className="w-20 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                    </td>
                    <td className="p-2.5 align-top">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={d.costPrice}
                        onChange={(e) =>
                          updateDraft(p, { costPrice: e.target.value })
                        }
                        placeholder="Owner enters"
                        className="w-24 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                    </td>
                    <td className="p-2.5 align-top font-semibold">
                      {unitProfit !== null ? (
                        <span
                          className={
                            unitProfit >= 0 ? "text-emerald-700" : "text-rose-700"
                          }
                        >
                          {formatCurrency(unitProfit, currency)}
                        </span>
                      ) : (
                        <span className="text-ink-muted font-normal">
                          Enter cost
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 align-top">
                      <input
                        type="number"
                        min="0"
                        value={d.stockQty}
                        onChange={(e) =>
                          updateDraft(p, { stockQty: e.target.value })
                        }
                        className="w-16 rounded-lg border border-border-subtle bg-surface px-2 py-1 text-ink"
                      />
                    </td>
                    <td className="p-2.5 align-top">
                      <input
                        type="checkbox"
                        checked={d.isAvailable}
                        onChange={(e) =>
                          updateDraft(p, { isAvailable: e.target.checked })
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
