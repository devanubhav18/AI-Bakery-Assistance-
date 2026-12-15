import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeConversation } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const conversations = await prisma.whatsAppConversation.findMany({
    where: { shopId: auth.session.activeShopId },
    include: {
      customer: true,
      messages: { orderBy: { sentAt: "asc" } },
    },
    orderBy: { lastMessageAt: "desc" },
  });

  return Response.json({
    conversations: conversations.map(serializeConversation),
  });
}
