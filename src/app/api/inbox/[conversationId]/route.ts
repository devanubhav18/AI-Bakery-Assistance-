import { recordSecurityAudit } from "@/lib/audit";
import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeConversation } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { conversationId } = await params;
  const existing = await prisma.whatsAppConversation.findFirst({
    where: { id: conversationId, shopId: auth.session.activeShopId },
  });
  if (!existing) {
    return Response.json(
      { error: "Conversation not found." },
      { status: 404 }
    );
  }

  const body = (await request.json()) as {
    aiPaused?: boolean;
    assignedUserId?: string | null;
    status?: "OPEN" | "WAITING_FOR_OWNER" | "RESOLVED" | "ARCHIVED";
    markRead?: boolean;
    clearDraft?: boolean;
    pendingAiDraft?: string;
  };

  let nextAssignedId: string | null | undefined = undefined;
  if (body.assignedUserId !== undefined) {
    if (!body.assignedUserId) {
      nextAssignedId = null;
    } else {
      const validMember = await prisma.userShopMembership.findUnique({
        where: {
          userId_shopId: {
            userId: body.assignedUserId,
            shopId: auth.session.activeShopId,
          },
        },
      });
      if (!validMember) {
        return Response.json(
          { error: "Staff member does not belong to this bakery." },
          { status: 403 }
        );
      }
      nextAssignedId = body.assignedUserId;
    }
  }

  const updated = await prisma.whatsAppConversation.update({
    where: { id: existing.id },
    data: {
      aiPaused: body.aiPaused ?? existing.aiPaused,
      ...(nextAssignedId !== undefined ? { assignedUserId: nextAssignedId } : {}),
      status: body.status ?? existing.status,
      unreadCount: body.markRead ? 0 : existing.unreadCount,
      ...(body.clearDraft
        ? { pendingAiDraft: null, pendingAiDraftAt: null }
        : body.pendingAiDraft !== undefined
          ? {
              pendingAiDraft: body.pendingAiDraft.trim() || null,
              pendingAiDraftAt: body.pendingAiDraft.trim() ? new Date() : null,
            }
          : {}),
    },
    include: {
      customer: true,
      assignedUser: { select: { id: true, fullName: true } },
      messages: { orderBy: { sentAt: "asc" } },
    },
  });

  if (body.aiPaused !== undefined && body.aiPaused !== existing.aiPaused) {
    await recordSecurityAudit({
      shopId: auth.session.activeShopId,
      actorUserId: auth.session.userId,
      actorRole: auth.session.role,
      action: body.aiPaused ? "AI_PAUSED" : "AI_RESUMED",
      summary: `WhatsApp thread ${existing.id} AI ${body.aiPaused ? "paused" : "resumed"} by ${auth.session.role}.`,
    });
  }

  return Response.json({ conversation: serializeConversation(updated) });
}
