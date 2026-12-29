import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readSheet } from "read-excel-file/node";
import writeXlsxFile from "write-excel-file/node";
import { BarcodeScanBuffer } from "../src/lib/barcodeScanner.ts";
import {
  IMPORT_TEMPLATE_HEADERS,
  IMPORT_TEMPLATE_SAMPLE_ROWS,
  buildImportErrorCsv,
  matrixToParsedRecords,
  parseCsvText,
  sanitizeProductImageUrl,
  suggestColumnMapping,
  validateBulkImportRows,
} from "../src/lib/catalog/bulkImport.ts";
import { Gs1DataKartAdapter } from "../src/lib/catalog/providerAdapter.ts";
import { calculatePosTotals } from "../src/lib/posCalculations.ts";
import { smartSearchProducts } from "../src/lib/posSearch.ts";

const SAMPLE_CATEGORIES = [
  {
    id: "cat_choc",
    shopId: "shop_a",
    name: "Chocolates",
    slug: "chocolates",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "cat_bisc",
    shopId: "shop_a",
    name: "Biscuits",
    slug: "biscuits",
    sortOrder: 2,
    isActive: true,
  },
  {
    id: "cat_cakes",
    shopId: "shop_a",
    name: "Cakes",
    slug: "cakes",
    sortOrder: 3,
    isActive: true,
  },
];

const SAMPLE_PRODUCTS = [
  {
    id: "p_dm",
    shopId: "shop_a",
    categoryId: "cat_choc",
    name: "Dairy Milk Chocolate",
    slug: "dairy-milk",
    brand: "Cadbury",
    sku: "DM-50",
    barcode: "890123400001",
    packSize: "50g",
    mrp: 45,
    aliases: "dm,cadbury dairy,milk choc",
    price: 40,
    unit: "bar",
    isAvailable: true,
    isCustomOnly: false,
    leadTimeHours: 0,
    variants: [
      {
        id: "v_dm_24",
        shopId: "shop_a",
        productId: "p_dm",
        name: "Mini 24g",
        packSize: "24g",
        sku: "DM-24",
        barcode: "890123400002",
        mrp: 20,
        price: 20,
        trackStock: true,
        stockQty: 15,
        lowStockThreshold: 5,
        isDefault: false,
        isAvailable: true,
        sortOrder: 1,
      },
    ],
  },
  {
    id: "p_silk",
    shopId: "shop_a",
    categoryId: "cat_choc",
    name: "Dairy Milk Silk",
    slug: "dairy-milk-silk",
    brand: "Cadbury",
    sku: "SILK-60",
    barcode: "890123400003",
    packSize: "60g",
    mrp: 85,
    aliases: "silk,cadbury silk",
    price: 80,
    unit: "bar",
    isAvailable: true,
    isCustomOnly: false,
    leadTimeHours: 0,
  },
  {
    id: "p_5star",
    shopId: "shop_a",
    categoryId: "cat_choc",
    name: "5 Star Chocolate",
    slug: "5-star",
    brand: "Cadbury",
    sku: "5STAR-40",
    barcode: "890123400004",
    packSize: "40g",
    mrp: 20,
    aliases: "5star,five star,5 star",
    price: 20,
    unit: "bar",
    isAvailable: true,
    isCustomOnly: false,
    leadTimeHours: 0,
  },
  {
    id: "p_oreo",
    shopId: "shop_a",
    categoryId: "cat_bisc",
    name: "Oreo Vanilla Creme",
    slug: "oreo-vanilla",
    brand: "Oreo",
    sku: "OREO-120",
    barcode: "890123400005",
    packSize: "120g",
    mrp: 35,
    aliases: "oreo,cookie",
    price: 30,
    unit: "pack",
    isAvailable: true,
    isCustomOnly: false,
    leadTimeHours: 0,
  },
];

describe("Phase 13 Smart Search Engine & Quantity Parsing", () => {
  it("matches brand, product name, variants, aliases, and price queries accurately", () => {
    const dairy = smartSearchProducts("dairy", SAMPLE_PRODUCTS, SAMPLE_CATEGORIES);
    assert.ok(dairy.results.length >= 2);
    assert.ok(dairy.results.some((r) => r.product.id === "p_dm"));
    assert.ok(dairy.results.some((r) => r.product.id === "p_silk"));

    const silk = smartSearchProducts("silk", SAMPLE_PRODUCTS, SAMPLE_CATEGORIES);
    assert.equal(silk.results[0]?.product.id, "p_silk");

    const oreo = smartSearchProducts("oreo", SAMPLE_PRODUCTS, SAMPLE_CATEGORIES);
    assert.equal(oreo.results[0]?.product.id, "p_oreo");

    const price20 = smartSearchProducts("20", SAMPLE_PRODUCTS, SAMPLE_CATEGORIES);
    assert.equal(price20.isPriceQuery, true);
    assert.ok(price20.results.some((r) => r.product.id === "p_5star"));
    assert.ok(
      price20.results.some(
        (r) => r.product.id === "p_dm" && r.matchedVariant?.id === "v_dm_24"
      )
    );
  });

  it("distinguishes '5 star' product name from '5 Dairy Milk' quantity prefix", () => {
    const fiveStar = smartSearchProducts("5 star", SAMPLE_PRODUCTS, SAMPLE_CATEGORIES);
    assert.equal(fiveStar.suggestedQuantity, 1);
    assert.equal(fiveStar.results[0]?.product.id, "p_5star");

    const fiveDairyMilk = smartSearchProducts(
      "5 Dairy Milk",
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES
    );
    assert.equal(fiveDairyMilk.suggestedQuantity, 5);
    assert.equal(fiveDairyMilk.effectiveQuery, "dairy milk");
    assert.equal(fiveDairyMilk.results[0]?.product.id, "p_dm");
  });

  it("supports typo-tolerant partial spelling, barcode search, and ambiguity detection", () => {
    const fuzzy = smartSearchProducts("chcolate", SAMPLE_PRODUCTS, SAMPLE_CATEGORIES);
    assert.ok(fuzzy.results.length >= 1);

    const byBarcode = smartSearchProducts(
      "890123400002",
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES
    );
    assert.equal(byBarcode.results[0]?.product.id, "p_dm");
    assert.equal(byBarcode.results[0]?.matchedVariant?.id, "v_dm_24");

    const ambiguous = smartSearchProducts("cadbury", SAMPLE_PRODUCTS, SAMPLE_CATEGORIES);
    assert.equal(ambiguous.isAmbiguous, true);
    assert.ok(ambiguous.results.length >= 3);
  });
});

describe("Phase 13 USB Barcode Scanner Buffer & Focus Safety", () => {
  it("captures rapid USB keyboard-wedge scans terminated by Enter", () => {
    const buf = new BarcodeScanBuffer({ maxInterKeyMs: 80, minLength: 4 });
    const chars = "890123400001";
    let t = 1000;
    for (const ch of chars) {
      const res = buf.handleKey({
        key: ch,
        timeStamp: t,
        targetTagName: "BODY",
      });
      assert.equal(res, null);
      t += 15;
    }
    const scanned = buf.handleKey({
      key: "Enter",
      timeStamp: t + 10,
      targetTagName: "BODY",
    });
    assert.equal(scanned, "890123400001");
  });

  it("ignores slow human typing and never interferes with normal search/form inputs", () => {
    const buf = new BarcodeScanBuffer({ maxInterKeyMs: 80, minLength: 4 });
    let t = 1000;
    for (const ch of "123456") {
      buf.handleKey({ key: ch, timeStamp: t, targetTagName: "BODY" });
      t += 200; // too slow for hardware scanner
    }
    assert.equal(
      buf.handleKey({ key: "Enter", timeStamp: t + 10, targetTagName: "BODY" }),
      null
    );

    // Focus inside normal search input must reset and never capture
    t = 5000;
    for (const ch of "890123") {
      assert.equal(
        buf.handleKey({ key: ch, timeStamp: t, targetTagName: "INPUT" }),
        null
      );
      t += 10;
    }
    assert.equal(
      buf.handleKey({ key: "Enter", timeStamp: t + 10, targetTagName: "INPUT" }),
      null
    );
  });
});

describe("Phase 13 Bulk CSV & XLSX Import Validation", () => {
  it("parses CSV, maps columns, detects duplicates/invalid prices, and protects existing selling prices", () => {
    const csv = [
      "Product Name,Brand,Category,Barcode,SKU,MRP,Selling Price,Stock,Image URL",
      "Dairy Milk,Cadbury,Chocolates,890123400001,DM-50,45,42,30,/images/products/dark-chocolate-slice.svg",
      "New Biscuit,BrandX,Biscuits,999000111,NEW-1,30,28,15,javascript:alert(1)",
      ",NoName,Snacks,999000222,NO-NAME,20,20,5,",
      "Missing Price,BrandY,Snacks,999000333,NO-PRICE,25,,10,",
      "Dup Barcode,BrandZ,Snacks,999000111,DUP-BC,20,18,5,",
    ].join("\n");

    const parsed = parseCsvText(csv);
    const mapping = suggestColumnMapping(parsed.headers);
    assert.equal(mapping.name, "Product Name");
    assert.equal(mapping.sellingPrice, "Selling Price");
    assert.equal(mapping.barcode, "Barcode");

    // Without confirmPriceOverwrite -> existing product price change is blocked
    const v1 = validateBulkImportRows({
      rawRows: parsed.rows,
      mapping,
      existingProducts: [
        {
          id: "p_dm",
          name: "Dairy Milk Chocolate",
          sku: "DM-50",
          barcode: "890123400001",
          price: 40,
        },
      ],
      updateExisting: true,
      confirmPriceOverwrite: false,
    });

    assert.equal(v1.summary.totalRows, 5);
    assert.equal(v1.summary.createCount, 1); // New Biscuit
    assert.equal(v1.summary.invalidCount, 4); // Price overwrite unconfirmed + missing name + missing price + dup barcode
    assert.ok(v1.rows[1].warnings.some((w) => w.includes("unsafe")));
    assert.equal(v1.rows[1].imageUrl, undefined);

    const errCsv = buildImportErrorCsv(v1.rows);
    assert.ok(errCsv.includes("Missing Product Name"));
    assert.ok(errCsv.includes("Duplicate Barcode"));

    // With confirmPriceOverwrite: true -> Dairy Milk updates cleanly
    const v2 = validateBulkImportRows({
      rawRows: parsed.rows,
      mapping,
      existingProducts: [
        {
          id: "p_dm",
          name: "Dairy Milk Chocolate",
          sku: "DM-50",
          barcode: "890123400001",
          price: 40,
        },
      ],
      updateExisting: true,
      confirmPriceOverwrite: true,
    });
    assert.equal(v2.summary.updateCount, 1);
    assert.equal(v2.summary.createCount, 1);
  });

  it("round-trips XLSX template generation and parsing cleanly", async () => {
    const headerRow = IMPORT_TEMPLATE_HEADERS.map((h) => ({
      value: h,
      fontWeight: "bold",
    }));
    const dataRows = IMPORT_TEMPLATE_SAMPLE_ROWS.map((row) =>
      row.map((cell) =>
        typeof cell === "number"
          ? { value: cell, type: Number }
          : { value: cell, type: String }
      )
    );

    const buffer = await writeXlsxFile([headerRow, ...dataRows], {
      sheet: "Products",
    }).toBuffer();
    const matrix = await readSheet(buffer);
    const parsed = matrixToParsedRecords(matrix);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0]["Product Name"], "Dairy Milk");

    const mapping = suggestColumnMapping(parsed.headers);
    const validated = validateBulkImportRows({
      rawRows: parsed.rows,
      mapping,
      existingProducts: [],
      updateExisting: false,
      confirmPriceOverwrite: false,
    });
    assert.equal(validated.summary.createCount, 2);
    assert.equal(validated.summary.invalidCount, 0);
  });
});

describe("Phase 13 Universal Catalogue, Security & Billing Regression", () => {
  it("reports GS1 DataKart adapter as unconfigured honestly without external keys", async () => {
    const adapter = new Gs1DataKartAdapter();
    const prevKey = process.env.GS1_DATAKART_API_KEY;
    const prevUrl = process.env.GS1_DATAKART_BASE_URL;
    delete process.env.GS1_DATAKART_API_KEY;
    delete process.env.GS1_DATAKART_BASE_URL;

    try {
      assert.equal(adapter.isConfigured(), false);
      const res = await adapter.lookupByBarcode("890123400001");
      assert.equal(res.configured, false);
      assert.equal(res.status, "NOT_CONFIGURED");
    } finally {
      if (prevKey !== undefined) process.env.GS1_DATAKART_API_KEY = prevKey;
      if (prevUrl !== undefined) process.env.GS1_DATAKART_BASE_URL = prevUrl;
    }
  });

  it("sanitizes product image URLs and preserves GST billing calculations", () => {
    assert.equal(sanitizeProductImageUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeProductImageUrl("data:text/html,<script>"), null);
    assert.equal(
      sanitizeProductImageUrl("/images/products/butter-croissants.svg"),
      "/images/products/butter-croissants.svg"
    );
    assert.equal(
      sanitizeProductImageUrl("https://cdn.example.com/cake.webp"),
      "https://cdn.example.com/cake.webp"
    );

    const calc = calculatePosTotals({
      items: [
        {
          productId: "p_dm",
          variantId: "v_dm_24",
          variantName: "Mini 24g",
          title: "Dairy Milk Chocolate (Mini 24g)",
          quantity: 5,
          unitPrice: 20,
        },
      ],
      gstEnabled: true,
      taxType: "CGST_SGST",
      taxInclusive: false,
      defaultGstRate: 5,
      discountType: "FIXED",
      discountValue: 0,
    });
    assert.equal(calc.grossSubtotal, 100);
    assert.equal(calc.cgstAmount, 2.5);
    assert.equal(calc.sgstAmount, 2.5);
    assert.equal(calc.grandTotal, 105);
  });
});
