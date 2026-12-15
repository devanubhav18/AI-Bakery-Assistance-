import { requireApiSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { serializeInstagramComment } from "@/lib/serializers";
import {
  replyToInstagramCommentPublic,
  sendInstagramCommentPrivateReply,
} from "@/lib/services/instagram";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession(["OWNER", "MANAGER", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await params;
  const shopId = auth.session.activeShopId;

  const body = (await request.json()) as {
    mode?: "PUBLIC" | "PRIVATE";
    text?: string;
  };
  const mode = body.mode === "PRIVATE" ? "PRIVATE" : "PUBLIC";
  const text = body.text?.trim();
  if (!text) {
    return Response.json(
      { error: "Reply text is required." },
      { status: 400 }
    );
  }

  const existing = await prisma.instagramComment.findFirst({
    where: { id, shopId },
  });
  if (!existing) {
    return Response.json(
      { error: "Instagram comment not found in this bakery." },
      { status: 404 }
    );
  }

  const result =
    mode === "PRIVATE"
      ? await sendInstagramCommentPrivateReply({
          shopId,
          commentDbId: existing.id,
          text,
        })
      : await replyToInstagramCommentPublic({
          shopId,
          commentDbId: existing.id,
          text,
        });

  if (!result.ok) {
    const status = /already sent|older than 7 days/i.test(result.error || "")
      ? 400
      : 502;
    return Response.json({ ok: false, error: result.error }, { status });
  }

  const updated = await prisma.instagramComment.findUnique({
    where: { id: existing.id },
  });

  return Response.json({
    ok: true,
    comment: updated ? serializeInstagramComment(updated) : null,
  });
}
