import crypto from "node:crypto";
import { requireApiSession } from "@/lib/auth";
import { signHmacState } from "@/lib/crypto";
import { normalizeWebsiteOrigin } from "@/lib/services/website-sync";

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const clientId = process.env.SHOPIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    return Response.json(
      {
        error:
          "Shopify OAuth app credentials (SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET) are not configured in .env. Alternatively, paste your store's Shopify Admin API Access Token (shpat_...) directly.",
        missingVars: [
          ...(!clientId ? ["SHOPIFY_CLIENT_ID"] : []),
          ...(!clientSecret ? ["SHOPIFY_CLIENT_SECRET"] : []),
        ],
      },
      { status: 503 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    siteUrl?: string;
  };
  let origin: string;
  try {
    origin = normalizeWebsiteOrigin(body.siteUrl || "", "SHOPIFY");
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "A valid Shopify store domain is required (e.g. yourbakery.myshopify.com).",
      },
      { status: 400 }
    );
  }

  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const redirectUri = `${appUrl}/api/website/shopify/oauth/callback`;
  const state = signHmacState({
    shopId: auth.session.activeShopId,
    userId: auth.session.userId,
    siteUrl: origin,
    nonce: crypto.randomBytes(12).toString("hex"),
    exp: Math.floor(Date.now() / 1000) + 900,
  });

  const authUrl = new URL(`${origin}/admin/oauth/authorize`);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set(
    "scope",
    "read_products,read_orders,read_inventory"
  );
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);

  return Response.json({ url: authUrl.toString() });
}
