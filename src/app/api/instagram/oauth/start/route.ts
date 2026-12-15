import { requireApiSession } from "@/lib/auth";
import { buildInstagramAuthorizeUrl } from "@/lib/services/instagram";
import type { InstagramOAuthProvider } from "@/types/database";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  let provider: InstagramOAuthProvider = "INSTAGRAM_LOGIN";
  try {
    const body = (await request.json()) as {
      provider?: InstagramOAuthProvider;
    };
    if (body.provider === "FACEBOOK_LOGIN") {
      provider = "FACEBOOK_LOGIN";
    }
  } catch {
    // default INSTAGRAM_LOGIN
  }

  const built = buildInstagramAuthorizeUrl({
    shopId: auth.session.activeShopId,
    userId: auth.session.userId,
    provider,
  });

  if (!built.url) {
    return Response.json(
      {
        error: built.error,
        missingVars: built.missingVars,
      },
      { status: 503 }
    );
  }

  return Response.json({ url: built.url, provider });
}
