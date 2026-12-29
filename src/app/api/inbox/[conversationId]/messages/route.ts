import { recordSecurityAudit } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeConversation } from "@/lib/serializers";
import {
  sendWhatsAppImageMessage,
  sendWhatsAppTextMessage,
} from "@/lib/services/whatsapp";
import type { AiProductMediaAttachment } from "@/types/database";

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
    mediaItems?: { imageUrl: string; caption?: string }[];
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

  const mediaQueue: { imageUrl: string; caption: string }[] = [];
  if (Array.isArray(body.mediaItems)) {
    for (const m of body.mediaItems) {
      if (m.imageUrl?.trim()) {
        mediaQueue.push({
          imageUrl: m.imageUrl.trim(),
          caption: m.caption?.trim() || "",
        });
      }
    }
  } else if (body.approveAiDraft && conversation.pendingAiMediaJson) {
    try {
      const parsed = JSON.parse(
        conversation.pendingAiMediaJson
      ) as AiProductMediaAttachment[];
      if (Array.isArray(parsed)) {
        for (const m of parsed) {
          if (m.imageUrl?.trim()) {
            mediaQueue.push({
              imageUrl: m.imageUrl.trim(),
              caption: m.caption || m.name || "",
            });
          }
        }
      }
    } catch {
      // ignore malformed pending media json
    }
  }

  const sentMediaResults: {
    imageUrl: string;
    caption: string;
    waMessageId?: string;
  }[] = [];
  for (const media of mediaQueue.slice(0, 5)) {
    const imgRes = await sendWhatsAppImageMessage(
      conversation.customer.phone,
      media.imageUrl,
      media.caption,
      {
        shopId,
        conversationId: conversation.id,
        lastInboundAt: conversation.lastInboundAt,
        messageType: "FREE_FORM_REPLY",
      }
    );
    if (imgRes.sent) {
      sentMediaResults.push({
        imageUrl: media.imageUrl,
        caption: media.caption,
        waMessageId: imgRes.waMessageId,
      });
    }
  }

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
    for (const sentImg of sentMediaResults) {
      await tx.whatsAppMessage.create({
        data: {
          shopId,
          conversationId: conversation.id,
          waMessageId: sentImg.waMessageId ?? null,
          direction: "OUTBOUND",
          senderType,
          body: sentImg.caption,
          mediaUrl: sentImg.imageUrl,
          mediaType: "IMAGE",
          deliveryStatus: "SENT",
        },
      });
    }
    await tx.whatsAppConversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: new Date(),
        unreadCount: 0,
        ...(body.approveAiDraft
          ? {
              pendingAiDraft: null,
              pendingAiDraftAt: null,
              pendingAiMediaJson: null,
            }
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
