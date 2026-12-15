import { requireApiSession } from "@/lib/auth";
import { formatCurrency } from "@/lib/currency";
import { prisma } from "@/lib/prisma";
import {
  normalizeWhatsAppRecipient,
  sendWhatsAppTextMessage,
} from "@/lib/services/whatsapp";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;

  const invoice = await prisma.invoice.findFirst({
    where: { id, shopId },
    include: { shop: true, items: true },
  });
  if (!invoice) {
    return Response.json({ error: "Invoice not found." }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as { phone?: string };
  const targetPhone = body.phone?.trim() || invoice.customerPhone || "";

  if (!targetPhone) {
    return Response.json(
      { error: "Customer phone number is required to share invoice on WhatsApp." },
      { status: 400 }
    );
  }

  const itemsText =
    invoice.items.length > 0
      ? invoice.items
          .map(
            (it) =>
              `• ${it.quantity}x ${it.title} (${formatCurrency(it.lineTotal, invoice.currency)})`
          )
          .join("\n")
      : `• ${invoice.title} (${formatCurrency(invoice.subtotal, invoice.currency)})`;

  const message = [
    `*${invoice.shop.name}* — Invoice *${invoice.invoiceNumber}*`,
    `Status: ${invoice.status} (${invoice.paymentMethod})`,
    itemsText,
    `Subtotal: ${formatCurrency(invoice.subtotal, invoice.currency)}`,
    ...(invoice.discountAmount > 0
      ? [
          `Discount: -${formatCurrency(invoice.discountAmount, invoice.currency)}`,
        ]
      : []),
    `GST (${invoice.gstRate}%): ${formatCurrency(invoice.taxAmount, invoice.currency)}`,
    `*Total: ${formatCurrency(invoice.totalAmount, invoice.currency)}*`,
  ].join("\n");

  const waRes = await sendWhatsAppTextMessage(targetPhone, message);
  const waDigits = normalizeWhatsAppRecipient(targetPhone);
  const waMeUrl = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`
    : undefined;

  if (!waRes.configured) {
    return Response.json(
      {
        sent: false,
        configured: false,
        error: waRes.error,
        waMeUrl,
      },
      { status: 503 }
    );
  }

  if (!waRes.sent) {
    return Response.json(
      {
        sent: false,
        configured: true,
        error: waRes.error || "WhatsApp delivery failed.",
        waMeUrl,
      },
      { status: 502 }
    );
  }

  return Response.json({
    sent: true,
    configured: true,
    waMessageId: waRes.waMessageId,
    waMeUrl,
  });
}
