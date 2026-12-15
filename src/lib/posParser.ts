import type { Product } from "@/types/database";

export interface ParsedPosItem {
  id: string;
  rawSegment: string;
  queryName: string;
  matchedProduct?: Product;
  title: string;
  quantity: number;
  enteredUnitPrice?: number;
  unitPrice: number;
  catalogPrice?: number;
  lineTotal: number;
  priceMismatch?: {
    catalogPrice: number;
    enteredPrice: number;
    confirmedUseEntered?: boolean;
  };
}

function normalizeToken(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (w.endsWith("ies") && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith("ves") && w.length > 4) return `${w.slice(0, -3)}f`;
  if (w.endsWith("s") && w.length > 3) return w.slice(0, -1);
  return w;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s\-_/&,]+/)
    .map(normalizeToken)
    .filter((t) => t.length >= 2);
}

export function matchCatalogProduct(
  query: string,
  products: Product[]
): Product | undefined {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery || products.length === 0) return undefined;

  // 1. Exact or direct substring match
  const direct = products.find(
    (p) =>
      p.name.toLowerCase() === cleanQuery ||
      p.name.toLowerCase().includes(cleanQuery) ||
      cleanQuery.includes(p.name.toLowerCase())
  );
  if (direct) return direct;

  // 2. Token overlap scoring (handles plurals like "chocolate cakes", "pastries")
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return undefined;

  let bestProduct: Product | undefined;
  let bestScore = 0;

  for (const product of products) {
    const productTokens = tokenize(
      `${product.name} ${product.description ?? ""}`
    );
    let score = 0;
    for (const qt of queryTokens) {
      if (productTokens.includes(qt)) {
        score += 2;
      } else if (productTokens.some((pt) => pt.includes(qt) || qt.includes(pt))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestProduct = product;
    }
  }

  return bestScore >= 2 ? bestProduct : undefined;
}

function parseSegment(segment: string, products: Product[], index: number): ParsedPosItem | null {
  const raw = segment.trim();
  if (!raw) return null;

  let working = raw;
  let quantity = 1;
  let enteredUnitPrice: number | undefined;
  let hasEach = false;

  // Detect "at 500 rupees each", "@ 500 rs", "500 rupees", "$50", etc.
  if (/\beach\b/i.test(working)) {
    hasEach = true;
  }

  // Pattern A: trailing or explicit price phrase: "(at|@|for)? <num> (rupees|rupee|rs|inr|usd|\$)? (each)?"
  const explicitPricePatterns = [
    /(?:at|@|for)\s*(?:\$|rs\.?|inr|usd)?\s*(\d+(?:\.\d{1,2})?)\s*(?:rupees|rupee|rs\.?|inr|usd)?\s*(?:each)?/i,
    /(?:\$|rs\.?|inr|usd)\s*(\d+(?:\.\d{1,2})?)\s*(?:each)?/i,
    /(\d+(?:\.\d{1,2})?)\s*(?:rupees|rupee|rs\.?|inr|usd)\s*(?:each)?/i,
  ];

  for (const regex of explicitPricePatterns) {
    const match = working.match(regex);
    if (match) {
      const val = Number.parseFloat(match[1]);
      if (Number.isFinite(val) && val > 0) {
        enteredUnitPrice = val;
        working = working.replace(match[0], " ").trim();
        break;
      }
    }
  }

  // Pattern B: Leading quantity e.g. "2 chocolate cakes", "3x pastries", "1 black forest cake"
  const leadingQtyMatch = working.match(/^(\d+)\s*(?:x|pcs?|pieces?)?\s+(.+)$/i);
  if (leadingQtyMatch) {
    const q = Number.parseInt(leadingQtyMatch[1], 10);
    if (Number.isFinite(q) && q >= 1) {
      quantity = q;
      working = leadingQtyMatch[2].trim();
    }
  } else {
    // Trailing quantity e.g. "croissant x2"
    const trailingQtyMatch = working.match(/^(.+?)\s*(?:x|\*)\s*(\d+)$/i);
    if (trailingQtyMatch) {
      const q = Number.parseInt(trailingQtyMatch[2], 10);
      if (Number.isFinite(q) && q >= 1) {
        quantity = q;
        working = trailingQtyMatch[1].trim();
      }
    }
  }

  // Pattern C: Trailing bare number if no currency keyword was present (e.g. "1 black forest cake 750")
  if (enteredUnitPrice === undefined) {
    const trailingPriceMatch = working.match(/^(.+?)\s+(\d+(?:\.\d{1,2})?)$/);
    if (trailingPriceMatch) {
      const val = Number.parseFloat(trailingPriceMatch[2]);
      if (Number.isFinite(val) && val > 0) {
        enteredUnitPrice = val;
        working = trailingPriceMatch[1].trim();
      }
    }
  }

  // Clean leftover filler words like "of", "at", "each", "for"
  const queryName = working
    .replace(/\b(each|of|at|for)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!queryName) return null;

  const matchedProduct = matchCatalogProduct(queryName, products);
  const title = matchedProduct
    ? matchedProduct.name
    : queryName.replace(/\b\w/g, (ch) => ch.toUpperCase());

  // If user wrote e.g. "2 cakes for 500 rupees" (without "each"), treat as unit if matched or divide?
  // By default, "250 rupees pineapple cake" -> qty 1, unitPrice 250.
  // "2 chocolate cakes at 500 rupees each" -> qty 2, unitPrice 500.
  const effectiveUnitPrice =
    enteredUnitPrice !== undefined
      ? hasEach || quantity === 1
        ? enteredUnitPrice
        : enteredUnitPrice
      : matchedProduct?.price ?? 0;

  const catalogPrice = matchedProduct?.price;
  const hasMismatch =
    matchedProduct !== undefined &&
    enteredUnitPrice !== undefined &&
    Math.abs(effectiveUnitPrice - matchedProduct.price) > 0.01;

  return {
    id: `nl_${Date.now()}_${index}`,
    rawSegment: raw,
    queryName,
    matchedProduct,
    title,
    quantity,
    enteredUnitPrice,
    unitPrice: effectiveUnitPrice,
    catalogPrice,
    lineTotal: Number((quantity * effectiveUnitPrice).toFixed(2)),
    priceMismatch: hasMismatch
      ? {
          catalogPrice: matchedProduct.price,
          enteredPrice: effectiveUnitPrice,
        }
      : undefined,
  };
}

export function parseNaturalLanguageOrder(
  input: string,
  products: Product[]
): ParsedPosItem[] {
  const segments = input
    .split(/[\n,;]+|\s+\band\b\s+|\s*\+\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const parsed: ParsedPosItem[] = [];
  segments.forEach((seg, idx) => {
    const item = parseSegment(seg, products, idx);
    if (item) parsed.push(item);
  });
  return parsed;
}
