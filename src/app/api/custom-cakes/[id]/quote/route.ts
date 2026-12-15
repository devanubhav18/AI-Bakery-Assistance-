import { recordSecurityAudit } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import { prisma } from "@/lib/prisma";
import { serializeCustomCake } from "@/lib/serializers";
import { sendWhatsAppTextMessage } from "@/lib/services/whatsapp";

/**
 * OWNER-ONLY Quotation Approval Endpoint.
 * Strict Business Rule: Only a user with role `OWNER` may approve and send
 * custom cake prices. AI and staff cannot approve or invent prices.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { id } = await params;

  const cakeRequest = await prisma.customCakeRequest.findFirst({
    where: { id, shopId },
    include: { customer: true, shop: true },
  });
  if (!cakeRequest) {
    return Response.json(
      { error: "Custom cake request not found." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    quotedPrice?: number;
    depositRequired?: number;
    ownerNotes?: string;
    notifyCustomer?: boolean;
  };

  const quotedPrice = Number(body.quotedPrice);
  const depositRequired = Number(body.depositRequired ?? 0);

  if (!Number.isFinite(quotedPrice) || quotedPrice <= 0) {
    return Response.json(
      { error: "Quoted price must be greater than 0." },
      { status: 400 }
    );
  }
  if (
    !Number.isFinite(depositRequired) ||
    depositRequired < 0 ||
    depositRequired > quotedPrice
  ) {
    return Response.json(
      { error: "Deposit must be between 0 and the quoted price." },
      { status: 400 }
    );
  }

  const now = new Date();
  let notificationResult: {
    attempted: boolean;
    sent: boolean;
    message?: string;
  } = { attempted: false, sent: false };

  let sentAt: Date | null = null;
  if (body.notifyCustomer !== false && cakeRequest.customer?.phone) {
    const currency = cakeRequest.shop.currency || DEFAULT_CURRENCY;
    const text = `Hello ${cakeRequest.customer.fullName}, the owner of ${cakeRequest.shop.name} has reviewed your custom cake request (${cakeRequest.requestNumber} - ${cakeRequest.occasion}). Official quotation: ${formatCurrency(quotedPrice, currency)} (Deposit: ${formatCurrency(depositRequired, currency)}).${body.ownerNotes ? ` Notes: ${body.ownerNotes}` : ""}`;
    const waRes = await sendWhatsAppTextMessage(cakeRequest.customer.phone, text, {
      shopId,
    });
    if (waRes.sent) {
      sentAt = now;
    }
    notificationResult = {
      attempted: true,
      sent: waRes.sent,
      message: waRes.sent
        ? "Quotation approved and sent via WhatsApp."
        : waRes.error || "Quotation saved as Owner Approved; WhatsApp not configured.",
    };
  }

  const updatedRequest = await prisma.$transaction(async (tx) => {
    await tx.quotation.create({
      data: {
        shopId,
        customCakeRequestId: cakeRequest.id,
        approvedByUserId: auth.session.userId,
        quotedPrice,
        depositRequired,
        ownerNotes: body.ownerNotes?.trim() || null,
        status: sentAt ? "SENT_TO_CUSTOMER" : "OWNER_APPROVED",
        ownerApprovedAt: now,
        sentToCustomerAt: sentAt,
      },
    });

    return tx.customCakeRequest.update({
      where: { id: cakeRequest.id },
      data: { status: "QUOTED" },
      include: {
        customer: true,
        quotations: { orderBy: { createdAt: "desc" } },
      },
    });
  });

  await recordSecurityAudit({
    shopId,
    actorUserId: auth.session.userId,
    actorRole: "OWNER",
    action: "CUSTOM_CAKE_QUOTED",
    summary: `Owner approved quote ${quotedPrice} for custom cake ${cakeRequest.requestNumber}.`,
  });

  return Response.json({
    customCake: serializeCustomCake(updatedRequest),
    notification: notificationResult,
  });
}
