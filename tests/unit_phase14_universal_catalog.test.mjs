import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  STARTER_10_CATEGORIES,
  STARTER_44_SKUS,
} from "../src/lib/catalog/starterData.ts";
import { resolveWhatsAppMediaSource } from "../src/lib/services/whatsappMedia.ts";

const seedPath = path.join(
  process.cwd(),
  "src",
  "lib",
  "catalog",
  "universalCatalogSeed.json"
);
const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));

describe("Phase 14 Universal Indian Bakery & Retail Catalogue", () => {
  it("contains all 10 requested Universal categories, 44 starter SKUs, and Indian counter items", () => {
    assert.ok(Array.isArray(seed.categories) && seed.categories.length >= 10);
    assert.ok(Array.isArray(seed.products) && seed.products.length >= 100);

    for (const cat of [
      "Chips & Crisps",
      "Kurkure & Extruded Snacks",
      "Biscuits & Cookies",
      "Namkeen & Mixtures",
      "Chocolates",
      "Candies & Toffees",
      "Wafers",
      "Cakes & Bakery Snacks",
      "Rusk & Toast",
      "Cold Drinks & Beverages",
    ]) {
      assert.ok(
        seed.categories.some((c) => c.name === cat),
        `Expected category ${cat}`
      );
      assert.ok(
        seed.products.some((p) => p.categoryName === cat),
        `Expected starter products in category ${cat}`
      );
    }

    // Verify Starter 10 Categories & exact 44 SKUs across the 36 starter products
    assert.equal(STARTER_10_CATEGORIES.length, 10);
    const totalStarterSkus = STARTER_44_SKUS.reduce(
      (sum, item) => sum + (item.variants?.length || 1),
      0
    );
    assert.equal(totalStarterSkus, 44);
    const starterSkuCodes = new Set();
    for (const item of STARTER_44_SKUS) {
      assert.ok(
        seed.products.some((p) => p.id === item.masterProductId),
        `Starter master product ${item.masterProductId} must exist in Universal seed`
      );
      for (const v of item.variants || []) {
        assert.ok(!starterSkuCodes.has(v.sku), `Duplicate starter SKU: ${v.sku}`);
        starterSkuCodes.add(v.sku);
      }
    }

    const names = seed.products.map((p) => p.name.toLowerCase());
    for (const expected of [
      "dairy milk",
      "dark chocolate",
      "deep dark chocolate",
      "kurkure masala munch",
      "kurkure green chutney",
      "kurkure chilli chatka",
      "takatak",
      "tedhe medhe",
      "nutties",
      "choki choki",
      "milk bikis",
      "50-50",
      "navrattan mix",
      "masala peanuts",
      "salted peanuts",
    ]) {
      assert.ok(
        names.some((n) => n.includes(expected)),
        `Expected product matching "${expected}"`
      );
    }

    // Center Fresh removed per user request; better confectionery candies added
    assert.ok(
      !seed.products.some((p) => p.id === "univ_center_fresh"),
      "Center Fresh should be removed from Universal Candies & Toffees"
    );
    for (const candyId of [
      "univ_kopiko",
      "univ_melody",
      "univ_kaccha_mango",
      "univ_skittles",
      "univ_chupa_chups",
      "univ_hersheys_kisses",
      "univ_kismi_toffee",
    ]) {
      assert.ok(
        seed.products.some((p) => p.id === candyId),
        `Expected candy item ${candyId}`
      );
    }

    const silk = seed.products.find((p) => p.id === "univ_dairy_milk_silk");
    assert.ok(silk && typeof silk.mrp === "number" && silk.mrp >= 85 && silk.mrp <= 110);

    // Ensure stamped pack photos match their default variant weight & MRP and never bleed onto differently-priced variants
    const tedhe = seed.products.find((p) => p.id === "univ_tedhe_medhe");
    assert.equal(tedhe?.mrp, 20);
    assert.equal(tedhe?.variants?.[0]?.mrp, 20);
    assert.equal(tedhe?.variants?.[1]?.mrp, 10);
    assert.ok(!tedhe?.variants?.[1]?.imageUrl, "₹10 Tedhe Medhe must not reuse the ₹20 packet photo");

    const dm = seed.products.find((p) => p.id === "univ_dairy_milk");
    assert.equal(dm?.packSize, "110g");
    assert.equal(dm?.mrp, 125);
    assert.equal(dm?.variants?.[0]?.packSize, "110g");
    const dm13g = dm?.variants?.find((v) => v.packSize === "13.2g");
    assert.equal(dm13g?.mrp, 10);
    assert.ok(!dm13g?.imageUrl, "13.2g Dairy Milk mini must not reuse the 110g bar photo");

    const monaco = seed.products.find((p) => p.id === "univ_monaco");
    assert.equal(monaco?.mrp, 80);
    assert.equal(monaco?.variants?.[0]?.mrp, 80);
    assert.ok(!monaco?.variants?.[1]?.imageUrl, "₹10 Monaco pack must not reuse the ₹80 value pack photo");

    // Homemade unpacked cakes must not have forced MRPs
    const blackForest = seed.products.find((p) => p.id === "univ_black_forest_cake");
    assert.equal(blackForest?.mrp, null);

    let mrpPopulated = 0;
    for (const item of seed.products) {
      assert.ok(
        !item.barcode || !item.barcode.startsWith("UNIV-"),
        `Synthetic barcode must not exist on ${item.id}`
      );
      if (item.mrp !== null && item.mrp !== undefined) {
        assert.ok(typeof item.mrp === "number" && item.mrp > 0);
        mrpPopulated++;
      }
      for (const v of item.variants || []) {
        assert.ok(
          !/(oz|lb|pound|easter|chelsea|karaoke)/i.test(`${v.name} ${v.packSize || ""}`),
          `Foreign-only variant should not exist on ${item.id}: ${v.name}`
        );
      }
    }
    assert.ok(mrpPopulated >= 75, `Expected >= 75 Indian FMCG items with MRP, got ${mrpPopulated}`);
  });

  it("ensures every VERIFIED photo exists on disk as real JPG/PNG with valid license metadata and marks missing ones IMAGE_PENDING", () => {
    let verifiedCount = 0;
    let pendingCount = 0;
    const seenUrls = new Set();

    for (const item of seed.products) {
      if (item.imageStatus === "VERIFIED") {
        verifiedCount++;
        assert.equal(item.isActive, true, `Verified product ${item.id} must be active`);
        assert.ok(item.imageUrl?.startsWith("/images/universal/"));
        assert.ok(item.imageSource && item.imageSource.length > 0);
        assert.ok(item.imageLicense && item.imageLicense.length > 0);
        assert.ok(!/(-nc|-nd|fair use|noncommercial)/i.test(item.imageLicense));
        assert.ok(!seenUrls.has(item.imageUrl), `Duplicate primary image on ${item.id}`);
        seenUrls.add(item.imageUrl);

        const diskPath = path.join(
          process.cwd(),
          "public",
          item.imageUrl.replace(/^\/+/, "")
        );
        assert.ok(fs.existsSync(diskPath), `Missing image file: ${diskPath}`);
        const buf = fs.readFileSync(diskPath);
        assert.ok(buf.length > 4000, `Suspiciously small image: ${diskPath}`);
        const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
        const isPng =
          buf[0] === 0x89 &&
          buf[1] === 0x50 &&
          buf[2] === 0x4e &&
          buf[3] === 0x47;
        assert.ok(isJpg || isPng, `Verified photo must be real JPG/PNG: ${diskPath}`);
      } else {
        pendingCount++;
        assert.equal(item.imageStatus, "IMAGE_PENDING");
        assert.equal(item.imageUrl, null);
        assert.equal(item.isActive, false, `IMAGE_PENDING product ${item.id} must be hidden from shop browse view`);
      }
    }

    assert.ok(verifiedCount >= 30, `Expected >= 30 clean studio/uncluttered photos, got ${verifiedCount}`);
    assert.ok(pendingCount >= 0);
  });

  it("resolves shared /images/universal/ JPG/PNG photos for WhatsApp media dispatch safely", () => {
    const firstVerified = seed.products.find(
      (p) => p.imageStatus === "VERIFIED" && p.imageUrl?.endsWith(".jpg")
    );
    assert.ok(firstVerified?.imageUrl);

    const resolved = resolveWhatsAppMediaSource(firstVerified.imageUrl);
    assert.equal(resolved.ok, true);
    if (resolved.ok) {
      assert.equal(resolved.mode, "LOCAL_FILE");
      assert.equal(resolved.mimeType, "image/jpeg");
    }

    const trav = resolveWhatsAppMediaSource("/images/universal/../../.env");
    assert.equal(trav.ok, false);
  });
});
