import { recordSecurityAudit } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInstagramConversation } from "@/lib/serializers";
import { sendInstagramMessage } from "@/lib/services/instagram";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const shopId = auth.session.activeShopId;

  const existing = await prisma.instagramConversation.findFirst({
    where: { id, shopId },
  });
  if (!existing) {
    return Response.json(
      { error: "Instagram conversation not found in this bakery." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    body?: string;
    useHumanAgentTag?: boolean;
    approveAiDraft?: boolean;
  };
  const text = body.body?.trim();
  if (!text) {
    return Response.json(
      { error: "Message text is required." },
      { status: 400 }
    );
  }

  // Strictly dispatch via official Meta API & enforce messaging window; never fake success on error.
  const sendResult = await sendInstagramMessage({
    shopId,
    recipientIgId: existing.participantIgId,
    text,
    lastInboundAt: existing.lastInboundAt,
    isAiAutoReply: false,
    useHumanAgentTag: Boolean(body.useHumanAgentTag),
  });

  if (!sendResult.ok) {
    return Response.json(
      {
        sent: false,
        error: sendResult.error || "Meta Instagram DM dispatch failed.",
      },
      { status: 502 }
    );
  }

  const senderType = body.approveAiDraft
    ? ("AI_ASSISTANT" as const)
    : auth.session.role === "OWNER"
      ? ("OWNER" as const)
      : ("STAFF" as const);

  await prisma.instagramMessage.create({
    data: {
      shopId,
      conversationId: existing.id,
      igMessageId: sendResult.igMessageId ?? null,
      direction: "OUTBOUND",
      senderType,
      body: text,
      mediaType: "TEXT",
      deliveryStatus: "SENT",
      sentAt: new Date(),
    },
  });

  const updated = await prisma.instagramConversation.update({
    where: { id: existing.id },
    data: {
      unreadCount: 0,
      lastMessageAt: new Date(),
      ...(body.approveAiDraft
        ? { pendingAiDraft: null, pendingAiDraftAt: null }
        : { aiPaused: true }),
    },
    include: {
      customer: true,
      assignedUser: { select: { id: true, fullName: true } },
      messages: { orderBy: { sentAt: "asc" } },
    },
  });

  if (!body.approveAiDraft) {
    await recordSecurityAudit({
      shopId,
      actorUserId: auth.session.userId,
      actorRole: auth.session.role,
      action: "OWNER_TAKEOVER_REPLY",
      summary: `Manual Instagram reply sent by ${auth.session.role}; AI automatically paused on thread ${existing.id}.`,
    });
  }

  return Response.json({
    sent: true,
    conversation: serializeInstagramConversation(updated),
  });
}
