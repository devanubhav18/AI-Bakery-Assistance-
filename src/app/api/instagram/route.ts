import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  serializeInstagramComment,
  serializeInstagramConnection,
  serializeInstagramConversation,
} from "@/lib/serializers";
import {
  FACEBOOK_LOGIN_SCOPES,
  INSTAGRAM_LOGIN_SCOPES,
  getInstagramOAuthConfig,
  revokeAndDisconnectInstagram,
} from "@/lib/services/instagram";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const [connection, conversations, comments, memberships] = await Promise.all([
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
    prisma.instagramComment.findMany({
      where: { shopId },
      orderBy: { timestamp: "desc" },
    }),
    prisma.userShopMembership.findMany({
      where: { shopId },
      include: {
        user: { select: { id: true, fullName: true, isActive: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const igCfg = getInstagramOAuthConfig("INSTAGRAM_LOGIN");
  const fbCfg = getInstagramOAuthConfig("FACEBOOK_LOGIN");

  return Response.json({
    connection: connection ? serializeInstagramConnection(connection) : null,
    conversations: conversations.map(serializeInstagramConversation),
    comments: comments.map(serializeInstagramComment),
    teamMembers: memberships
      .filter((m) => m.user.isActive)
      .map((m) => ({
        id: m.user.id,
        fullName: m.user.fullName,
        role: m.role,
      })),
    metaSetup: {
      instagramLoginConfigured: igCfg.configured,
      facebookLoginConfigured: fbCfg.configured,
      redirectUri: igCfg.redirectUri,
      instagramLoginScopes: INSTAGRAM_LOGIN_SCOPES,
      facebookLoginScopes: FACEBOOK_LOGIN_SCOPES,
    },
  });
}

export async function DELETE() {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const result = await revokeAndDisconnectInstagram(shopId);

  return Response.json({
    disconnected: true,
    revokedRemotely: result.revokedRemotely,
  });
}
