/**
 * Sanitizes product image URLs so unsafe schemes (javascript:, data:text/html, etc.) are never persisted.
 */
export function sanitizeProductImageUrl(raw?: string | null): string | null {
  const val = (raw ?? "").trim();
  if (!val) return null;
  if (val.startsWith("/images/") || val.startsWith("/uploads/")) {
    return val;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export type ImportFieldKey =
  | "name"
  | "brand"
  | "categoryName"
  | "barcode"
  | "sku"
  | "packSize"
  | "unit"
  | "mrp"
  | "sellingPrice"
  | "stockQty"
  | "lowStockThreshold"
  | "aliases"
  | "description"
  | "imageUrl";

export type ImportColumnMapping = Partial<Record<ImportFieldKey, string>>;

export const IMPORT_TEMPLATE_HEADERS = [
  "Product Name",
  "Brand",
  "Category",
  "Barcode",
  "SKU",
  "Pack Size",
  "Unit",
  "MRP",
  "Selling Price",
  "Stock",
  "Aliases",
  "Description",
  "Image URL",
] as const;

export const IMPORT_TEMPLATE_SAMPLE_ROWS: (string | number)[][] = [
  [
    "Dairy Milk",
    "Cadbury",
    "Chocolates",
    "123456789",
    "CHOC-DM-20",
    "24g",
    "bar",
    20,
    20,
    50,
    "dairy,dm,cadbury",
    "Sample record only — verify barcode & price for your shop",
    "",
  ],
  [
    "Oreo",
    "Oreo",
    "Biscuits",
    "987654321",
    "BISC-OREO-30",
    "120g",
    "pack",
    30,
    30,
    25,
    "oreo,biscuit",
    "Sample record only — verify barcode & price for your shop",
    "",
  ],
];

const HEADER_SYNONYMS: Record<ImportFieldKey, string[]> = {
  name: ["product name", "name", "item name", "title", "product"],
  brand: ["brand", "manufacturer", "company"],
  categoryName: ["category", "category name", "department", "group"],
  barcode: ["barcode", "gtin", "ean", "upc", "ean13"],
  sku: ["sku", "item code", "product code", "code"],
  packSize: ["pack size", "pack", "weight", "size", "net weight", "volume"],
  unit: ["unit", "uom", "sell unit"],
  mrp: ["mrp", "max retail price", "list price"],
  sellingPrice: ["selling price", "sale price", "price", "rate", "sp", "retail price"],
  stockQty: ["stock", "stock qty", "qty", "quantity", "opening stock", "inventory"],
  lowStockThreshold: ["low stock", "reorder level", "min stock", "low stock threshold"],
  aliases: ["aliases", "alias", "keywords", "tags", "search terms"],
  description: ["description", "desc", "details", "notes"],
  imageUrl: ["image url", "image", "photo", "photo url", "img"],
};

export function parseCsvText(text: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const cleaned = text.replace(/^\uFEFF/, "");
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell.trim());
      if (row.some((v) => v !== "")) matrix.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      if (row.some((v) => v !== "")) matrix.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v !== "")) matrix.push(row);

  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = matrix[0].map((h, idx) => h || `Column ${idx + 1}`);
  const rows = matrix.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? "";
    });
    return obj;
  });

  return { headers, rows };
}

export function matrixToParsedRecords(matrix: unknown[][]): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const nonEmpty = matrix.filter(
    (r) =>
      Array.isArray(r) &&
      r.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== "")
  );
  if (nonEmpty.length === 0) return { headers: [], rows: [] };

  const headers = nonEmpty[0].map((h, idx) => {
    const s = h === null || h === undefined ? "" : String(h).trim();
    return s || `Column ${idx + 1}`;
  });

  const rows = nonEmpty.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      const val = cols[idx];
      obj[h] = val === null || val === undefined ? "" : String(val).trim();
    });
    return obj;
  });

  return { headers, rows };
}

export function suggestColumnMapping(headers: string[]): ImportColumnMapping {
  const mapping: ImportColumnMapping = {};
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: h.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim(),
  }));

  (Object.keys(HEADER_SYNONYMS) as ImportFieldKey[]).forEach((field) => {
    const synonyms = HEADER_SYNONYMS[field];
    const exact = normalizedHeaders.find((h) => synonyms.includes(h.norm));
    if (exact) {
      mapping[field] = exact.raw;
      return;
    }
    const partial = normalizedHeaders.find((h) =>
      synonyms.some((s) => h.norm.includes(s))
    );
    if (partial) {
      mapping[field] = partial.raw;
    }
  });

  return mapping;
}

export interface ExistingShopProductIndex {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price: number;
}

export interface NormalizedImportRow {
  rowNumber: number;
  name: string;
  brand?: string;
  categoryName: string;
  barcode?: string;
  sku?: string;
  packSize?: string;
  unit: string;
  mrp?: number;
  sellingPrice: number;
  stockQty: number;
  trackStock: boolean;
  lowStockThreshold: number;
  aliases?: string;
  description?: string;
  imageUrl?: string;
  action: "CREATE" | "UPDATE" | "INVALID";
  matchedProductId?: string;
  existingPrice?: number;
  priceChanged?: boolean;
  errors: string[];
  warnings: string[];
}

export interface BulkImportValidationSummary {
  totalRows: number;
  validCount: number;
  createCount: number;
  updateCount: number;
  invalidCount: number;
  priceOverwriteCount: number;
}

function parseOptionalNumber(raw: string): {
  present: boolean;
  valid: boolean;
  value?: number;
} {
  const trimmed = raw.replace(/[₹,\s]/g, "").trim();
  if (!trimmed) return { present: false, valid: true };
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return { present: true, valid: false };
  return { present: true, valid: true, value: n };
}

export function validateBulkImportRows(params: {
  rawRows: Record<string, string>[];
  mapping: ImportColumnMapping;
  existingProducts: ExistingShopProductIndex[];
  updateExisting: boolean;
  confirmPriceOverwrite: boolean;
}): {
  summary: BulkImportValidationSummary;
  rows: NormalizedImportRow[];
  errorReportCsv: string;
} {
  const { rawRows, mapping, existingProducts, updateExisting, confirmPriceOverwrite } =
    params;

  const byBarcode = new Map<string, ExistingShopProductIndex>();
  const bySku = new Map<string, ExistingShopProductIndex>();
  for (const p of existingProducts) {
    if (p.barcode) byBarcode.set(p.barcode.trim().toLowerCase(), p);
    if (p.sku) bySku.set(p.sku.trim().toLowerCase(), p);
  }

  const seenBarcodesInFile = new Map<string, number>();
  const seenSkusInFile = new Map<string, number>();

  const getVal = (row: Record<string, string>, key: ImportFieldKey): string => {
    const col = mapping[key];
    if (!col) return "";
    return (row[col] ?? "").trim();
  };

  const validated: NormalizedImportRow[] = rawRows.map((raw, idx) => {
    const rowNumber = idx + 2; // +1 for 1-based, +1 for header row
    const errors: string[] = [];
    const warnings: string[] = [];

    const name = getVal(raw, "name");
    const brand = getVal(raw, "brand") || undefined;
    const categoryName = getVal(raw, "categoryName") || "Other Products";
    const barcode = getVal(raw, "barcode") || undefined;
    const sku = getVal(raw, "sku") || undefined;
    const packSize = getVal(raw, "packSize") || undefined;
    const unit = getVal(raw, "unit") || "item";
    const aliases = getVal(raw, "aliases") || undefined;
    const description = getVal(raw, "description") || undefined;
    const rawImage = getVal(raw, "imageUrl");

    if (!name) {
      errors.push("Missing Product Name.");
    }

    const spParsed = parseOptionalNumber(getVal(raw, "sellingPrice"));
    if (!spParsed.present) {
      errors.push("Missing Selling Price (MRP is never copied automatically).");
    } else if (!spParsed.valid || (spParsed.value ?? 0) <= 0) {
      errors.push("Invalid Selling Price (must be > 0).");
    }

    const mrpParsed = parseOptionalNumber(getVal(raw, "mrp"));
    if (mrpParsed.present && (!mrpParsed.valid || (mrpParsed.value ?? 0) < 0)) {
      errors.push("Invalid MRP (must be >= 0).");
    }

    const stockParsed = parseOptionalNumber(getVal(raw, "stockQty"));
    if (stockParsed.present && (!stockParsed.valid || (stockParsed.value ?? 0) < 0)) {
      errors.push("Invalid Stock quantity (must be >= 0).");
    }

    const lowParsed = parseOptionalNumber(getVal(raw, "lowStockThreshold"));
    if (lowParsed.present && (!lowParsed.valid || (lowParsed.value ?? 0) < 0)) {
      errors.push("Invalid Low Stock Threshold.");
    }

    let safeImageUrl: string | undefined;
    if (rawImage) {
      const sanitized = sanitizeProductImageUrl(rawImage);
      if (!sanitized) {
        warnings.push("Ignored unsafe or invalid image URL.");
      } else {
        safeImageUrl = sanitized;
      }
    }

    // Duplicate detection within uploaded file
    const bcKey = barcode?.toLowerCase();
    const skuKey = sku?.toLowerCase();

    if (bcKey) {
      const prevRow = seenBarcodesInFile.get(bcKey);
      if (prevRow !== undefined) {
        errors.push(`Duplicate Barcode "${barcode}" in file (first seen at row ${prevRow}).`);
      } else {
        seenBarcodesInFile.set(bcKey, rowNumber);
      }
    }

    if (skuKey) {
      const prevRow = seenSkusInFile.get(skuKey);
      if (prevRow !== undefined) {
        errors.push(`Duplicate SKU "${sku}" in file (first seen at row ${prevRow}).`);
      } else {
        seenSkusInFile.set(skuKey, rowNumber);
      }
    }

    // Match against existing shop catalog (strictly scoped to shopId)
    const matchedByBc = bcKey ? byBarcode.get(bcKey) : undefined;
    const matchedBySku = skuKey ? bySku.get(skuKey) : undefined;

    if (
      matchedByBc &&
      matchedBySku &&
      matchedByBc.id !== matchedBySku.id
    ) {
      errors.push(
        `Barcode "${barcode}" matches "${matchedByBc.name}" while SKU "${sku}" matches "${matchedBySku.name}".`
      );
    }

    const existingMatch = matchedByBc || matchedBySku;
    let action: "CREATE" | "UPDATE" | "INVALID" = "CREATE";
    let priceChanged = false;

    if (existingMatch) {
      if (!updateExisting) {
        if (matchedByBc) {
          errors.push(
            `Duplicate Barcode "${barcode}" already exists on "${existingMatch.name}". Enable "Update existing products" to update.`
          );
        } else {
          errors.push(
            `Duplicate SKU "${sku}" already exists on "${existingMatch.name}". Enable "Update existing products" to update.`
          );
        }
      } else {
        action = "UPDATE";
        if (
          spParsed.valid &&
          spParsed.value !== undefined &&
          Math.abs(existingMatch.price - spParsed.value) > 0.01
        ) {
          priceChanged = true;
          if (!confirmPriceOverwrite) {
            errors.push(
              `Selling price change (${existingMatch.price} -> ${spParsed.value}) requires explicit price-overwrite confirmation.`
            );
          } else {
            warnings.push(
              `Confirmed price overwrite: ${existingMatch.price} -> ${spParsed.value}.`
            );
          }
        }
      }
    }

    if (errors.length > 0) {
      action = "INVALID";
    }

    return {
      rowNumber,
      name,
      brand,
      categoryName,
      barcode,
      sku,
      packSize,
      unit,
      mrp: mrpParsed.valid ? mrpParsed.value : undefined,
      sellingPrice: spParsed.valid && spParsed.value ? spParsed.value : 0,
      stockQty:
        stockParsed.present && stockParsed.valid && stockParsed.value !== undefined
          ? Math.round(stockParsed.value)
          : 0,
      trackStock: stockParsed.present,
      lowStockThreshold:
        lowParsed.present && lowParsed.valid && lowParsed.value !== undefined
          ? Math.round(lowParsed.value)
          : 5,
      aliases,
      description,
      imageUrl: safeImageUrl,
      action,
      matchedProductId: existingMatch?.id,
      existingPrice: existingMatch?.price,
      priceChanged,
      errors,
      warnings,
    };
  });

  const createCount = validated.filter((r) => r.action === "CREATE").length;
  const updateCount = validated.filter((r) => r.action === "UPDATE").length;
  const invalidCount = validated.filter((r) => r.action === "INVALID").length;
  const priceOverwriteCount = validated.filter((r) => r.priceChanged).length;

  return {
    summary: {
      totalRows: validated.length,
      validCount: createCount + updateCount,
      createCount,
      updateCount,
      invalidCount,
      priceOverwriteCount,
    },
    rows: validated,
    errorReportCsv: buildImportErrorCsv(validated),
  };
}

export function buildImportErrorCsv(rows: NormalizedImportRow[]): string {
  const esc = (v: string | number | undefined) => {
    const s = v === undefined ? "" : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = [
    "Row",
    "Status",
    "Product Name",
    "Brand",
    "Barcode",
    "SKU",
    "Selling Price",
    "Errors",
    "Warnings",
  ].join(",");

  const body = rows
    .filter((r) => r.errors.length > 0 || r.warnings.length > 0)
    .map((r) =>
      [
        r.rowNumber,
        esc(r.action),
        esc(r.name),
        esc(r.brand),
        esc(r.barcode),
        esc(r.sku),
        r.sellingPrice,
        esc(r.errors.join("; ")),
        esc(r.warnings.join("; ")),
      ].join(",")
    );

  return [header, ...body].join("\n");
}

export function buildImportTemplateCsv(): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return [
    IMPORT_TEMPLATE_HEADERS.map(esc).join(","),
    ...IMPORT_TEMPLATE_SAMPLE_ROWS.map((r) => r.map(esc).join(",")),
  ].join("\n");
}
