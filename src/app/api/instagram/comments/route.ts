import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInstagramComment } from "@/lib/serializers";

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const comments = await prisma.instagramComment.findMany({
    where: { shopId },
    orderBy: { timestamp: "desc" },
  });

  return Response.json({
    comments: comments.map(serializeInstagramComment),
  });
}
