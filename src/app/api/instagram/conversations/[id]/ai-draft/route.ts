import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInstagramConversation } from "@/lib/serializers";
import { generateBakeryAiReply } from "@/lib/services/ai-assistant";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const shopId = auth.session.activeShopId;

  const conv = await prisma.instagramConversation.findFirst({
    where: { id, shopId },
    include: {
      messages: { orderBy: { sentAt: "asc" } },
    },
  });
  if (!conv) {
    return Response.json(
      { error: "Instagram conversation not found in this bakery." },
      { status: 404 }
    );
  }

  const lastCustomerMsg = [...conv.messages]
    .reverse()
    .find((m) => m.direction === "INBOUND");

  if (!lastCustomerMsg) {
    return Response.json(
      { error: "No customer inbound message found in this conversation yet." },
      { status: 400 }
    );
  }

  const aiRes = await generateBakeryAiReply({
    shopId,
    customerMessage: lastCustomerMsg.body,
    recentHistory: conv.messages.slice(-10).map((m) => ({
      senderType: m.senderType,
      body: m.body,
    })),
    channel: "INSTAGRAM",
    hasReferenceImage: lastCustomerMsg.mediaType === "IMAGE",
    referenceImageUrl: lastCustomerMsg.mediaUrl,
    customerId: conv.customerId ?? undefined,
    conversationId: conv.id,
    enforceMembership: true,
  });

  if (aiRes.entitled === false) {
    return Response.json(
      {
        entitled: false,
        error:
          aiRes.blockedReason ||
          aiRes.error ||
          "Active Pro or Enterprise membership entitlement required.",
      },
      { status: 403 }
    );
  }

  if (!aiRes.configured) {
    return Response.json(
      {
        configured: false,
        error: aiRes.error,
        missingVars: ["OPENAI_API_KEY"],
      },
      { status: 503 }
    );
  }

  if (aiRes.error || !aiRes.reply) {
    return Response.json(
      { error: aiRes.error || "Unable to generate AI draft." },
      { status: 502 }
    );
  }

  const updated = await prisma.instagramConversation.update({
    where: { id: conv.id },
    data: {
      pendingAiDraft: aiRes.reply,
      pendingAiDraftAt: new Date(),
      ...(aiRes.customCakeIntentDetected
        ? { categoryTag: "CUSTOM_CAKE", status: "WAITING_FOR_OWNER" }
        : {}),
    },
    include: {
      customer: true,
      assignedUser: { select: { id: true, fullName: true } },
      messages: { orderBy: { sentAt: "asc" } },
    },
  });

  return Response.json({
    configured: true,
    draft: aiRes.reply,
    customCakeIntentDetected: aiRes.customCakeIntentDetected,
    conversation: serializeInstagramConversation(updated),
  });
}
