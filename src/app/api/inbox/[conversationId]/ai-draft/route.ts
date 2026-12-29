import { requireApiSession } from "@/lib/auth";
import { checkBackendAiEntitlement } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { serializeConversation } from "@/lib/serializers";
import { generateBakeryAiReply } from "@/lib/services/ai-assistant";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { conversationId } = await params;
  const shopId = auth.session.activeShopId;

  const conv = await prisma.whatsAppConversation.findFirst({
    where: { id: conversationId, shopId },
    include: {
      customer: true,
      messages: { orderBy: { sentAt: "asc" } },
    },
  });
  if (!conv) {
    return Response.json(
      { error: "WhatsApp conversation not found in this bakery." },
      { status: 404 }
    );
  }

  const entitlement = await checkBackendAiEntitlement(shopId);
  if (!entitlement.entitledForAi) {
    return Response.json(
      {
        entitled: false,
        error:
          entitlement.reason ||
          "Active Pro or Enterprise membership entitlement is required.",
      },
      { status: 403 }
    );
  }

  const lastCustomerMsg = [...conv.messages]
    .reverse()
    .find((m) => m.direction === "INBOUND");
  if (!lastCustomerMsg) {
    return Response.json(
      { error: "No inbound customer WhatsApp message found yet." },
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
    channel: "WHATSAPP",
    hasReferenceImage: lastCustomerMsg.mediaType === "IMAGE",
    referenceImageUrl: lastCustomerMsg.mediaUrl,
    customerId: conv.customerId,
    conversationId: conv.id,
    enforceMembership: true,
  });

  if (!aiRes.configured) {
    return Response.json(
      {
        configured: false,
        error: aiRes.error,
        missingVars: [aiRes.providerUsed === "groq" ? "GROQ_API_KEY" : "OPENAI_API_KEY"],
      },
      { status: 503 }
    );
  }

  if (aiRes.error || !aiRes.reply) {
    return Response.json(
      { error: aiRes.error || "Unable to generate WhatsApp AI draft." },
      { status: 502 }
    );
  }

  const updated = await prisma.whatsAppConversation.update({
    where: { id: conv.id },
    data: {
      pendingAiDraft: aiRes.reply,
      pendingAiDraftAt: new Date(),
      pendingAiMediaJson:
        aiRes.mediaAttachments && aiRes.mediaAttachments.length > 0
          ? JSON.stringify(aiRes.mediaAttachments)
          : null,
      ...(aiRes.customCakeIntentDetected || aiRes.humanHandoverRequested
        ? { status: "WAITING_FOR_OWNER", aiPaused: true }
        : {}),
    },
    include: {
      customer: true,
      messages: { orderBy: { sentAt: "asc" } },
    },
  });

  return Response.json({
    configured: true,
    draft: aiRes.reply,
    mediaAttachments: aiRes.mediaAttachments ?? [],
    customCakeIntentDetected: aiRes.customCakeIntentDetected,
    conversation: serializeConversation(updated),
  });
}
