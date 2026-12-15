import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInstagramComment } from "@/lib/serializers";
import { syncInstagramComments } from "@/lib/services/instagram";

export async function POST() {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const result = await syncInstagramComments(shopId);

  const comments = await prisma.instagramComment.findMany({
    where: { shopId },
    orderBy: { timestamp: "desc" },
  });

  if (!result.ok) {
    return Response.json(
      {
        ok: false,
        error: result.error,
        comments: comments.map(serializeInstagramComment),
      },
      { status: 502 }
    );
  }

  return Response.json({
    ok: true,
    commentsSynced: result.commentsSynced,
    comments: comments.map(serializeInstagramComment),
  });
}
