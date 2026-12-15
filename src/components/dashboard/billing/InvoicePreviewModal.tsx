"use client";

import React, { useState } from "react";
import { Download, MessageCircle, Printer } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { formatCurrency, formatDateTimeIN } from "@/lib/currency";
import { buildInvoicePdfBlob } from "@/lib/invoicePdf";
import type { Invoice, Shop } from "@/types/database";

interface InvoicePreviewModalProps {
  invoice: Invoice | null;
  shop: Shop;
  onClose: () => void;
  onShareWhatsApp: (
    invoiceId: string,
    phone?: string
  ) => Promise<{
    sent: boolean;
    error?: string;
    waMeUrl?: string;
  }>;
  onDispatchPrint?: (
    invoice: Invoice,
    paperSize: "A4" | "80MM" | "58MM",
    isReprint: boolean
  ) => Promise<void>;
  onPrintKitchenTicket?: (invoice: Invoice) => Promise<void>;
  onPrintPackingSlip?: (invoice: Invoice) => Promise<void>;
}

export function InvoicePreviewModal({
  invoice,
  shop,
  onClose,
  onShareWhatsApp,
  onDispatchPrint,
  onPrintKitchenTicket,
  onPrintPackingSlip,
}: InvoicePreviewModalProps) {
  const [sharing, setSharing] = useState(false);
  const [layoutMode, setLayoutMode] = useState<"A4" | "80MM" | "58MM">("A4");
  const [shareStatus, setShareStatus] = useState<{
    text: string;
    waMeUrl?: string;
  } | null>(null);

  if (!invoice) return null;

  const handleDownloadPdf = () => {
    const blob = buildInvoicePdfBlob(invoice, shop);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invoice.invoiceNumber}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    if (onDispatchPrint) {
      void onDispatchPrint(invoice, layoutMode, true);
      return;
    }
    window.print();
  };

  const handleShare = async () => {
    setSharing(true);
    setShareStatus(null);
    const res = await onShareWhatsApp(invoice.id, invoice.customerPhone);
    setSharing(false);
    if (res.sent) {
      setShareStatus({
        text: "Invoice sent to customer via WhatsApp Cloud API.",
      });
    } else {
      setShareStatus({
        text: res.error || "WhatsApp Cloud API credentials not configured.",
        waMeUrl: res.waMeUrl,
      });
    }
  };

  const items =
    invoice.items.length > 0
      ? invoice.items
      : [
          {
            id: "summary",
            title: invoice.title,
            quantity: 1,
            unitPrice: invoice.subtotal,
            lineTotal: invoice.subtotal,
            weight: undefined as string | undefined,
            notes: undefined as string | undefined,
          },
        ];

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={`Invoice ${invoice.invoiceNumber}`}
      subtitle={`${shop.name} · ${new Date(invoice.createdAt).toLocaleString()}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-burgundy px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-burgundy-hover"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Reprint Invoice
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-burgundy"
            >
              <Download className="h-3.5 w-3.5 text-burgundy" />
              Download PDF
            </button>
            <button
              type="button"
              disabled={sharing}
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-emerald-600 disabled:opacity-60"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
              {sharing ? "Sending..." : "WhatsApp Share"}
            </button>
            {onPrintKitchenTicket && (
              <button
                type="button"
                onClick={() => void onPrintKitchenTicket(invoice)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-ink transition hover:border-burgundy"
              >
                <Printer className="h-3.5 w-3.5 text-burgundy" />
                Kitchen Ticket
              </button>
            )}
            {onPrintPackingSlip && (
              <button
                type="button"
                onClick={() => void onPrintPackingSlip(invoice)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-xs font-semibold text-ink transition hover:border-burgundy"
              >
                Packing Slip
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["A4", "80MM", "58MM"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setLayoutMode(fmt)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  layoutMode === fmt
                    ? "bg-burgundy text-white"
                    : "border border-border-subtle bg-canvas text-ink-muted hover:text-ink"
                }`}
              >
                {fmt === "A4" ? "A4 Invoice" : `${fmt} Thermal`}
              </button>
            ))}
            <Badge
              variant={
                invoice.status === "PAID"
                  ? "success"
                  : invoice.status === "REFUNDED" || invoice.status === "CANCELLED"
                    ? "danger"
                    : "gold"
              }
            >
              {invoice.status}
            </Badge>
          </div>
        </div>

        {shareStatus && (
          <div className="rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs text-ink print:hidden">
            <span>{shareStatus.text}</span>
            {shareStatus.waMeUrl && (
              <a
                href={shareStatus.waMeUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-2 font-semibold text-burgundy underline"
              >
                Open in WhatsApp Web →
              </a>
            )}
          </div>
        )}

        {/* Printable Invoice / Thermal Receipt Document */}
        <div
          id="printable-invoice"
          data-paper-size={layoutMode}
          className={`mx-auto rounded-2xl border border-border-subtle bg-white text-[#23181A] shadow-xs ${
            layoutMode === "58MM"
              ? "max-w-[260px] p-3 font-mono text-[11px]"
              : layoutMode === "80MM"
                ? "max-w-[340px] p-4 font-mono text-xs"
                : "w-full p-6"
          }`}
        >
          {/* Bakery Header + Logo */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E6DDD0] pb-4">
            <div className="flex items-center gap-3">
              {shop.logoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={shop.logoUrl}
                  alt={`${shop.name} logo`}
                  className="h-12 w-12 rounded-xl border border-[#DCE5EF] object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#172638] font-serif text-lg font-bold text-[#D9EEFF]">
                  {shop.name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
              )}
              <div>
                <h3 className="font-serif text-xl font-bold text-[#173B59]">
                  {shop.name}
                </h3>
                <p className="text-xs text-[#68798B]">
                  {[shop.address, shop.phone, shop.email]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {shop.taxId && (
                  <p className="text-[11px] font-medium text-[#68798B]">
                    GST / Tax ID: {shop.taxId}
                  </p>
                )}
              </div>
            </div>

            <div className="text-right text-xs">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#286C9F]">
                {layoutMode === "A4" ? "TAX INVOICE" : "POS RECEIPT"}
              </p>
              <p className="font-serif text-base font-bold text-[#253344]">
                {invoice.invoiceNumber}
              </p>
              <p className="text-[#68798B]">
                {formatDateTimeIN(invoice.createdAt, shop.timezone)}
              </p>
              {invoice.counterName && (
                <p className="text-[#68798B]">Counter: {invoice.counterName}</p>
              )}
              {invoice.cashierName && (
                <p className="text-[#68798B]">Cashier: {invoice.cashierName}</p>
              )}
              {invoice.orderSource && (
                <p className="text-[#68798B]">Source: {invoice.orderSource}</p>
              )}
            </div>
          </div>

          {/* Customer & Payment Info */}
          <div className="mt-4 grid gap-3 rounded-xl bg-[#F5F8FC] p-3.5 text-xs sm:grid-cols-2">
            <div>
              <p className="font-semibold uppercase tracking-wider text-[#68798B]">
                Billed To
              </p>
              <p className="mt-1 font-semibold text-[#253344]">
                {invoice.customerName || "Walk-in Customer"}
              </p>
              {invoice.customerPhone && (
                <p className="text-[#68798B]">{invoice.customerPhone}</p>
              )}
            </div>
            <div className="sm:text-right">
              <p className="font-semibold uppercase tracking-wider text-[#68798B]">
                Payment Details
              </p>
              <p className="mt-1 font-semibold text-[#253344]">
                {invoice.paymentMethod} · {invoice.status}
              </p>
              {invoice.paymentReference && (
                <p className="text-[#68798B]">Ref: {invoice.paymentReference}</p>
              )}
            </div>
          </div>

          {/* Line Items */}
          <table className="mt-4 w-full text-left text-xs">
            <thead className="border-b border-[#DCE5EF] text-[11px] uppercase text-[#68798B]">
              <tr>
                <th className="py-2 font-semibold">Product</th>
                <th className="py-2 text-right font-semibold">Qty</th>
                <th className="py-2 text-right font-semibold">Unit Price</th>
                <th className="py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF3F9]">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 font-medium text-[#253344]">
                    <div>{item.title}</div>
                    {(item.weight || item.notes) && (
                      <div className="text-[10px] text-[#68798B]">
                        {[item.weight, item.notes].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 text-right">{item.quantity}</td>
                  <td className="py-2.5 text-right">
                    {formatCurrency(item.unitPrice, invoice.currency, {
                      minimumFractionDigits: 2,
                    })}
                  </td>
                  <td className="py-2.5 text-right font-semibold">
                    {formatCurrency(item.lineTotal, invoice.currency, {
                      minimumFractionDigits: 2,
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="mt-4 space-y-1.5 border-t border-[#DCE5EF] pt-3 text-xs">
            <div className="flex justify-between text-[#68798B]">
              <span>Subtotal</span>
              <span>
                {formatCurrency(invoice.subtotal, invoice.currency, {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>
            {invoice.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span>
                  -{formatCurrency(invoice.discountAmount, invoice.currency, {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}
            {invoice.cgstAmount || invoice.sgstAmount ? (
              <>
                <div className="flex justify-between text-[#68798B]">
                  <span>CGST ({(invoice.gstRate / 2).toFixed(2)}%)</span>
                  <span>
                    {formatCurrency(invoice.cgstAmount ?? 0, invoice.currency, {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between text-[#68798B]">
                  <span>SGST ({(invoice.gstRate / 2).toFixed(2)}%)</span>
                  <span>
                    {formatCurrency(invoice.sgstAmount ?? 0, invoice.currency, {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </>
            ) : invoice.igstAmount ? (
              <div className="flex justify-between text-[#68798B]">
                <span>IGST ({invoice.gstRate}%)</span>
                <span>
                  {formatCurrency(invoice.igstAmount, invoice.currency, {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            ) : (
              <div className="flex justify-between text-[#68798B]">
                <span>GST ({invoice.gstRate}%)</span>
                <span>
                  {formatCurrency(invoice.taxAmount, invoice.currency, {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-[#DCE5EF] pt-2 font-serif text-base font-bold text-[#173B59]">
              <span>Grand Total</span>
              <span>
                {formatCurrency(invoice.totalAmount, invoice.currency, {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>
            <div className="flex justify-between text-[11px] font-semibold text-emerald-800">
              <span>Paid Amount</span>
              <span>
                {formatCurrency(
                  invoice.paidAmount ?? (invoice.status === "PAID" ? invoice.totalAmount : 0),
                  invoice.currency,
                  { minimumFractionDigits: 2 }
                )}
              </span>
            </div>
            {(invoice.balanceDue ?? 0) > 0 && (
              <div className="flex justify-between text-[11px] font-semibold text-rose-700">
                <span>Balance Due</span>
                <span>
                  {formatCurrency(invoice.balanceDue ?? 0, invoice.currency, {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}
          </div>

          {invoice.payments && invoice.payments.length > 0 && (
            <div className="mt-3 rounded-lg border border-[#DCE5EF] bg-[#F5F8FC] p-2.5 text-[11px]">
              <p className="font-semibold text-[#253344]">Payment Breakdown</p>
              {invoice.payments.map((p) => (
                <div key={p.id} className="flex justify-between text-[#68798B]">
                  <span>
                    {p.method} ({p.status}){p.reference ? ` · Ref: ${p.reference}` : ""}
                  </span>
                  <span>{formatCurrency(p.amount, invoice.currency)}</span>
                </div>
              ))}
            </div>
          )}

          {invoice.creditNoteNumber && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <strong>Credit Note Issued:</strong> {invoice.creditNoteNumber}
            </div>
          )}

          {invoice.refundReason && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <strong>Refund / Cancellation Reason:</strong>{" "}
              {invoice.refundReason}
            </div>
          )}

          <p className="mt-4 border-t border-[#DCE5EF] pt-3 text-center text-[11px] text-[#68798B]">
            {shop.invoiceFooterNote || "Thank you for choosing our bakery! Visit again."}
          </p>
        </div>
      </div>
    </Modal>
  );
}
