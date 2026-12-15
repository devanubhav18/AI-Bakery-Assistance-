import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPlatformPolicy } from "@/lib/saasPlans";
import { serializeMembershipTransaction } from "@/lib/serializers";

function escapePdf(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildSaasSubscriptionPdf(opts: {
  companyName: string;
  companyAddress: string;
  companyGstin?: string;
  companyEmail: string;
  shopName: string;
  shopEmail: string;
  shopGstin?: string;
  tx: ReturnType<typeof serializeMembershipTransaction>;
}): Buffer {
  const { tx } = opts;
  const invNo = tx.invoiceNumber || `SAAS-${tx.id.slice(-8).toUpperCase()}`;
  const lines = [
    `${opts.companyName} — SAAS SUBSCRIPTION TAX INVOICE`,
    `${opts.companyAddress} | Billing: ${opts.companyEmail}${opts.companyGstin ? ` | GSTIN: ${opts.companyGstin}` : ""}`,
    "--------------------------------------------------------------------",
    `Invoice No: ${invNo}      Date: ${tx.createdAt.slice(0, 10)}`,
    `Billed To: ${opts.shopName} (${opts.shopEmail})${opts.shopGstin ? ` | GSTIN: ${opts.shopGstin}` : ""}`,
    `Plan: ${tx.planNameSnapshot || tx.planTier} (${tx.durationDays || 30} days)`,
    `Period: ${tx.periodStart ? tx.periodStart.slice(0, 10) : "-"} to ${tx.periodEnd ? tx.periodEnd.slice(0, 10) : "-"}`,
    "--------------------------------------------------------------------",
    `Plan Unit Price:     Rs. ${(tx.agreedUnitPrice ?? tx.amount).toFixed(2)}`,
    ...(tx.discountAmount
      ? [`Coupon (${tx.couponCode || "-"}):      -Rs. ${tx.discountAmount.toFixed(2)}`]
      : []),
    ...(tx.upgradeCreditInr
      ? [`Proration Credit:   -Rs. ${tx.upgradeCreditInr.toFixed(2)}`]
      : []),
    ...(tx.taxAmount ? [`GST Tax:             Rs. ${tx.taxAmount.toFixed(2)}`] : []),
    `TOTAL PAID (${tx.currency}):   Rs. ${tx.amount.toFixed(2)}`,
    `Status: ${tx.status} | Gateway: ${tx.gateway || tx.paymentMethod} | Ref: ${tx.providerReference || tx.id}`,
    ...(tx.status === "REFUNDED"
      ? [`Refunded Amount: Rs. ${(tx.refundAmount || 0).toFixed(2)} (${tx.refundReference || "-"})`]
      : []),
    "--------------------------------------------------------------------",
    "SaaS platform subscription invoice (separate from bakery POS cake invoices).",
  ];

  let stream = "BT\n";
  let y = 750;
  for (const line of lines) {
    stream += `/F1 10 Tf 1 0 0 1 40 ${y} Tm (${escapePdf(line.replace(/₹/g, "Rs."))}) Tj\n`;
    y -= 16;
  }
  stream += "ET\n";

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
  ];

  let out = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, "utf8"));
    out += obj;
  }
  const xrefOffset = Buffer.byteLength(out, "utf8");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(out, "utf8");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ txId: string }> }
) {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const { txId } = await params;
  const txRow = await prisma.membershipTransaction.findFirst({
    where: auth.session.isPlatformAdmin
      ? { id: txId }
      : { id: txId, shopId: auth.session.activeShopId },
    include: { shop: true },
  });

  if (!txRow) {
    return Response.json(
      { error: "Subscription invoice not found." },
      { status: 404 }
    );
  }

  const policy = await getPlatformPolicy();
  const serializedTx = serializeMembershipTransaction(txRow);
  const { searchParams } = new URL(request.url);

  if (searchParams.get("format") === "pdf") {
    const pdfBuf = buildSaasSubscriptionPdf({
      companyName: process.env.SAAS_COMPANY_NAME || policy.companyName,
      companyAddress: policy.companyAddress,
      companyGstin: process.env.SAAS_COMPANY_GSTIN || policy.companyGstin,
      companyEmail: policy.companyEmail,
      shopName: txRow.shop.name,
      shopEmail: txRow.shop.billingEmail || txRow.shop.email,
      shopGstin: txRow.shop.taxId ?? undefined,
      tx: serializedTx,
    });
    const invFile = serializedTx.invoiceNumber || `SAAS-${txRow.id}`;
    return new Response(new Uint8Array(pdfBuf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invFile}.pdf"`,
      },
    });
  }

  return Response.json({
    company: policy,
    bakery: {
      name: txRow.shop.name,
      email: txRow.shop.billingEmail || txRow.shop.email,
      address: txRow.shop.address,
      gstin: txRow.shop.taxId,
    },
    transaction: serializedTx,
  });
}
