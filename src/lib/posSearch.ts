import type { Category, Product, ProductVariant } from "@/types/database";

export interface SmartSearchMatch {
  product: Product;
  matchedVariant?: ProductVariant;
  score: number;
  matchReasons: string[];
}

export interface SmartSearchResponse {
  rawQuery: string;
  effectiveQuery: string;
  suggestedQuantity: number;
  isPriceQuery: boolean;
  isBarcodeLike: boolean;
  isAmbiguous: boolean;
  results: SmartSearchMatch[];
}

function normalizeStr(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function splitTokens(s: string): string[] {
  return normalizeStr(s)
    .split(/[\s\-_/&,|+]+/)
    .map((t) => t.replace(/[^a-z0-9.]/g, ""))
    .filter((t) => t.length >= 1);
}

/**
 * Bounded Levenshtein distance for typo-tolerant partial spelling search.
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 99;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function buildSearchableText(
  product: Product,
  categoryName: string,
  variant?: ProductVariant
): {
  nameNorm: string;
  brandNorm: string;
  catNorm: string;
  aliasesList: string[];
  skuNorm: string;
  barcodeNorm: string;
  packNorm: string;
  allTokens: string[];
} {
  const nameNorm = normalizeStr(
    variant ? `${product.name} ${variant.name}` : product.name
  );
  const brandNorm = normalizeStr(product.brand || "");
  const catNorm = normalizeStr(categoryName);
  const aliasesList = (product.aliases || "")
    .split(/[,;|]+/)
    .map((a) => normalizeStr(a))
    .filter(Boolean);
  const skuNorm = normalizeStr(variant?.sku || product.sku || "");
  const barcodeNorm = normalizeStr(variant?.barcode || product.barcode || "");
  const packNorm = normalizeStr(
    variant?.packSize || product.packSize || product.unit || ""
  );

  const combined = [
    nameNorm,
    brandNorm,
    catNorm,
    ...aliasesList,
    skuNorm,
    barcodeNorm,
    packNorm,
    normalizeStr(product.flavors || ""),
  ]
    .filter(Boolean)
    .join(" ");

  return {
    nameNorm,
    brandNorm,
    catNorm,
    aliasesList,
    skuNorm,
    barcodeNorm,
    packNorm,
    allTokens: Array.from(new Set(splitTokens(combined))),
  };
}

function scoreProductAgainstQuery(
  product: Product,
  categoryName: string,
  queryNorm: string,
  numericPriceTarget: number | null
): SmartSearchMatch | null {
  const candidates: { variant?: ProductVariant }[] =
    product.variants && product.variants.length > 0
      ? [{ variant: undefined }, ...product.variants.map((v) => ({ variant: v }))]
      : [{ variant: undefined }];

  let best: SmartSearchMatch | null = null;
  const queryTokens = splitTokens(queryNorm);

  for (const cand of candidates) {
    const v = cand.variant;
    const effectivePrice = v ? v.price : product.price;
    const info = buildSearchableText(product, categoryName, v);
    let score = 0;
    const reasons: string[] = [];

    // 1. Exact Barcode / SKU Match
    if (info.barcodeNorm && info.barcodeNorm === queryNorm) {
      score = Math.max(score, 1000);
      reasons.push("Exact Barcode");
    } else if (info.barcodeNorm && queryNorm.length >= 4 && info.barcodeNorm.includes(queryNorm)) {
      score = Math.max(score, 760);
      reasons.push("Barcode Prefix/Match");
    }

    if (info.skuNorm && info.skuNorm === queryNorm) {
      score = Math.max(score, 960);
      reasons.push("Exact SKU");
    } else if (info.skuNorm && queryNorm.length >= 3 && info.skuNorm.includes(queryNorm)) {
      score = Math.max(score, 700);
      reasons.push("SKU Match");
    }

    // 2. Exact Product / Variant Name Match
    if (info.nameNorm === queryNorm || (v && normalizeStr(v.name) === queryNorm)) {
      score = Math.max(score, 920);
      reasons.push("Exact Name");
    }

    // 3. Exact Alias Match
    if (info.aliasesList.some((a) => a === queryNorm)) {
      score = Math.max(score, 850);
      reasons.push("Exact Alias");
    }

    // 4. Prefix / Substring Matches
    if (info.nameNorm.startsWith(queryNorm)) {
      score = Math.max(score, 780);
      reasons.push("Name Starts With");
    } else if (info.nameNorm.includes(queryNorm)) {
      score = Math.max(score, 690);
      reasons.push("Product Name");
    }

    if (info.brandNorm && (info.brandNorm === queryNorm || info.brandNorm.includes(queryNorm))) {
      score = Math.max(score, 650);
      reasons.push("Brand");
    }

    if (info.aliasesList.some((a) => a.includes(queryNorm))) {
      score = Math.max(score, 640);
      reasons.push("Alias");
    }

    if (info.catNorm && info.catNorm.includes(queryNorm)) {
      score = Math.max(score, 580);
      reasons.push("Category");
    }

    if (info.packNorm && info.packNorm.includes(queryNorm)) {
      score = Math.max(score, 560);
      reasons.push("Pack Size");
    }

    // 5. Selling Price Match (e.g. "20" -> products priced at ₹20)
    if (
      numericPriceTarget !== null &&
      effectivePrice > 0 &&
      Math.abs(effectivePrice - numericPriceTarget) < 0.01
    ) {
      score = Math.max(score, 520);
      reasons.push(`Price ₹${effectivePrice}`);
    }

    // 6. Multi-Token & Fuzzy Spelling Match
    if (queryTokens.length > 0) {
      let matchedTokenCount = 0;
      let tokenScoreSum = 0;

      for (const qt of queryTokens) {
        if (info.allTokens.includes(qt)) {
          matchedTokenCount += 1;
          tokenScoreSum += 160;
        } else if (
          qt.length >= 2 &&
          info.allTokens.some((pt) => pt.startsWith(qt) || pt.includes(qt))
        ) {
          matchedTokenCount += 1;
          tokenScoreSum += 110;
        } else if (qt.length >= 4) {
          const maxDist = qt.length >= 6 ? 2 : 1;
          const fuzzyHit = info.allTokens.some(
            (pt) => pt.length >= 4 && editDistance(qt, pt) <= maxDist
          );
          if (fuzzyHit) {
            matchedTokenCount += 1;
            tokenScoreSum += 85;
          }
        }
      }

      if (matchedTokenCount === queryTokens.length) {
        const variantPackTokens = v
          ? splitTokens(`${v.packSize || ""} ${v.name || ""} ${v.sku || ""}`)
          : [];
        const variantExplicitlyMatched =
          Boolean(v) &&
          queryTokens.some((qt) => variantPackTokens.includes(qt));
        const bonus = v ? (variantExplicitlyMatched ? 45 : 15) : 30;
        score = Math.max(score, 320 + tokenScoreSum + bonus);
        if (!reasons.length) reasons.push("Smart Token Match");
      } else if (matchedTokenCount > 0 && queryTokens.length > 1) {
        const partial = 140 + Math.round((matchedTokenCount / queryTokens.length) * 180);
        score = Math.max(score, partial);
        if (!reasons.length) reasons.push("Partial Match");
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = {
        product,
        matchedVariant: v,
        score,
        matchReasons: reasons,
      };
    }
  }

  return best;
}

/**
 * Checks whether a numeric prefix is genuinely part of a product's identity (e.g. "5 Star")
 * vs a requested bill quantity (e.g. "5 Dairy Milk").
 */
function numberBelongsToProduct(
  fullQueryNorm: string,
  leadingNumberToken: string,
  products: Product[],
  categoryMap: Map<string, string>
): boolean {
  for (const p of products) {
    const catName = categoryMap.get(p.categoryId) || "";
    const text = [
      p.name,
      p.brand || "",
      p.aliases || "",
      p.packSize || "",
      p.sku || "",
      p.barcode || "",
      catName,
      ...(p.variants || []).flatMap((v) => [
        v.name,
        v.packSize || "",
        v.sku || "",
        v.barcode || "",
      ]),
    ]
      .join(" ")
      .toLowerCase();

    if (text.includes(fullQueryNorm)) {
      return true;
    }
    const tokens = splitTokens(text);
    if (tokens.includes(leadingNumberToken)) {
      // Also ensure at least one non-number token from fullQueryNorm is in this product
      const otherTokens = splitTokens(fullQueryNorm).filter(
        (t) => t !== leadingNumberToken
      );
      if (
        otherTokens.length > 0 &&
        otherTokens.every((ot) =>
          tokens.some((pt) => pt === ot || pt.includes(ot) || editDistance(ot, pt) <= 1)
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

export function smartSearchProducts(
  rawQuery: string,
  products: Product[],
  categories: Category[],
  options?: { categoryId?: string; limit?: number }
): SmartSearchResponse {
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const scopedProducts =
    options?.categoryId && options.categoryId !== "ALL"
      ? products.filter((p) => p.categoryId === options.categoryId)
      : products;

  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      rawQuery,
      effectiveQuery: "",
      suggestedQuantity: 1,
      isPriceQuery: false,
      isBarcodeLike: false,
      isAmbiguous: false,
      results: scopedProducts.slice(0, options?.limit ?? 100).map((product) => ({
        product,
        score: 1,
        matchReasons: [],
      })),
    };
  }

  const fullNorm = normalizeStr(trimmed);
  const isBarcodeLike = /^[a-z0-9\-_]{6,}$/i.test(trimmed) && /\d/.test(trimmed);

  // Pure price query (e.g. "20", "₹20", "rs 20")
  const purePriceMatch = fullNorm.match(/^(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)$/);
  const numericPriceTarget =
    purePriceMatch && Number.parseFloat(purePriceMatch[1]) > 0
      ? Number.parseFloat(purePriceMatch[1])
      : null;

  let suggestedQuantity = 1;
  let effectiveQuery = fullNorm;

  // Explicit multiplier ("5x dairy milk", "5* oreo")
  const explicitMult = fullNorm.match(/^(\d{1,3})\s*[x*]\s+(.+)$/i);
  if (explicitMult) {
    const q = Number.parseInt(explicitMult[1], 10);
    if (q >= 1 && q <= 999) {
      suggestedQuantity = q;
      effectiveQuery = normalizeStr(explicitMult[2]);
    }
  } else {
    // Implicit leading number ("5 Dairy Milk" vs "5 Star")
    const leadingNum = fullNorm.match(/^(\d{1,3})\s+(.+)$/);
    if (leadingNum) {
      const numStr = leadingNum[1];
      const q = Number.parseInt(numStr, 10);
      const rest = normalizeStr(leadingNum[2]);
      const belongsToProd = numberBelongsToProduct(
        fullNorm,
        numStr,
        scopedProducts,
        categoryMap
      );
      if (!belongsToProd && q >= 1 && q <= 999 && rest.length >= 2) {
        suggestedQuantity = q;
        effectiveQuery = rest;
      }
    }
  }

  const matches: SmartSearchMatch[] = [];
  for (const product of scopedProducts) {
    const catName = categoryMap.get(product.categoryId) || "";
    const match = scoreProductAgainstQuery(
      product,
      catName,
      effectiveQuery,
      numericPriceTarget
    );
    if (match) {
      matches.push(match);
    }
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.product.name.localeCompare(b.product.name);
  });

  const limited = matches.slice(0, options?.limit ?? 60);
  const top = limited[0];
  const second = limited[1];
  const isAmbiguous = Boolean(
    top &&
      second &&
      top.score < 900 &&
      second.score >= top.score - 40
  );

  return {
    rawQuery,
    effectiveQuery,
    suggestedQuantity,
    isPriceQuery: numericPriceTarget !== null && !isBarcodeLike,
    isBarcodeLike,
    isAmbiguous,
    results: limited,
  };
}
