import { recordSecurityAudit } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeConversation } from "@/lib/serializers";
import { sendWhatsAppTextMessage } from "@/lib/services/whatsapp";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const { conversationId } = await params;

  const conversation = await prisma.whatsAppConversation.findFirst({
    where: { id: conversationId, shopId },
    include: { customer: true },
  });
  if (!conversation) {
    return Response.json(
      { error: "Conversation not found." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    body?: string;
    approveAiDraft?: boolean;
  };
  const text = body.body?.trim();
  if (!text) {
    return Response.json(
      { error: "Message text is required." },
      { status: 400 }
    );
  }

  const sendResult = await sendWhatsAppTextMessage(
    conversation.customer.phone,
    text,
    {
      shopId,
      conversationId: conversation.id,
      lastInboundAt: conversation.lastInboundAt,
      messageType: "FREE_FORM_REPLY",
    }
  );

  if (!sendResult.configured) {
    return Response.json(
      {
        error: sendResult.error,
        configured: false,
        missingVars: sendResult.missingVars,
      },
      { status: 503 }
    );
  }

  if (!sendResult.sent) {
    return Response.json(
      { error: sendResult.error || "Failed to send WhatsApp message." },
      { status: 502 }
    );
  }

  const senderType = body.approveAiDraft
    ? ("AI_ASSISTANT" as const)
    : auth.session.role === "OWNER"
      ? ("OWNER" as const)
      : ("STAFF" as const);

  await prisma.$transaction(async (tx) => {
    await tx.whatsAppMessage.create({
      data: {
        shopId,
        conversationId: conversation.id,
        waMessageId: sendResult.waMessageId ?? null,
        direction: "OUTBOUND",
        senderType,
        body: text,
        mediaType: "TEXT",
        deliveryStatus: "SENT",
      },
    });
    await tx.whatsAppConversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: new Date(),
        unreadCount: 0,
        ...(body.approveAiDraft
          ? { pendingAiDraft: null, pendingAiDraftAt: null }
          : { aiPaused: true }),
      },
    });
  });

  if (!body.approveAiDraft) {
    await recordSecurityAudit({
      shopId,
      actorUserId: auth.session.userId,
      actorRole: auth.session.role,
      action: "OWNER_TAKEOVER_REPLY",
      summary: `Manual WhatsApp reply sent by ${auth.session.role}; AI automatically paused on thread ${conversation.id}.`,
    });
  }

  const refreshed = await prisma.whatsAppConversation.findUniqueOrThrow({
    where: { id: conversation.id },
    include: {
      customer: true,
      assignedUser: { select: { id: true, fullName: true } },
      messages: { orderBy: { sentAt: "asc" } },
    },
  });

  return Response.json({ conversation: serializeConversation(refreshed) });
}
