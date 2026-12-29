import type { DiscountKind, GstTaxType } from "@/types/database";

export interface PosLineInput {
  productId?: string;
  variantId?: string;
  variantName?: string;
  title: string;
  description?: string;
  weight?: string;
  notes?: string;
  isCustomCake?: boolean;
  quantity: number;
  unitPrice: number;
  catalogPrice?: number;
  unitCostSnapshot?: number;
  itemDiscountAmount?: number;
  itemGstRate?: number;
}

export interface ComputedPosLine extends PosLineInput {
  grossLineTotal: number;
  itemDiscount: number;
  netBeforeBillDiscount: number;
  gstRateApplied: number;
  lineTaxAmount: number;
  lineTotal: number;
}

export interface PosCalculationResult {
  lines: ComputedPosLine[];
  grossSubtotal: number;
  itemDiscountsTotal: number;
  billDiscountAmount: number;
  totalDiscountAmount: number;
  discountPercentOfGross: number;
  taxableAmount: number;
  effectiveGstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  grandTotal: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Deterministic Indian GST + Discount calculator shared by backend POS API & frontend POS register.
 * Supports:
 * - GST enabled vs disabled (non-GST bakeries)
 * - Tax-Exclusive vs Tax-Inclusive pricing
 * - CGST + SGST (50/50 split) vs IGST
 * - Item-level & Bill-level Fixed / Percent / Coupon discounts
 * - Item-level GST rate overrides when specified
 */
export function calculatePosTotals(params: {
  items: PosLineInput[];
  gstEnabled: boolean;
  taxType: GstTaxType;
  taxInclusive: boolean;
  defaultGstRate: number;
  discountType: DiscountKind;
  discountValue: number;
}): PosCalculationResult {
  const effectiveDefaultRate =
    params.gstEnabled && params.taxType !== "NONE"
      ? Math.max(0, Number(params.defaultGstRate) || 0)
      : 0;

  let grossSubtotal = 0;
  let itemDiscountsTotal = 0;

  const staged = params.items.map((raw) => {
    const qty = Math.max(1, Math.round(Number(raw.quantity) || 1));
    const unitPrice = Math.max(0, Number(raw.unitPrice) || 0);
    const grossLine = round2(qty * unitPrice);
    const itemDisc = Math.min(
      grossLine,
      Math.max(0, Number(raw.itemDiscountAmount) || 0)
    );
    const netLine = round2(grossLine - itemDisc);
    const lineRate =
      params.gstEnabled && params.taxType !== "NONE"
        ? Math.max(
            0,
            raw.itemGstRate !== undefined && Number.isFinite(raw.itemGstRate)
              ? Number(raw.itemGstRate)
              : effectiveDefaultRate
          )
        : 0;

    grossSubtotal += grossLine;
    itemDiscountsTotal += itemDisc;
    return {
      ...raw,
      quantity: qty,
      unitPrice,
      grossLineTotal: grossLine,
      itemDiscount: round2(itemDisc),
      netBeforeBillDiscount: netLine,
      gstRateApplied: lineRate,
    };
  });

  grossSubtotal = round2(grossSubtotal);
  itemDiscountsTotal = round2(itemDiscountsTotal);
  const netAfterItemDiscounts = round2(
    Math.max(0, grossSubtotal - itemDiscountsTotal)
  );

  let billDiscountAmount = 0;
  const rawDiscVal = Math.max(0, Number(params.discountValue) || 0);
  if (params.discountType === "PERCENT") {
    billDiscountAmount = round2(
      Math.min(100, rawDiscVal) * 0.01 * netAfterItemDiscounts
    );
  } else {
    billDiscountAmount = round2(rawDiscVal);
  }
  billDiscountAmount = Math.min(netAfterItemDiscounts, billDiscountAmount);

  // Allocate bill discount proportionally across lines so item-level GST rates stay exact
  let totalTaxable = 0;
  let totalTax = 0;
  let grandTotalAccumulator = 0;

  const lines: ComputedPosLine[] = staged.map((line) => {
    const share =
      netAfterItemDiscounts > 0
        ? (line.netBeforeBillDiscount / netAfterItemDiscounts) * billDiscountAmount
        : 0;
    const discountedAmount = Math.max(0, line.netBeforeBillDiscount - share);
    const rate = line.gstRateApplied;

    let taxable = discountedAmount;
    let tax = 0;
    let finalLine = discountedAmount;

    if (rate > 0) {
      if (params.taxInclusive) {
        taxable = discountedAmount / (1 + rate / 100);
        tax = discountedAmount - taxable;
        finalLine = discountedAmount;
      } else {
        taxable = discountedAmount;
        tax = discountedAmount * (rate / 100);
        finalLine = discountedAmount + tax;
      }
    }

    const rTaxable = round2(taxable);
    const rTax = round2(tax);
    const rFinal = round2(finalLine);

    totalTaxable += rTaxable;
    totalTax += rTax;
    grandTotalAccumulator += rFinal;

    return {
      ...line,
      lineTaxAmount: rTax,
      lineTotal: rFinal,
    };
  });

  totalTaxable = round2(totalTaxable);
  totalTax = round2(totalTax);
  const grandTotal = round2(grandTotalAccumulator);

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (params.gstEnabled && totalTax > 0) {
    if (params.taxType === "IGST") {
      igstAmount = totalTax;
    } else if (params.taxType === "CGST_SGST") {
      cgstAmount = round2(totalTax / 2);
      sgstAmount = round2(totalTax - cgstAmount);
    }
  }

  const totalDiscountAmount = round2(itemDiscountsTotal + billDiscountAmount);
  const discountPercentOfGross =
    grossSubtotal > 0 ? round2((totalDiscountAmount / grossSubtotal) * 100) : 0;

  return {
    lines,
    grossSubtotal,
    itemDiscountsTotal,
    billDiscountAmount,
    totalDiscountAmount,
    discountPercentOfGross,
    taxableAmount: totalTaxable,
    effectiveGstRate:
      totalTaxable > 0 ? round2((totalTax / totalTaxable) * 100) : effectiveDefaultRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    taxAmount: totalTax,
    grandTotal,
  };
}
