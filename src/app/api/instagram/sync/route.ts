import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  serializeInstagramConnection,
  serializeInstagramConversation,
} from "@/lib/serializers";
import { syncInstagramConversations } from "@/lib/services/instagram";

export async function POST() {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const syncResult = await syncInstagramConversations(shopId);

  const [connection, conversations] = await Promise.all([
    prisma.instagramConnection.findUnique({ where: { shopId } }),
    prisma.instagramConversation.findMany({
      where: { shopId },
      include: {
        customer: true,
        assignedUser: { select: { id: true, fullName: true } },
        messages: { orderBy: { sentAt: "asc" } },
      },
      orderBy: { lastMessageAt: "desc" },
    }),
  ]);

  if (!syncResult.ok) {
    return Response.json(
      {
        ok: false,
        error: syncResult.error,
        connection: connection ? serializeInstagramConnection(connection) : null,
        conversations: conversations.map(serializeInstagramConversation),
      },
      { status: 502 }
    );
  }

  return Response.json({
    ok: true,
    conversationsSynced: syncResult.conversationsSynced,
    connection: connection ? serializeInstagramConnection(connection) : null,
    conversations: conversations.map(serializeInstagramConversation),
  });
}
