"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import type {
  BulkImportValidationSummary,
  ImportColumnMapping,
  ImportFieldKey,
  NormalizedImportRow,
} from "@/lib/catalog/bulkImport";

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

const MAPPABLE_FIELDS: { key: ImportFieldKey; label: string; required?: boolean }[] = [
  { key: "name", label: "Product Name *", required: true },
  { key: "sellingPrice", label: "Selling Price *", required: true },
  { key: "brand", label: "Brand" },
  { key: "categoryName", label: "Category" },
  { key: "barcode", label: "Barcode / GTIN" },
  { key: "sku", label: "SKU" },
  { key: "packSize", label: "Pack Size" },
  { key: "unit", label: "Unit" },
  { key: "mrp", label: "MRP (Reference Only)" },
  { key: "stockQty", label: "Stock Qty" },
  { key: "lowStockThreshold", label: "Low Stock Alert" },
  { key: "aliases", label: "Search Aliases" },
  { key: "description", label: "Description" },
  { key: "imageUrl", label: "Image URL" },
];

export function BulkImportModal({
  open,
  onClose,
  onImported,
}: BulkImportModalProps) {
  const [step, setStep] = useState<"upload" | "map" | "preview" | "done">("upload");
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<ImportColumnMapping>({});
  const [updateExisting, setUpdateExisting] = useState(false);
  const [confirmPriceOverwrite, setConfirmPriceOverwrite] = useState(false);

  const [summary, setSummary] = useState<BulkImportValidationSummary | null>(null);
  const [validatedRows, setValidatedRows] = useState<NormalizedImportRow[]>([]);
  const [errorCsv, setErrorCsv] = useState("");
  const [quotaInfo, setQuotaInfo] = useState<{
    exceedsQuota?: boolean;
    remainingSlots?: number | null;
    maxProducts?: number;
  } | null>(null);

  const [commitResult, setCommitResult] = useState<{
    createdCount: number;
    updatedCount: number;
    skippedInvalidCount: number;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAll = () => {
    setStep("upload");
    setFileName("");
    setHeaders([]);
    setRawRows([]);
    setMapping({});
    setUpdateExisting(false);
    setConfirmPriceOverwrite(false);
    setSummary(null);
    setValidatedRows([]);
    setErrorCsv("");
    setQuotaInfo(null);
    setCommitResult(null);
    setError(null);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/products/import/parse", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as {
        fileName?: string;
        headers?: string[];
        suggestedMapping?: ImportColumnMapping;
        rows?: Record<string, string>[];
        error?: string;
      };
      if (!res.ok || !data.headers || !data.rows) {
        setError(data.error || "Failed to parse spreadsheet.");
        return;
      }
      setFileName(data.fileName || file.name);
      setHeaders(data.headers);
      setRawRows(data.rows);
      setMapping(data.suggestedMapping || {});
      setStep("map");
    } catch {
      setError("Network error uploading spreadsheet.");
    } finally {
      setBusy(false);
    }
  };

  const runValidation = async (
    nextUpdateExisting = updateExisting,
    nextConfirmPriceOverwrite = confirmPriceOverwrite
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/products/import/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: rawRows,
          mapping,
          updateExisting: nextUpdateExisting,
          confirmPriceOverwrite: nextConfirmPriceOverwrite,
        }),
      });
      const data = (await res.json()) as {
        summary?: BulkImportValidationSummary;
        rows?: NormalizedImportRow[];
        errorReportCsv?: string;
        quota?: {
          exceedsQuota?: boolean;
          remainingSlots?: number | null;
          maxProducts?: number;
        };
        error?: string;
      };
      if (!res.ok || !data.summary || !data.rows) {
        setError(data.error || "Validation failed.");
        return;
      }
      setSummary(data.summary);
      setValidatedRows(data.rows);
      setErrorCsv(data.errorReportCsv || "");
      setQuotaInfo(data.quota || null);
      setStep("preview");
    } catch {
      setError("Network error validating import rows.");
    } finally {
      setBusy(false);
    }
  };

  const handleCommitImport = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/products/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: rawRows,
          mapping,
          updateExisting,
          confirmPriceOverwrite,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        createdCount?: number;
        updatedCount?: number;
        skippedInvalidCount?: number;
        errorReportCsv?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Failed to commit bulk import.");
        return;
      }
      setCommitResult({
        createdCount: data.createdCount ?? 0,
        updatedCount: data.updatedCount ?? 0,
        skippedInvalidCount: data.skippedInvalidCount ?? 0,
      });
      if (data.errorReportCsv) setErrorCsv(data.errorReportCsv);
      setStep("done");
      await onImported();
    } catch {
      setError("Network error committing import.");
    } finally {
      setBusy(false);
    }
  };

  const downloadErrorCsv = () => {
    if (!errorCsv) return;
    const blob = new Blob([errorCsv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `import-errors-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Bulk Excel / CSV Product Import"
      subtitle="Upload .xlsx or .csv, map columns, validate duplicates & prices, and import safely into your shop."
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4 text-xs">
        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 font-medium text-rose-900">
            {error}
          </div>
        )}

        {step === "upload" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-border bg-sky-soft p-3.5 text-sky-text">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span>
                  Download our formatted sample template before uploading (prices &amp; barcodes in template are samples only).
                </span>
              </div>
              <div className="flex gap-2">
                <a
                  href="/api/products/import/template?format=xlsx"
                  download="bakery-pos-import-template.xlsx"
                  className="inline-flex items-center gap-1 rounded-lg bg-burgundy px-3 py-1.5 font-semibold text-white hover:bg-burgundy-hover"
                >
                  <Download className="h-3.5 w-3.5" />
                  XLSX Template
                </a>
                <a
                  href="/api/products/import/template?format=csv"
                  download="bakery-pos-import-template.csv"
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-border bg-surface px-3 py-1.5 font-semibold text-ink"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Template
                </a>
              </div>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sky-border bg-canvas px-6 py-10 text-center transition hover:border-burgundy">
              <Upload className="mb-2 h-7 w-7 text-sky-text" />
              <p className="font-serif text-base font-semibold text-ink">
                {busy ? "Parsing spreadsheet..." : "Select .xlsx or .csv file to upload"}
              </p>
              <p className="mt-1 text-ink-muted">
                Max 5 MB · Up to 5,000 rows · Validated before saving
              </p>
              <input
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={busy}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        )}

        {step === "map" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3">
              <span>
                Loaded <strong>{fileName}</strong> ({rawRows.length} rows,{" "}
                {headers.length} columns)
              </span>
              <button
                type="button"
                onClick={resetAll}
                className="font-semibold text-burgundy hover:underline"
              >
                Choose another file
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {MAPPABLE_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="block font-semibold text-ink">
                    {field.label}
                  </label>
                  <select
                    value={mapping[field.key] || ""}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [field.key]: e.target.value || undefined,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-ink"
                  >
                    <option value="">-- Not Mapped --</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas p-3">
              <label className="inline-flex items-center gap-2 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                />
                Update existing products when Barcode or SKU matches in this shop
              </label>
              {updateExisting && (
                <label className="inline-flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={confirmPriceOverwrite}
                    onChange={(e) => setConfirmPriceOverwrite(e.target.checked)}
                  />
                  Confirm overwriting existing selling prices
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetAll}
                className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 font-medium text-ink"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runValidation()}
                className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-60"
              >
                {busy ? "Validating..." : "Validate & Preview"}
              </button>
            </div>
          </div>
        )}

        {step === "preview" && summary && (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-border-subtle bg-canvas p-3">
                <p className="text-ink-muted">Total Rows</p>
                <p className="font-serif text-lg font-bold text-ink">
                  {summary.totalRows}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
                <p>Ready to Create</p>
                <p className="font-serif text-lg font-bold">{summary.createCount}</p>
              </div>
              <div className="rounded-xl border border-sky-border bg-sky-soft p-3 text-sky-text">
                <p>Ready to Update</p>
                <p className="font-serif text-lg font-bold">{summary.updateCount}</p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900">
                <p>Invalid / Blocked</p>
                <p className="font-serif text-lg font-bold">{summary.invalidCount}</p>
              </div>
            </div>

            {quotaInfo?.exceedsQuota && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-900">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Your current plan allows {quotaInfo.maxProducts} products ({quotaInfo.remainingSlots} slots left). Reduce rows or upgrade plan.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas p-3">
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setUpdateExisting(next);
                      void runValidation(next, confirmPriceOverwrite);
                    }}
                  />
                  Update existing by Barcode/SKU
                </label>
                {updateExisting && (
                  <label className="inline-flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
                    <input
                      type="checkbox"
                      checked={confirmPriceOverwrite}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setConfirmPriceOverwrite(next);
                        void runValidation(updateExisting, next);
                      }}
                    />
                    Confirm price overwrites
                  </label>
                )}
              </div>
              {summary.invalidCount > 0 && errorCsv && (
                <button
                  type="button"
                  onClick={downloadErrorCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1 font-semibold text-rose-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Error Report CSV
                </button>
              )}
            </div>

            <div className="max-h-72 overflow-auto rounded-xl border border-border-subtle">
              <table className="w-full text-left">
                <thead className="bg-surface-muted text-[11px] font-semibold text-ink">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Barcode / SKU</th>
                    <th className="px-3 py-2">Sell Price</th>
                    <th className="px-3 py-2">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle bg-surface">
                  {validatedRows.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="px-3 py-2">{r.rowNumber}</td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            r.action === "CREATE"
                              ? "success"
                              : r.action === "UPDATE"
                                ? "gold"
                                : "danger"
                          }
                        >
                          {r.action}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">
                        {r.name || "—"}
                        {r.brand ? (
                          <span className="block text-[10px] text-ink-muted">
                            {r.brand} · {r.categoryName}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-ink-muted">
                        {r.barcode || "—"}
                        {r.sku ? ` / ${r.sku}` : ""}
                      </td>
                      <td className="px-3 py-2 font-semibold text-ink">
                        {r.sellingPrice > 0 ? r.sellingPrice : "—"}
                      </td>
                      <td className="px-3 py-2">
                        {r.errors.length > 0 ? (
                          <span className="text-rose-700">{r.errors.join(" ")}</span>
                        ) : r.warnings.length > 0 ? (
                          <span className="text-amber-700">{r.warnings.join(" ")}</span>
                        ) : (
                          <span className="text-emerald-700">Valid</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep("map")}
                className="rounded-xl border border-border-subtle bg-canvas px-4 py-2 font-medium text-ink"
              >
                Back to Mapping
              </button>
              <button
                type="button"
                disabled={busy || summary.validCount === 0 || Boolean(quotaInfo?.exceedsQuota)}
                onClick={() => void handleCommitImport()}
                className="rounded-xl bg-burgundy px-4 py-2 font-semibold text-white hover:bg-burgundy-hover disabled:opacity-50"
              >
                {busy
                  ? "Importing..."
                  : `Import ${summary.validCount} Valid Product(s)`}
              </button>
            </div>
          </div>
        )}

        {step === "done" && commitResult && (
          <div className="space-y-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-950">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-700" />
              <h3 className="font-serif text-lg font-semibold">
                Bulk Import Completed
              </h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-white/80 p-3">
                <p className="text-emerald-800">Created</p>
                <p className="font-serif text-xl font-bold">
                  {commitResult.createdCount}
                </p>
              </div>
              <div className="rounded-xl bg-white/80 p-3">
                <p className="text-emerald-800">Updated</p>
                <p className="font-serif text-xl font-bold">
                  {commitResult.updatedCount}
                </p>
              </div>
              <div className="rounded-xl bg-white/80 p-3">
                <p className="text-emerald-800">Skipped Invalid</p>
                <p className="font-serif text-xl font-bold">
                  {commitResult.skippedInvalidCount}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {commitResult.skippedInvalidCount > 0 && errorCsv && (
                <button
                  type="button"
                  onClick={downloadErrorCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 font-semibold text-rose-800"
                >
                  <Download className="h-4 w-4" />
                  Download Error Report CSV
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl bg-burgundy px-5 py-2 font-semibold text-white"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
