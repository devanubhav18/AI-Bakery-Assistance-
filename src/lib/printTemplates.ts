import { formatCurrency, formatDateTimeIN } from "@/lib/currency";
import { DEFAULT_PRINT_TEMPLATES } from "@/lib/serializers";
import type {
  Invoice,
  Order,
  PrintTemplateOption,
  PrintTemplatesSettings,
  PrinterPaperSize,
  PrinterProfileView,
  Shop,
} from "@/types/database";

interface EscPosLine {
  text: string;
  bold?: boolean;
  double?: boolean;
  align?: "LEFT" | "CENTER" | "RIGHT";
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function toAsciiSafe(text: string): string {
  return text.replace(/₹/g, "Rs.").replace(/[^\x20-\x7E]/g, " ");
}

export function charWidthForPaper(paperSize: PrinterPaperSize): number {
  if (paperSize === "58MM") return 32;
  if (paperSize === "80MM") return 48;
  return 72;
}

/**
 * Word-wraps long lines strictly inside thermal paper column limits so product
 * names, flavors, or notes never truncate awkwardly on 58mm/80mm paper.
 */
export function wrapText(text: string, maxWidth: number): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (w.length > maxWidth) {
      if (cur) {
        lines.push(cur);
        cur = "";
      }
      for (let i = 0; i < w.length; i += maxWidth) {
        lines.push(w.slice(i, i + maxWidth));
      }
      continue;
    }
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length <= maxWidth) {
      cur = candidate;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function formatLeftRight(
  left: string,
  right: string,
  width: number
): string[] {
  const r = right.trim();
  const availLeft = Math.max(8, width - r.length - 1);
  const leftLines = wrapText(left, availLeft);
  if (leftLines.length === 0) return [r.padStart(width)];
  const out: string[] = [];
  for (let i = 0; i < leftLines.length; i++) {
    if (i === leftLines.length - 1) {
      const pad = Math.max(1, width - leftLines[i].length - r.length);
      out.push(`${leftLines[i]}${" ".repeat(pad)}${r}`);
    } else {
      out.push(leftLines[i]);
    }
  }
  return out;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function base64ToUint8(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function buildEscPosBuffer(lines: EscPosLine[], cut = true): Uint8Array {
  const chunks: number[] = [0x1b, 0x40]; // ESC @ initialize
  const enc = new TextEncoder();

  for (const line of lines) {
    const alignCode =
      line.align === "CENTER" ? 1 : line.align === "RIGHT" ? 2 : 0;
    chunks.push(0x1b, 0x61, alignCode); // ESC a n
    chunks.push(0x1b, 0x45, line.bold ? 1 : 0); // ESC E n
    chunks.push(0x1d, 0x21, line.double ? 0x11 : 0x00); // GS ! n
    const raw = toAsciiSafe(line.text) + "\n";
    for (const b of enc.encode(raw)) chunks.push(b);
  }

  chunks.push(0x1b, 0x61, 0x00, 0x1b, 0x45, 0x00, 0x1d, 0x21, 0x00);
  chunks.push(0x0a, 0x0a, 0x0a);
  if (cut) {
    chunks.push(0x1d, 0x56, 0x00); // GS V 0 full/partial cut
  }
  return new Uint8Array(chunks);
}

function getTemplate(
  shop: Shop,
  key: keyof PrintTemplatesSettings
): PrintTemplateOption {
  const all = shop.printTemplates || DEFAULT_PRINT_TEMPLATES;
  return all[key] || DEFAULT_PRINT_TEMPLATES[key];
}

function wrapThermalDocumentHtml(opts: {
  paperSize: PrinterPaperSize;
  shop: Shop;
  showLogo: boolean;
  headerHtml: string;
  bodyHtml: string;
  footerText?: string;
}): string {
  const maxWidth =
    opts.paperSize === "58MM"
      ? "58mm"
      : opts.paperSize === "80MM"
        ? "80mm"
        : "210mm";
  const fontFamily =
    opts.paperSize === "A4"
      ? "system-ui, -apple-system, Segoe UI, sans-serif"
      : "'Courier New', Courier, monospace";
  const fontSize =
    opts.paperSize === "58MM"
      ? "11px"
      : opts.paperSize === "80MM"
        ? "12px"
        : "13px";

  const logoBlock =
    opts.showLogo && opts.shop.logoUrl
      ? `<img src="${escapeHtml(opts.shop.logoUrl)}" alt="${escapeHtml(opts.shop.name)}" style="height:40px;width:40px;object-fit:cover;border-radius:6px;margin:0 auto 4px;display:block;" />`
      : "";

  return `<div style="width:${maxWidth};max-width:100%;margin:0 auto;padding:${opts.paperSize === "A4" ? "16px" : "8px"};font-family:${fontFamily};font-size:${fontSize};line-height:1.35;color:#111;background:#fff;box-sizing:border-box;word-break:break-word;">
    <div style="text-align:center;border-bottom:1px dashed #999;padding-bottom:6px;margin-bottom:6px;">
      ${logoBlock}
      <div style="font-weight:700;font-size:${opts.paperSize === "A4" ? "18px" : "14px"};">${escapeHtml(opts.shop.name)}</div>
      ${opts.headerHtml}
    </div>
    ${opts.bodyHtml}
    ${opts.footerText ? `<div style="margin-top:8px;border-top:1px dashed #999;padding-top:6px;text-align:center;font-size:10px;">${escapeHtml(opts.footerText)}</div>` : ""}
  </div>`;
}

export function buildReceiptPrintPayload(opts: {
  invoice: Invoice;
  shop: Shop;
  paperSize: PrinterPaperSize;
  isReprint?: boolean;
}): { title: string; html: string; escPosBase64: string; escPosText: string } {
  const { invoice, shop, paperSize, isReprint } = opts;
  const tmplKey: keyof PrintTemplatesSettings =
    paperSize === "58MM"
      ? "RECEIPT_58MM"
      : paperSize === "80MM"
        ? "RECEIPT_80MM"
        : "INVOICE_A4";
  const cfg = getTemplate(shop, tmplKey);
  const w = charWidthForPaper(paperSize);
  const sep = "-".repeat(w);
  const cur = invoice.currency || shop.currency || "INR";

  const escLines: EscPosLine[] = [
    { text: shop.name.toUpperCase(), bold: true, double: true, align: "CENTER" },
  ];
  if (cfg.showContact && shop.address) {
    for (const l of wrapText(shop.address, w)) {
      escLines.push({ text: l, align: "CENTER" });
    }
  }
  if (cfg.showContact && shop.phone) {
    escLines.push({ text: `Ph: ${shop.phone}`, align: "CENTER" });
  }
  if (cfg.showTaxId && shop.taxId) {
    escLines.push({ text: `GSTIN: ${shop.taxId}`, align: "CENTER" });
  }
  if (isReprint) {
    escLines.push({ text: "*** REPRINT COPY ***", bold: true, align: "CENTER" });
  }
  escLines.push({ text: sep });
  escLines.push({ text: `Inv: ${invoice.invoiceNumber}`, bold: true });
  escLines.push({ text: `Date: ${formatDateTimeIN(invoice.createdAt, shop.timezone)}` });
  if (invoice.counterName) escLines.push({ text: `Counter: ${invoice.counterName}` });
  if (invoice.cashierName) escLines.push({ text: `Cashier: ${invoice.cashierName}` });
  escLines.push({
    text: `Customer: ${invoice.customerName || "Walk-in Customer"}`,
  });
  if (invoice.customerPhone) escLines.push({ text: `Phone: ${invoice.customerPhone}` });
  escLines.push({ text: sep });

  const itemRowsHtml: string[] = [];
  const items =
    invoice.items.length > 0
      ? invoice.items
      : [
          {
            id: "sum",
            title: invoice.title,
            quantity: 1,
            unitPrice: invoice.subtotal,
            lineTotal: invoice.subtotal,
            weight: undefined,
            notes: undefined,
          },
        ];

  for (const item of items) {
    const qtyRate = `${item.quantity}x${toAsciiSafe(formatCurrency(item.unitPrice, cur))}`;
    const lineTot = toAsciiSafe(formatCurrency(item.lineTotal, cur));
    for (const row of wrapText(item.title, w)) {
      escLines.push({ text: row, bold: true });
    }
    if (item.weight || item.notes) {
      const subNote = [item.weight, item.notes].filter(Boolean).join(" | ");
      for (const nl of wrapText(`  ${subNote}`, w)) {
        escLines.push({ text: nl });
      }
    }
    for (const lr of formatLeftRight(`  ${qtyRate}`, lineTot, w)) {
      escLines.push({ text: lr });
    }

    itemRowsHtml.push(`
      <div style="margin-bottom:4px;">
        <div style="font-weight:600;">${escapeHtml(item.title)}</div>
        ${item.weight || item.notes ? `<div style="font-size:10px;color:#444;">${escapeHtml([item.weight, item.notes].filter(Boolean).join(" · "))}</div>` : ""}
        <div style="display:flex;justify-content:space-between;">
          <span>${item.quantity} × ${escapeHtml(formatCurrency(item.unitPrice, cur))}</span>
          <span style="font-weight:600;">${escapeHtml(formatCurrency(item.lineTotal, cur))}</span>
        </div>
      </div>
    `);
  }

  escLines.push({ text: sep });
  for (const lr of formatLeftRight("Subtotal", toAsciiSafe(formatCurrency(invoice.subtotal, cur)), w)) {
    escLines.push({ text: lr });
  }
  if (cfg.showDiscount && invoice.discountAmount > 0) {
    for (const lr of formatLeftRight("Discount", `-${toAsciiSafe(formatCurrency(invoice.discountAmount, cur))}`, w)) {
      escLines.push({ text: lr });
    }
  }
  if (cfg.showGstBreakdown && invoice.taxAmount > 0) {
    if (invoice.cgstAmount || invoice.sgstAmount) {
      for (const lr of formatLeftRight(`CGST (${(invoice.gstRate / 2).toFixed(2)}%)`, toAsciiSafe(formatCurrency(invoice.cgstAmount ?? 0, cur)), w)) {
        escLines.push({ text: lr });
      }
      for (const lr of formatLeftRight(`SGST (${(invoice.gstRate / 2).toFixed(2)}%)`, toAsciiSafe(formatCurrency(invoice.sgstAmount ?? 0, cur)), w)) {
        escLines.push({ text: lr });
      }
    } else if (invoice.igstAmount) {
      for (const lr of formatLeftRight(`IGST (${invoice.gstRate}%)`, toAsciiSafe(formatCurrency(invoice.igstAmount, cur)), w)) {
        escLines.push({ text: lr });
      }
    }
  }
  for (const lr of formatLeftRight("GRAND TOTAL", toAsciiSafe(formatCurrency(invoice.totalAmount, cur)), w)) {
    escLines.push({ text: lr, bold: true });
  }
  if (cfg.showPaymentMethod) {
    escLines.push({
      text: `Paid (${invoice.paymentMethod}): ${toAsciiSafe(formatCurrency(invoice.paidAmount ?? invoice.totalAmount, cur))} [${invoice.status}]`,
    });
    if ((invoice.balanceDue ?? 0) > 0) {
      escLines.push({
        text: `Balance Due: ${toAsciiSafe(formatCurrency(invoice.balanceDue ?? 0, cur))}`,
        bold: true,
      });
    }
  }
  if (invoice.creditNoteNumber) {
    escLines.push({ text: `CREDIT NOTE: ${invoice.creditNoteNumber}`, bold: true });
  }
  const footer =
    cfg.footerMessage ||
    shop.invoiceFooterNote ||
    "Thank you for choosing our bakery!";
  escLines.push({ text: sep });
  for (const fl of wrapText(footer, w)) {
    escLines.push({ text: fl, align: "CENTER" });
  }

  const headerHtml = [
    cfg.showContact && shop.address ? `<div>${escapeHtml(shop.address)}</div>` : "",
    cfg.showContact && shop.phone ? `<div>Ph: ${escapeHtml(shop.phone)}</div>` : "",
    cfg.showTaxId && shop.taxId ? `<div>GSTIN: ${escapeHtml(shop.taxId)}</div>` : "",
    isReprint
      ? `<div style="margin-top:4px;font-weight:700;letter-spacing:1px;">*** REPRINT ***</div>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const taxHtml =
    cfg.showGstBreakdown && invoice.taxAmount > 0
      ? invoice.cgstAmount || invoice.sgstAmount
        ? `<div style="display:flex;justify-content:space-between;"><span>CGST (${(invoice.gstRate / 2).toFixed(2)}%)</span><span>${escapeHtml(formatCurrency(invoice.cgstAmount ?? 0, cur))}</span></div>
           <div style="display:flex;justify-content:space-between;"><span>SGST (${(invoice.gstRate / 2).toFixed(2)}%)</span><span>${escapeHtml(formatCurrency(invoice.sgstAmount ?? 0, cur))}</span></div>`
        : `<div style="display:flex;justify-content:space-between;"><span>IGST (${invoice.gstRate}%)</span><span>${escapeHtml(formatCurrency(invoice.igstAmount ?? invoice.taxAmount, cur))}</span></div>`
      : "";

  const bodyHtml = `
    <div style="margin-bottom:6px;">
      <div style="display:flex;justify-content:space-between;"><strong>${escapeHtml(invoice.invoiceNumber)}</strong><span>${escapeHtml(formatDateTimeIN(invoice.createdAt, shop.timezone))}</span></div>
      ${invoice.counterName ? `<div>Counter: ${escapeHtml(invoice.counterName)}</div>` : ""}
      ${invoice.cashierName ? `<div>Cashier: ${escapeHtml(invoice.cashierName)}</div>` : ""}
      <div>Customer: ${escapeHtml(invoice.customerName || "Walk-in Customer")}${invoice.customerPhone ? ` (${escapeHtml(invoice.customerPhone)})` : ""}</div>
    </div>
    <div style="border-top:1px dashed #999;border-bottom:1px dashed #999;padding:6px 0;margin-bottom:6px;">
      ${itemRowsHtml.join("")}
    </div>
    <div>
      <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>${escapeHtml(formatCurrency(invoice.subtotal, cur))}</span></div>
      ${cfg.showDiscount && invoice.discountAmount > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Discount</span><span>-${escapeHtml(formatCurrency(invoice.discountAmount, cur))}</span></div>` : ""}
      ${taxHtml}
      <div style="display:flex;justify-content:space-between;font-weight:700;font-size:1.1em;border-top:1px solid #333;margin-top:4px;padding-top:4px;">
        <span>GRAND TOTAL</span>
        <span>${escapeHtml(formatCurrency(invoice.totalAmount, cur))}</span>
      </div>
      ${
        cfg.showPaymentMethod
          ? `<div style="margin-top:4px;font-size:11px;">Payment: ${escapeHtml(invoice.paymentMethod)} · Status: ${escapeHtml(invoice.status)}</div>`
          : ""
      }
      ${invoice.creditNoteNumber ? `<div style="margin-top:4px;font-weight:700;">Credit Note: ${escapeHtml(invoice.creditNoteNumber)}</div>` : ""}
    </div>
  `;

  const escBytes = buildEscPosBuffer(escLines);
  return {
    title: `${isReprint ? "Reprint " : ""}${invoice.invoiceNumber} (${paperSize})`,
    html: wrapThermalDocumentHtml({
      paperSize,
      shop,
      showLogo: cfg.showLogo,
      headerHtml,
      bodyHtml,
      footerText: footer,
    }),
    escPosBase64: uint8ToBase64(escBytes),
    escPosText: escLines.map((l) => toAsciiSafe(l.text)).join("\n"),
  };
}

export interface KitchenTicketItemInput {
  title: string;
  quantity: number;
  flavor?: string;
  weight?: string;
  customNotes?: string;
  unitPrice?: number;
}

/**
 * Builds a clean Kitchen Order Ticket (KOT). Payment totals and customer payment
 * methods are NEVER included unless explicitly enabled in Shop template config.
 */
export function buildKitchenTicketPayload(opts: {
  shop: Shop;
  orderNumber: string;
  customerName: string;
  fulfillmentType?: string;
  scheduledFor?: string;
  specialInstructions?: string;
  source?: string;
  items: KitchenTicketItemInput[];
  paperSize: PrinterPaperSize;
  printerName?: string;
  isReprint?: boolean;
}): { title: string; html: string; escPosBase64: string; escPosText: string } {
  const { shop, paperSize } = opts;
  const cfg = getTemplate(shop, "KITCHEN_TICKET");
  const w = charWidthForPaper(paperSize === "A4" ? "80MM" : paperSize);
  const sep = "=".repeat(w);
  const thinSep = "-".repeat(w);
  const nowStr = formatDateTimeIN(new Date().toISOString(), shop.timezone);

  const escLines: EscPosLine[] = [
    { text: "KITCHEN ORDER TICKET", bold: true, double: true, align: "CENTER" },
  ];
  if (opts.isReprint) {
    escLines.push({ text: "*** REPRINT KOT ***", bold: true, align: "CENTER" });
  }
  escLines.push({ text: sep });
  escLines.push({ text: `Order: ${opts.orderNumber}`, bold: true });
  escLines.push({ text: `Printed: ${nowStr}` });
  if (opts.printerName) escLines.push({ text: `Station: ${opts.printerName}` });
  escLines.push({ text: `Customer: ${opts.customerName || "Walk-in"}` });
  if (opts.fulfillmentType) escLines.push({ text: `Mode: ${opts.fulfillmentType}` });
  if (opts.scheduledFor) {
    escLines.push({ text: `DUE: ${opts.scheduledFor}`, bold: true });
  }
  if (opts.source) escLines.push({ text: `Source: ${opts.source}` });
  escLines.push({ text: thinSep });

  const itemHtml: string[] = [];
  for (const item of opts.items) {
    const qtyPrefix = `${item.quantity} x `;
    for (const line of wrapText(`${qtyPrefix}${item.title}`, w)) {
      escLines.push({ text: line, bold: true });
    }
    if (item.flavor) {
      for (const fl of wrapText(`  Flavor: ${item.flavor}`, w)) {
        escLines.push({ text: fl });
      }
    }
    if (item.weight) {
      for (const wl of wrapText(`  Weight: ${item.weight}`, w)) {
        escLines.push({ text: wl });
      }
    }
    if (item.customNotes) {
      for (const nl of wrapText(`  Note: ${item.customNotes}`, w)) {
        escLines.push({ text: nl, bold: true });
      }
    }

    itemHtml.push(`
      <div style="border-bottom:1px dotted #ccc;padding:4px 0;">
        <div style="font-weight:700;font-size:1.05em;">${item.quantity} × ${escapeHtml(item.title)}</div>
        ${item.flavor ? `<div style="margin-left:10px;">Flavor: ${escapeHtml(item.flavor)}</div>` : ""}
        ${item.weight ? `<div style="margin-left:10px;">Weight: ${escapeHtml(item.weight)}</div>` : ""}
        ${item.customNotes ? `<div style="margin-left:10px;font-weight:700;">Note: ${escapeHtml(item.customNotes)}</div>` : ""}
        ${
          cfg.showPricesOnKitchenTicket && item.unitPrice
            ? `<div style="margin-left:10px;font-size:10px;">Rate: ${escapeHtml(formatCurrency(item.unitPrice, shop.currency))}</div>`
            : ""
        }
      </div>
    `);
  }

  if (opts.specialInstructions?.trim()) {
    escLines.push({ text: thinSep });
    escLines.push({ text: "SPECIAL INSTRUCTIONS:", bold: true });
    for (const sl of wrapText(opts.specialInstructions, w)) {
      escLines.push({ text: sl });
    }
  }
  escLines.push({ text: sep });
  if (cfg.footerMessage) {
    for (const fl of wrapText(cfg.footerMessage, w)) {
      escLines.push({ text: fl, align: "CENTER" });
    }
  }

  const bodyHtml = `
    <div style="margin-bottom:6px;">
      <div style="font-size:1.15em;font-weight:700;">KOT · ${escapeHtml(opts.orderNumber)}</div>
      <div>Time: ${escapeHtml(nowStr)}</div>
      <div>Customer: <strong>${escapeHtml(opts.customerName || "Walk-in")}</strong></div>
      ${opts.fulfillmentType ? `<div>Fulfillment: <strong>${escapeHtml(opts.fulfillmentType)}</strong></div>` : ""}
      ${opts.scheduledFor ? `<div style="font-weight:700;background:#f3f3f3;padding:2px 4px;margin-top:2px;">Required By: ${escapeHtml(opts.scheduledFor)}</div>` : ""}
      ${opts.source ? `<div>Source: ${escapeHtml(opts.source)}</div>` : ""}
    </div>
    <div style="border-top:2px solid #111;border-bottom:2px solid #111;padding:4px 0;">
      ${itemHtml.join("")}
    </div>
    ${
      opts.specialInstructions?.trim()
        ? `<div style="margin-top:6px;padding:4px;border:1px solid #333;"><strong>Instructions:</strong> ${escapeHtml(opts.specialInstructions)}</div>`
        : ""
    }
  `;

  const escBytes = buildEscPosBuffer(escLines);
  return {
    title: `KOT ${opts.orderNumber}`,
    html: wrapThermalDocumentHtml({
      paperSize: paperSize === "A4" ? "80MM" : paperSize,
      shop,
      showLogo: cfg.showLogo,
      headerHtml: `<div style="font-weight:700;">KITCHEN ORDER TICKET${opts.isReprint ? " (REPRINT)" : ""}</div>`,
      bodyHtml,
      footerText: cfg.footerMessage,
    }),
    escPosBase64: uint8ToBase64(escBytes),
    escPosText: escLines.map((l) => toAsciiSafe(l.text)).join("\n"),
  };
}

export function buildPackingSlipPayload(opts: {
  shop: Shop;
  refNumber: string;
  customerName: string;
  customerPhone?: string;
  fulfillmentType?: string;
  deliveryAddress?: string;
  scheduledFor?: string;
  specialInstructions?: string;
  items: KitchenTicketItemInput[];
  paperSize: PrinterPaperSize;
}): { title: string; html: string; escPosBase64: string; escPosText: string } {
  const { shop, paperSize } = opts;
  const cfg = getTemplate(shop, "PACKING_SLIP");
  const w = charWidthForPaper(paperSize);
  const sep = "-".repeat(w);

  const escLines: EscPosLine[] = [
    { text: shop.name.toUpperCase(), bold: true, align: "CENTER" },
    { text: "PACKING & DISPATCH SLIP", bold: true, align: "CENTER" },
    { text: sep },
    { text: `Ref: ${opts.refNumber}`, bold: true },
    { text: `Customer: ${opts.customerName || "Walk-in"}` },
  ];
  if (opts.customerPhone) escLines.push({ text: `Phone: ${opts.customerPhone}` });
  if (opts.fulfillmentType) escLines.push({ text: `Mode: ${opts.fulfillmentType}` });
  if (opts.scheduledFor) escLines.push({ text: `Slot: ${opts.scheduledFor}`, bold: true });
  if (opts.deliveryAddress) {
    for (const al of wrapText(`Addr: ${opts.deliveryAddress}`, w)) {
      escLines.push({ text: al });
    }
  }
  escLines.push({ text: sep });

  const itemsHtml: string[] = [];
  for (const it of opts.items) {
    for (const pl of wrapText(`[ ] ${it.quantity} x ${it.title}${it.weight ? ` (${it.weight})` : ""}`, w)) {
      escLines.push({ text: pl, bold: true });
    }
    if (it.customNotes) {
      for (const nl of wrapText(`    Note: ${it.customNotes}`, w)) {
        escLines.push({ text: nl });
      }
    }
    itemsHtml.push(`
      <div style="border-bottom:1px dotted #ccc;padding:4px 0;">
        <div><strong>☐ ${it.quantity} × ${escapeHtml(it.title)}</strong>${it.weight ? ` (${escapeHtml(it.weight)})` : ""}</div>
        ${it.customNotes ? `<div style="margin-left:16px;font-size:10px;">Note: ${escapeHtml(it.customNotes)}</div>` : ""}
      </div>
    `);
  }

  if (cfg.footerMessage) {
    escLines.push({ text: sep });
    for (const fl of wrapText(cfg.footerMessage, w)) escLines.push({ text: fl, align: "CENTER" });
  }

  const bodyHtml = `
    <div style="margin-bottom:6px;">
      <div style="font-weight:700;">PACKING SLIP · ${escapeHtml(opts.refNumber)}</div>
      <div>Customer: ${escapeHtml(opts.customerName || "Walk-in")}${opts.customerPhone ? ` · ${escapeHtml(opts.customerPhone)}` : ""}</div>
      ${opts.fulfillmentType ? `<div>Mode: ${escapeHtml(opts.fulfillmentType)}${opts.scheduledFor ? ` · ${escapeHtml(opts.scheduledFor)}` : ""}</div>` : ""}
      ${opts.deliveryAddress ? `<div>Address: ${escapeHtml(opts.deliveryAddress)}</div>` : ""}
    </div>
    <div style="border-top:1px dashed #666;border-bottom:1px dashed #666;padding:4px 0;">
      ${itemsHtml.join("")}
    </div>
    ${
      opts.specialInstructions?.trim()
        ? `<div style="margin-top:6px;"><strong>Packing Note:</strong> ${escapeHtml(opts.specialInstructions)}</div>`
        : ""
    }
  `;

  const escBytes = buildEscPosBuffer(escLines);
  return {
    title: `Packing Slip ${opts.refNumber}`,
    html: wrapThermalDocumentHtml({
      paperSize,
      shop,
      showLogo: cfg.showLogo,
      headerHtml: `<div>PACKING & DISPATCH SLIP</div>`,
      bodyHtml,
      footerText: cfg.footerMessage,
    }),
    escPosBase64: uint8ToBase64(escBytes),
    escPosText: escLines.map((l) => toAsciiSafe(l.text)).join("\n"),
  };
}

export function buildTestPagePayload(opts: {
  shop: Shop;
  printer: Pick<PrinterProfileView, "name" | "printerRole" | "connectionType" | "paperSize">;
}): { title: string; html: string; escPosBase64: string; escPosText: string } {
  const w = charWidthForPaper(opts.printer.paperSize);
  const ruler = "1234567890".repeat(Math.ceil(w / 10)).slice(0, w);
  const nowStr = formatDateTimeIN(new Date().toISOString(), opts.shop.timezone);
  const escLines: EscPosLine[] = [
    { text: opts.shop.name.toUpperCase(), bold: true, double: true, align: "CENTER" },
    { text: "PRINTER TEST PAGE", bold: true, align: "CENTER" },
    { text: "-".repeat(w) },
    { text: `Printer: ${opts.printer.name}` },
    { text: `Role: ${opts.printer.printerRole}` },
    { text: `Conn: ${opts.printer.connectionType}` },
    { text: `Width: ${opts.printer.paperSize} (${w} cols)` },
    { text: `Time: ${nowStr}` },
    { text: "-".repeat(w) },
    { text: ruler },
    { text: "Alignment OK if ruler fits 1 line", align: "CENTER" },
  ];
  const escBytes = buildEscPosBuffer(escLines);
  const html = wrapThermalDocumentHtml({
    paperSize: opts.printer.paperSize,
    shop: opts.shop,
    showLogo: true,
    headerHtml: `<div>PRINTER TEST PAGE</div>`,
    bodyHtml: `
      <div><strong>Printer:</strong> ${escapeHtml(opts.printer.name)}</div>
      <div><strong>Role:</strong> ${escapeHtml(opts.printer.printerRole)}</div>
      <div><strong>Connection:</strong> ${escapeHtml(opts.printer.connectionType)}</div>
      <div><strong>Paper Width:</strong> ${escapeHtml(opts.printer.paperSize)} (${w} chars)</div>
      <div><strong>Timestamp:</strong> ${escapeHtml(nowStr)}</div>
      <div style="margin-top:6px;border-top:1px dashed #666;padding-top:4px;font-family:monospace;font-size:10px;">
        ${escapeHtml(ruler)}
      </div>
    `,
    footerText: "Alignment & thermal width verification test print.",
  });
  return {
    title: `Test Print · ${opts.printer.name}`,
    html,
    escPosBase64: uint8ToBase64(escBytes),
    escPosText: escLines.map((l) => toAsciiSafe(l.text)).join("\n"),
  };
}

export function resolvePrinterForDocument(opts: {
  printers: PrinterProfileView[];
  routes: {
    id: string;
    printerId: string;
    documentType: "INVOICE_RECEIPT" | "KITCHEN_TICKET" | "PACKING_SLIP";
    orderSource: string;
    categoryId?: string;
    priority: number;
    copies: number;
    isActive: boolean;
  }[];
  documentType: "INVOICE_RECEIPT" | "KITCHEN_TICKET" | "PACKING_SLIP";
  orderSource?: string;
  categoryIds?: string[];
  explicitPrinterId?: string;
}): { printer: PrinterProfileView | null; copies: number } {
  const activePrinters = opts.printers.filter((p) => p.isActive);
  if (opts.explicitPrinterId) {
    const picked = activePrinters.find((p) => p.id === opts.explicitPrinterId);
    if (picked) return { printer: picked, copies: Math.max(1, picked.copies || 1) };
  }

  const catSet = new Set(opts.categoryIds || []);
  const matchingRoutes = opts.routes
    .filter((r) => r.isActive && r.documentType === opts.documentType)
    .filter((r) => r.orderSource === "ALL" || r.orderSource === opts.orderSource)
    .filter((r) => !r.categoryId || catSet.has(r.categoryId))
    .sort((a, b) => {
      // More specific category & source rules outrank generic rules cleanly
      const aSpec = (a.categoryId ? 10 : 0) + (a.orderSource !== "ALL" ? 5 : 0);
      const bSpec = (b.categoryId ? 10 : 0) + (b.orderSource !== "ALL" ? 5 : 0);
      if (bSpec !== aSpec) return bSpec - aSpec;
      return a.priority - b.priority;
    });

  for (const r of matchingRoutes) {
    const p = activePrinters.find((pr) => pr.id === r.printerId);
    if (p) return { printer: p, copies: Math.max(1, r.copies || p.copies || 1) };
  }

  // Fallback by semantic printer role before generic default
  const preferredRole =
    opts.documentType === "KITCHEN_TICKET"
      ? "KITCHEN"
      : opts.documentType === "PACKING_SLIP"
        ? "PACKING"
        : "COUNTER";

  const roleMatch = activePrinters.find((p) => p.printerRole === preferredRole);
  if (roleMatch) return { printer: roleMatch, copies: Math.max(1, roleMatch.copies || 1) };

  const defPrinter = activePrinters.find((p) => p.isDefault) || activePrinters[0] || null;
  return { printer: defPrinter, copies: Math.max(1, defPrinter?.copies || 1) };
}

export function extractOrderItemsForTicket(order: Order) {
  return order.items.map((it) => ({
    title: it.title,
    quantity: it.quantity,
    customNotes: it.customNotes,
    unitPrice: it.unitPrice,
  }));
}
