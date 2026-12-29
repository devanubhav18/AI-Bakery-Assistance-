import { formatCurrency } from "../currency";
import { smartSearchProducts } from "../posSearch";
import { normalizeCustomerCatalogQuery } from "./queryParser";
import type {
  AiPriceSharingMode,
  AiProductMediaAttachment,
  Category,
  Product,
} from "@/types/database";

export { normalizeCustomerCatalogQuery };

export interface AiCatalogItemView {
  id: string;
  name: string;
  brand?: string;
  category: string;
  packSize?: string;
  unit: string;
  barcode?: string;
  available: boolean;
  showInWhatsapp: boolean;
  inStock: boolean;
  stockQty: number | null;
  availabilityStatus: "IN_STOCK" | "OUT_OF_STOCK" | "UNAVAILABLE";
  customOnly: boolean;
  isEggless: boolean;
  flavors?: string;
  weights?: string;
  ingredients?: string;
  leadTimeHours: number;
  description: string;
  imageUrl?: string;
  priceDisplay: string | null;
  unitPriceNumeric: number | null;
  requestedQuantity: number;
  calculatedTotalDisplay: string | null;
  pricePolicyStatus:
    | "ALLOWED"
    | "HIDDEN_BY_OWNER"
    | "OWNER_APPROVAL_REQUIRED"
    | "MISSING_PRICE"
    | "CUSTOM_CAKE_OWNER_ONLY";
}

export function evaluateAiCatalogSearch(params: {
  products: Product[];
  categories: Category[];
  currency: string;
  priceSharingMode: AiPriceSharingMode;
  query?: string;
  egglessOnly?: boolean;
  forWhatsapp?: boolean;
}): {
  requestedQuantity: number;
  effectiveQuery: string;
  items: AiCatalogItemView[];
  mediaAttachments: AiProductMediaAttachment[];
  hasMissingPriceMatch: boolean;
} {
  const categoryMap = new Map(params.categories.map((c) => [c.id, c.name]));

  // Enforce strict WhatsApp visibility & availability gates
  const eligibleProducts = params.products.filter((p) => {
    if (params.egglessOnly && !p.isEggless) return false;
    if (params.forWhatsapp !== false) {
      if (!p.isAvailable) return false;
      if (p.showInWhatsapp === false) return false;
    }
    return true;
  });

  const normalizedQuery = params.query
    ? normalizeCustomerCatalogQuery(params.query)
    : "";

  const searchRes = smartSearchProducts(
    normalizedQuery,
    eligibleProducts,
    params.categories,
    { limit: 15 }
  );

  const requestedQuantity = searchRes.suggestedQuantity || 1;
  let hasMissingPriceMatch = false;
  const mediaAttachments: AiProductMediaAttachment[] = [];

  const items: AiCatalogItemView[] = searchRes.results.map(({ product: p, matchedVariant }) => {
    const activeVariants = (p.variants || []).filter((v) => v.isAvailable);
    const chosenVariant = matchedVariant && matchedVariant.isAvailable ? matchedVariant : undefined;
    const rawPrice = chosenVariant ? chosenVariant.price : p.price;

    const hasValidSavedPrice =
      !p.priceOnRequest &&
      !p.isCustomOnly &&
      Number.isFinite(rawPrice) &&
      rawPrice > 0;

    const allowPrice =
      p.allowAiPriceShare !== false && params.priceSharingMode === "AUTO";

    let priceDisplay: string | null = null;
    let unitPriceNumeric: number | null = null;
    let calculatedTotalDisplay: string | null = null;
    let pricePolicyStatus: AiCatalogItemView["pricePolicyStatus"];

    if (p.isCustomOnly) {
      pricePolicyStatus = "CUSTOM_CAKE_OWNER_ONLY";
    } else if (!hasValidSavedPrice) {
      pricePolicyStatus = "MISSING_PRICE";
      hasMissingPriceMatch = true;
    } else if (p.allowAiPriceShare === false || params.priceSharingMode === "HIDDEN") {
      pricePolicyStatus = "HIDDEN_BY_OWNER";
    } else if (params.priceSharingMode === "APPROVAL_REQUIRED") {
      pricePolicyStatus = "OWNER_APPROVAL_REQUIRED";
    } else {
      pricePolicyStatus = "ALLOWED";
      unitPriceNumeric = rawPrice;
      priceDisplay = formatCurrency(rawPrice, params.currency || "INR");
      if (requestedQuantity > 1) {
        calculatedTotalDisplay = `${requestedQuantity} × ${priceDisplay} = ${formatCurrency(
          Number((rawPrice * requestedQuantity).toFixed(2)),
          params.currency || "INR"
        )}`;
      }
    }

    // Real-time stock check
    let inStock = true;
    let stockQty: number | null = null;
    if (chosenVariant && chosenVariant.trackStock) {
      stockQty = chosenVariant.stockQty;
      inStock = chosenVariant.stockQty > 0;
    } else if (p.trackStock) {
      stockQty = p.stockQty ?? 0;
      inStock =
        (p.stockQty ?? 0) > 0 ||
        activeVariants.some((v) => !v.trackStock || v.stockQty > 0);
    }

    const availabilityStatus: AiCatalogItemView["availabilityStatus"] = !p.isAvailable
      ? "UNAVAILABLE"
      : inStock
        ? "IN_STOCK"
        : "OUT_OF_STOCK";

    // Only expose real saved product photo when AI image sharing is allowed
    const savedImageUrl =
      p.allowAiImageShare !== false ? p.images?.[0]?.url || undefined : undefined;

    if (
      normalizedQuery &&
      savedImageUrl &&
      !savedImageUrl.toLowerCase().endsWith(".svg") &&
      p.isAvailable &&
      p.showInWhatsapp !== false &&
      inStock &&
      mediaAttachments.length < 5 &&
      !mediaAttachments.some((m) => m.productId === p.id)
    ) {
      const displayName = chosenVariant ? `${p.name} (${chosenVariant.name})` : p.name;
      const caption = priceDisplay
        ? `${displayName}${p.packSize ? ` (${p.packSize})` : ""} — ${priceDisplay}`
        : `${displayName}${p.packSize ? ` (${p.packSize})` : ""}`;
      mediaAttachments.push({
        productId: p.id,
        name: displayName,
        imageUrl: savedImageUrl,
        caption,
        priceDisplay,
      });
    }

    return {
      id: p.id,
      name: chosenVariant ? `${p.name} (${chosenVariant.name})` : p.name,
      brand: p.brand || undefined,
      category: categoryMap.get(p.categoryId) || "Bakery",
      packSize: chosenVariant?.packSize || p.packSize || undefined,
      unit: chosenVariant?.unit || p.unit,
      barcode: chosenVariant?.barcode || p.barcode || undefined,
      available: p.isAvailable,
      showInWhatsapp: p.showInWhatsapp !== false,
      inStock,
      stockQty,
      availabilityStatus,
      customOnly: p.isCustomOnly,
      isEggless: Boolean(p.isEggless),
      flavors: p.flavors || undefined,
      weights: p.weights || undefined,
      ingredients: p.ingredients || undefined,
      leadTimeHours: p.leadTimeHours,
      description: p.description || "",
      imageUrl: savedImageUrl,
      priceDisplay: allowPrice ? priceDisplay : null,
      unitPriceNumeric: allowPrice ? unitPriceNumeric : null,
      requestedQuantity,
      calculatedTotalDisplay: allowPrice ? calculatedTotalDisplay : null,
      pricePolicyStatus,
    };
  });

  return {
    requestedQuantity,
    effectiveQuery: searchRes.effectiveQuery,
    items,
    mediaAttachments,
    hasMissingPriceMatch,
  };
}
