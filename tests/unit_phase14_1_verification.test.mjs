import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STARTER_10_CATEGORIES, STARTER_44_SKUS } from "../src/lib/catalog/starterData.ts";
import { calculatePosTotals } from "../src/lib/posCalculations.ts";
import { smartSearchProducts } from "../src/lib/posSearch.ts";

const mockCategories = STARTER_10_CATEGORIES.map((c, idx) => ({
  id: `cat_${idx + 1}`,
  shopId: "shop_test",
  name: c.name,
  slug: c.slug,
  sortOrder: c.sortOrder,
  isActive: true,
}));

const catIdByName = new Map(mockCategories.map((c) => [c.name, c.id]));

const mockProducts = STARTER_44_SKUS.map((s, idx) => ({
  id: `prod_${idx + 1}`,
  shopId: "shop_test",
  categoryId: catIdByName.get(s.categoryName),
  name: s.name,
  slug: `${s.sku.toLowerCase()}`,
  brand: s.brand,
  sku: s.sku,
  packSize: s.packSize,
  price: s.samplePrice,
  priceOnRequest: false,
  unit: s.unit,
  isEggless: true,
  isAvailable: true,
  isCustomOnly: false,
  showInPos: true,
  showInWhatsapp: true,
  allowAiImageShare: true,
  allowAiPriceShare: true,
  leadTimeHours: 0,
  trackStock: true,
  stockQty: 25,
  lowStockThreshold: 5,
  costPrice: undefined,
  variants: (s.variants ?? []).map((v, vIdx) => ({
    id: `var_${idx + 1}_${vIdx + 1}`,
    shopId: "shop_test",
    productId: `prod_${idx + 1}`,
    name: v.name,
    packSize: v.packSize,
    unit: v.unit,
    sku: v.sku,
    price: v.samplePrice,
    trackStock: true,
    stockQty: 25,
    lowStockThreshold: 5,
    isDefault: vIdx === 0,
    isAvailable: true,
    sortOrder: vIdx + 1,
  })),
}));

describe("Phase 14.1 POS Search, Variant Sizing & Cart Calculation Verification", () => {
  it("resolves Kurkure Masala Munch 17g, Parle-G 100g, Good Day Butter 60g, and Dairy Milk 24g cleanly", () => {
    const kurkure17 = smartSearchProducts("Kurkure Masala Munch 17g", mockProducts, mockCategories);
    assert.ok(kurkure17.results.length > 0);
    assert.equal(kurkure17.results[0].product.name, "Kurkure Masala Munch");
    assert.equal(kurkure17.results[0].matchedVariant?.packSize, "17g");
    assert.equal(kurkure17.results[0].matchedVariant?.price, 5);

    const parle100 = smartSearchProducts("Parle-G 100g", mockProducts, mockCategories);
    assert.ok(parle100.results.length > 0);
    assert.equal(parle100.results[0].product.name, "Parle-G");
    assert.equal(parle100.results[0].matchedVariant?.packSize, "100g");
    assert.equal(parle100.results[0].matchedVariant?.price, 10);

    const goodDay = smartSearchProducts("Good Day Butter 60g", mockProducts, mockCategories);
    assert.ok(goodDay.results.length > 0);
    assert.equal(goodDay.results[0].product.name, "Good Day Butter");
    assert.equal(goodDay.results[0].matchedVariant?.packSize, "60g");
    assert.equal(goodDay.results[0].matchedVariant?.price, 10);

    const dm24 = smartSearchProducts("Dairy Milk 24g", mockProducts, mockCategories);
    assert.ok(dm24.results.length > 0);
    assert.equal(dm24.results[0].product.name, "Dairy Milk");
    assert.equal(dm24.results[0].matchedVariant?.packSize, "24g");
    assert.equal(dm24.results[0].matchedVariant?.price, 20);
  });

  it("keeps multiple packet sizes separate in catalog search and calculates POS cart, discount & GST accurately", () => {
    const kurkure = mockProducts.find((p) => p.name === "Kurkure Masala Munch");
    assert.ok(kurkure && kurkure.variants.length === 3);
    assert.deepEqual(
      kurkure.variants.map((v) => [v.packSize, v.price]),
      [
        ["17g", 5],
        ["40g", 10],
        ["75g", 20],
      ]
    );

    const calc = calculatePosTotals({
      items: [
        { title: "Kurkure Masala Munch 17g", quantity: 2, unitPrice: 5 },  // 2x ₹5 = ₹10
        { title: "Parle-G 100g", quantity: 1, unitPrice: 10 },              // 1x ₹10 = ₹10
        { title: "Good Day Butter 60g", quantity: 1, unitPrice: 10 },       // 1x ₹10 = ₹10
        { title: "Dairy Milk 24g", quantity: 2, unitPrice: 20 },            // 2x ₹20 = ₹40
      ],
      discountType: "FIXED",
      discountValue: 10, // ₹10 discount -> taxable ₹60
      gstEnabled: true,
      defaultGstRate: 5,
      taxInclusive: false,
      taxType: "CGST_SGST",
    });

    assert.equal(calc.grossSubtotal, 70);
    assert.equal(calc.totalDiscountAmount, 10);
    assert.equal(calc.taxableAmount, 60);
    assert.equal(calc.taxAmount, 3);
    assert.equal(calc.cgstAmount, 1.5);
    assert.equal(calc.sgstAmount, 1.5);
    assert.equal(calc.grandTotal, 63);
  });
});
