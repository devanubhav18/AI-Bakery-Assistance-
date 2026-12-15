import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInstagramConversation } from "@/lib/serializers";
import type {
  InstagramCategoryTag,
  InstagramConversationStatus,
} from "@/types/database";

const VALID_STATUSES: InstagramConversationStatus[] = [
  "OPEN",
  "INQUIRY",
  "ORDER_PENDING",
  "WAITING_FOR_OWNER",
  "RESOLVED",
  "ARCHIVED",
];

const VALID_TAGS: InstagramCategoryTag[] = [
  "GENERAL",
  "ORDER_INQUIRY",
  "CUSTOM_CAKE",
  "SUPPORT",
  "VIP",
];

export async function PATCH(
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
    status?: InstagramConversationStatus;
    categoryTag?: InstagramCategoryTag;
    internalNotes?: string;
    markRead?: boolean;
    aiPaused?: boolean;
    assignedUserId?: string | null;
    clearDraft?: boolean;
    pendingAiDraft?: string;
  };

  let nextAssignedUserId = existing.assignedUserId;
  if (body.assignedUserId !== undefined) {
    if (!body.assignedUserId) {
      nextAssignedUserId = null;
    } else {
      const membership = await prisma.userShopMembership.findUnique({
        where: {
          userId_shopId: {
            userId: body.assignedUserId,
            shopId,
          },
        },
      });
      if (!membership) {
        return Response.json(
          { error: "Assigned user does not belong to this bakery tenant." },
          { status: 400 }
        );
      }
      nextAssignedUserId = body.assignedUserId;
    }
  }

  const nextStatus =
    body.status && VALID_STATUSES.includes(body.status)
      ? body.status
      : existing.status;

  const nextTag =
    body.categoryTag && VALID_TAGS.includes(body.categoryTag)
      ? body.categoryTag
      : existing.categoryTag;

  const updated = await prisma.instagramConversation.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      categoryTag: nextTag,
      assignedUserId: nextAssignedUserId,
      aiPaused:
        typeof body.aiPaused === "boolean" ? body.aiPaused : existing.aiPaused,
      ...(body.clearDraft
        ? { pendingAiDraft: null, pendingAiDraftAt: null }
        : body.pendingAiDraft !== undefined
          ? {
              pendingAiDraft: body.pendingAiDraft.trim() || null,
              pendingAiDraftAt: body.pendingAiDraft.trim() ? new Date() : null,
            }
          : {}),
      internalNotes:
        body.internalNotes !== undefined
          ? body.internalNotes.trim() || null
          : existing.internalNotes,
      ...(body.markRead ? { unreadCount: 0 } : {}),
    },
    include: {
      customer: true,
      assignedUser: { select: { id: true, fullName: true } },
      messages: { orderBy: { sentAt: "asc" } },
    },
  });

  return Response.json({
    conversation: serializeInstagramConversation(updated),
  });
}
