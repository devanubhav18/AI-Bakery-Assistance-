/**
 * Provider Adapter interface for authorized external product-data providers (e.g. GS1 DataKart).
 * Never scrapes websites or bypasses API licensing.
 */
export interface ExternalCatalogLookupResult {
  configured: boolean;
  provider: "GS1_DATAKART";
  status: "NOT_CONFIGURED" | "FOUND" | "NOT_FOUND" | "ERROR";
  message: string;
  item?: {
    name: string;
    brand?: string;
    description?: string;
    categoryName?: string;
    barcode: string;
    packSize?: string;
    unit?: string;
    mrp?: number;
    imageUrl?: string;
    externalRefId?: string;
  };
}

export interface CatalogProviderAdapter {
  readonly id: string;
  isConfigured(): boolean;
  lookupByBarcode(barcode: string): Promise<ExternalCatalogLookupResult>;
}

export class Gs1DataKartAdapter implements CatalogProviderAdapter {
  readonly id = "GS1_DATAKART";

  isConfigured(): boolean {
    return Boolean(
      process.env.GS1_DATAKART_API_KEY?.trim() &&
        process.env.GS1_DATAKART_BASE_URL?.trim()
    );
  }

  async lookupByBarcode(barcode: string): Promise<ExternalCatalogLookupResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        provider: "GS1_DATAKART",
        status: "NOT_CONFIGURED",
        message:
          "GS1 DataKart external integration is pending (GS1_DATAKART_API_KEY and GS1_DATAKART_BASE_URL not configured). Using internal Universal Catalogue only.",
      };
    }

    const baseUrl = process.env.GS1_DATAKART_BASE_URL!.trim().replace(/\/+$/, "");
    const apiKey = process.env.GS1_DATAKART_API_KEY!.trim();
    const cleanBarcode = barcode.trim();
    if (!cleanBarcode) {
      return {
        configured: true,
        provider: "GS1_DATAKART",
        status: "NOT_FOUND",
        message: "Empty barcode.",
      };
    }

    try {
      const res = await fetch(
        `${baseUrl}/gtin/${encodeURIComponent(cleanBarcode)}`,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (res.status === 404) {
        return {
          configured: true,
          provider: "GS1_DATAKART",
          status: "NOT_FOUND",
          message: `GTIN ${cleanBarcode} not found in GS1 DataKart.`,
        };
      }
      if (!res.ok) {
        return {
          configured: true,
          provider: "GS1_DATAKART",
          status: "ERROR",
          message: `GS1 DataKart returned HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as Record<string, unknown>;
      return {
        configured: true,
        provider: "GS1_DATAKART",
        status: "FOUND",
        message: "Found in GS1 DataKart.",
        item: {
          name: String(data.productName || data.name || ""),
          brand: data.brandName ? String(data.brandName) : undefined,
          description: data.description ? String(data.description) : undefined,
          categoryName: data.category ? String(data.category) : "Other Products",
          barcode: cleanBarcode,
          packSize: data.netContent ? String(data.netContent) : undefined,
          unit: data.unit ? String(data.unit) : "item",
          mrp:
            typeof data.mrp === "number" && Number.isFinite(data.mrp)
              ? data.mrp
              : undefined,
          externalRefId: cleanBarcode,
        },
      };
    } catch (err) {
      return {
        configured: true,
        provider: "GS1_DATAKART",
        status: "ERROR",
        message:
          err instanceof Error
            ? `GS1 DataKart lookup failed: ${err.message}`
            : "GS1 DataKart lookup failed.",
      };
    }
  }
}

export const gs1DataKartAdapter = new Gs1DataKartAdapter();
