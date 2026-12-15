import { formatCurrencyAscii, formatDateTimeIN } from "@/lib/currency";
import type { Invoice, Shop } from "@/types/database";

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/**
 * Generates a valid single-page PDF 1.4 invoice document in pure TypeScript.
 * No external dependencies required; triggers a genuine .pdf file download.
 */
export function buildInvoicePdfBlob(invoice: Invoice, shop: Shop): Blob {
  const lines: { text: string; size: number; bold?: boolean; gap?: number }[] = [
    { text: shop.name.toUpperCase(), size: 16, bold: true, gap: 22 },
    {
      text: [shop.address, shop.phone, shop.email].filter(Boolean).join(" | "),
      size: 9,
      gap: 14,
    },
    ...(shop.taxId
      ? [{ text: `GST / Tax ID: ${shop.taxId}`, size: 9, gap: 14 }]
      : []),
    {
      text: "--------------------------------------------------------------------------",
      size: 9,
      gap: 14,
    },
    {
      text: `INVOICE: ${invoice.invoiceNumber}      STATUS: ${invoice.status}`,
      size: 11,
      bold: true,
      gap: 16,
    },
    {
      text: `Date: ${formatDateTimeIN(invoice.createdAt, shop.timezone)}   Counter: ${invoice.counterName || "Front Register"}`,
      size: 9,
      gap: 14,
    },
    {
      text: `Customer: ${invoice.customerName || "Walk-in Customer"}${invoice.customerPhone ? ` (${invoice.customerPhone})` : ""}`,
      size: 9,
      gap: 14,
    },
    {
      text: `Payment Method: ${invoice.paymentMethod}${invoice.paymentReference ? ` (Ref: ${invoice.paymentReference})` : ""}`,
      size: 9,
      gap: 18,
    },
    {
      text: "ITEM                                      QTY      PRICE       TOTAL",
      size: 9,
      bold: true,
      gap: 14,
    },
    {
      text: "--------------------------------------------------------------------------",
      size: 9,
      gap: 12,
    },
  ];

  const items =
    invoice.items.length > 0
      ? invoice.items
      : [
          {
            title: invoice.title,
            quantity: 1,
            unitPrice: invoice.subtotal,
            lineTotal: invoice.subtotal,
          },
        ];

  for (const item of items) {
    const label = item.title.slice(0, 38).padEnd(40, " ");
    const qty = String(item.quantity).padStart(4, " ");
    const price = item.unitPrice.toFixed(2).padStart(10, " ");
    const total = item.lineTotal.toFixed(2).padStart(11, " ");
    lines.push({
      text: `${label}${qty}${price}${total}`,
      size: 9,
      gap: 14,
    });
  }

  lines.push({
    text: "--------------------------------------------------------------------------",
    size: 9,
    gap: 14,
  });
  lines.push({
    text: `Subtotal:                                         ${formatCurrencyAscii(invoice.subtotal, invoice.currency)}`,
    size: 10,
    gap: 14,
  });
  if (invoice.discountAmount > 0) {
    lines.push({
      text: `Discount:                                        -${formatCurrencyAscii(invoice.discountAmount, invoice.currency)}`,
      size: 10,
      gap: 14,
    });
  }
  lines.push(
    ...(invoice.cgstAmount || invoice.sgstAmount
      ? [
          {
            text: `CGST: ${formatCurrencyAscii(invoice.cgstAmount ?? 0, invoice.currency)}   SGST: ${formatCurrencyAscii(invoice.sgstAmount ?? 0, invoice.currency)}`,
            size: 9,
            gap: 13,
          },
        ]
      : invoice.igstAmount
        ? [
            {
              text: `IGST: ${formatCurrencyAscii(invoice.igstAmount, invoice.currency)}`,
              size: 9,
              gap: 13,
            },
          ]
        : [
            {
              text: `GST (${invoice.gstRate}%): ${formatCurrencyAscii(invoice.taxAmount, invoice.currency)}`,
              size: 10,
              gap: 14,
            },
          ]),
    {
      text: `GRAND TOTAL: ${formatCurrencyAscii(invoice.totalAmount, invoice.currency)}   Paid: ${formatCurrencyAscii(invoice.paidAmount ?? invoice.totalAmount, invoice.currency)}${invoice.balanceDue ? `   Due: ${formatCurrencyAscii(invoice.balanceDue, invoice.currency)}` : ""}`,
      size: 11,
      bold: true,
      gap: 18,
    },
    ...(invoice.payments && invoice.payments.length > 0
      ? invoice.payments.map((p) => ({
          text: `Payment: ${p.method} ${formatCurrencyAscii(p.amount, invoice.currency)} [${p.status}]${p.reference ? ` Ref:${p.reference}` : ""}`,
          size: 8,
          gap: 12,
        }))
      : []),
    ...(invoice.creditNoteNumber
      ? [
          {
            text: `CREDIT NOTE: ${invoice.creditNoteNumber}`,
            size: 9,
            bold: true,
            gap: 14,
          },
        ]
      : []),
    ...(invoice.refundReason
      ? [
          {
            text: `Refund / Cancel Note: ${invoice.refundReason}`,
            size: 9,
            gap: 14,
          },
        ]
      : []),
    {
      text:
        shop.invoiceFooterNote ||
        "Thank you for choosing our artisan bakery!",
      size: 9,
      gap: 14,
    }
  );

  let stream = "BT\n";
  let y = 760;
  for (const line of lines) {
    if (y < 48) break;
    const font = line.bold ? "/F2" : "/F1";
    stream += `${font} ${line.size} Tf 1 0 0 1 48 ${y} Tm (${escapePdfText(line.text)}) Tj\n`;
    y -= line.gap ?? 14;
  }
  stream += "ET\n";

  const encoder = new TextEncoder();
  const byteLen = (s: string) => encoder.encode(s).length;

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${byteLen(stream)} >>\nstream\n${stream}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(byteLen(pdf));
    pdf += obj;
  }

  const xrefOffset = byteLen(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new Blob([pdf], { type: "application/pdf" });
}
