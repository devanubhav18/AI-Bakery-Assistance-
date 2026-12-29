import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeCustomerCatalogQuery } from "../src/lib/ai/queryParser.ts";
import { smartSearchProducts } from "../src/lib/posSearch.ts";
import { resolveWhatsAppMediaSource } from "../src/lib/services/whatsappMedia.ts";

describe("Phase 13.10 WhatsApp Customer Query Normalization & Quantity Parsing", () => {
  const categories = [
    { id: "c1", shopId: "s1", name: "Chocolates", slug: "chocolates", sortOrder: 1, isActive: true },
    { id: "c2", shopId: "s1", name: "Biscuits", slug: "biscuits", sortOrder: 2, isActive: true },
  ];
  const products = [
    {
      id: "p_dm",
      shopId: "s1",
      categoryId: "c1",
      name: "Dairy Milk Chocolate",
      slug: "dairy-milk",
      brand: "Cadbury",
      price: 40,
      unit: "bar",
      isAvailable: true,
      isCustomOnly: false,
      leadTimeHours: 0,
    },
    {
      id: "p_5s",
      shopId: "s1",
      categoryId: "c1",
      name: "5 Star Chocolate",
      slug: "5-star",
      brand: "Cadbury",
      price: 20,
      unit: "bar",
      isAvailable: true,
      isCustomOnly: false,
      leadTimeHours: 0,
    },
    {
      id: "p_oreo",
      shopId: "s1",
      categoryId: "c2",
      name: "Oreo Cream Biscuits",
      slug: "oreo",
      brand: "Oreo",
      price: 30,
      unit: "pack",
      isAvailable: true,
      isCustomOnly: false,
      leadTimeHours: 0,
    },
  ];

  it("normalizes conversational prompts and converts leading number words cleanly", () => {
    assert.equal(normalizeCustomerCatalogQuery("Do you have Dairy Milk?"), "Dairy Milk");
    assert.equal(normalizeCustomerCatalogQuery("Show me chocolates."), "chocolates");
    assert.equal(normalizeCustomerCatalogQuery("What is the price of Oreo?"), "Oreo");
    assert.equal(normalizeCustomerCatalogQuery("Send me five Dairy Milk"), "5 Dairy Milk");
    assert.equal(normalizeCustomerCatalogQuery("Do you have 5 star?"), "5 star");
  });

  it("parses quantity 5 for 'Send me five Dairy Milk' while keeping '5 star' qty 1", () => {
    const qFiveDm = normalizeCustomerCatalogQuery("Send me five Dairy Milk");
    const resDm = smartSearchProducts(qFiveDm, products, categories);
    assert.equal(resDm.suggestedQuantity, 5);
    assert.equal(resDm.results[0]?.product.id, "p_dm");

    const qFiveStar = normalizeCustomerCatalogQuery("Do you have 5 star?");
    const res5s = smartSearchProducts(qFiveStar, products, categories);
    assert.equal(res5s.suggestedQuantity, 1);
    assert.equal(res5s.results[0]?.product.id, "p_5s");
  });
});

describe("Phase 13.10 WhatsApp Media Source Validation", () => {
  it("accepts valid HTTPS URLs and local JPG/PNG uploads while rejecting SVGs and traversal", () => {
    const httpsRes = resolveWhatsAppMediaSource("https://cdn.example.com/cakes/truffle.jpg");
    assert.equal(httpsRes.ok, true);
    if (httpsRes.ok) assert.equal(httpsRes.mode, "REMOTE_HTTPS");

    const localJpg = resolveWhatsAppMediaSource("/uploads/shop_a/cake.jpg");
    assert.equal(localJpg.ok, true);
    if (localJpg.ok) {
      assert.equal(localJpg.mode, "LOCAL_FILE");
      assert.equal(localJpg.mimeType, "image/jpeg");
    }

    const localPng = resolveWhatsAppMediaSource("/uploads/shop_a/cookie.png");
    assert.equal(localPng.ok, true);
    if (localPng.ok) {
      assert.equal(localPng.mode, "LOCAL_FILE");
      assert.equal(localPng.mimeType, "image/png");
    }

    // Must reject SVG placeholders and never substitute fake images
    const svgRes = resolveWhatsAppMediaSource("/images/products/butter-croissants.svg");
    assert.equal(svgRes.ok, false);

    // Must reject directory traversal & localhost
    const travRes = resolveWhatsAppMediaSource("/uploads/../../.env");
    assert.equal(travRes.ok, false);

    const localHttp = resolveWhatsAppMediaSource("http://localhost:3000/uploads/a.jpg");
    assert.equal(localHttp.ok, false);
  });
});
