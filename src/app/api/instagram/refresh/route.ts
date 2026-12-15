import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInstagramConnection } from "@/lib/serializers";
import { refreshInstagramLongLivedToken } from "@/lib/services/instagram";

export async function POST() {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const res = await refreshInstagramLongLivedToken(shopId);
  const conn = await prisma.instagramConnection.findUnique({ where: { shopId } });

  if (!res.ok) {
    return Response.json(
      {
        ok: false,
        error: res.error,
        connection: conn ? serializeInstagramConnection(conn) : null,
      },
      { status: 502 }
    );
  }

  return Response.json({
    ok: true,
    expiresAt: res.expiresAt,
    connection: conn ? serializeInstagramConnection(conn) : null,
  });
}
