import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { encryptSecret, verifyHmacState } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";

type ShopifyOAuthState = {
  shopId: string;
  userId: string;
  siteUrl: string;
  nonce: string;
  exp: number;
};

function verifyShopifyQueryHmac(
  searchParams: URLSearchParams,
  clientSecret: string
): boolean {
  const providedHmac = searchParams.get("hmac");
  if (!providedHmac) return false;

  const entries: string[] = [];
  searchParams.forEach((value, key) => {
    if (key !== "hmac" && key !== "signature") {
      entries.push(`${key}=${value}`);
    }
  });
  entries.sort();
  const digest = crypto
    .createHmac("sha256", clientSecret)
    .update(entries.join("&"), "utf8")
    .digest("hex");

  const a = Buffer.from(providedHmac, "hex");
  const b = Buffer.from(digest, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const { searchParams } = url;
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );

  const redirectErr = (msg: string) => {
    const dest = new URL(appUrl);
    dest.searchParams.set("section", "website");
    dest.searchParams.set("shopify_oauth", "error");
    dest.searchParams.set("shopify_error", msg.slice(0, 280));
    return NextResponse.redirect(dest.toString());
  };

  const clientId = process.env.SHOPIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return redirectErr("Shopify OAuth app credentials are not configured.");
  }

  const code = searchParams.get("code")?.trim();
  const shopDomain = searchParams.get("shop")?.trim();
  const stateToken = searchParams.get("state")?.trim();

  if (!code || !shopDomain || !stateToken) {
    return redirectErr("Missing Shopify OAuth code, shop, or state.");
  }

  if (!verifyShopifyQueryHmac(searchParams, clientSecret)) {
    return redirectErr("Shopify OAuth HMAC signature verification failed.");
  }

  const state = verifyHmacState<ShopifyOAuthState>(stateToken);
  if (
    !state ||
    !state.shopId ||
    !state.userId ||
    !state.exp ||
    state.exp < Math.floor(Date.now() / 1000)
  ) {
    return redirectErr("Shopify OAuth state token is invalid or expired.");
  }

  const session = await getSession();
  if (session && session.userId !== state.userId) {
    return redirectErr("Shopify OAuth user mismatch.");
  }

  try {
    const tokenRes = await fetch(
      `https://${shopDomain}/admin/oauth/access_token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
        }),
        cache: "no-store",
      }
    );
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      return redirectErr(
        tokenData.error_description ||
          "Failed to exchange Shopify OAuth authorization code."
      );
    }

    const origin = `https://${shopDomain}`;
    await prisma.websiteIntegration.upsert({
      where: { shopId: state.shopId },
      update: {
        platform: "SHOPIFY",
        siteUrl: origin,
        accessTokenEnc: encryptSecret(tokenData.access_token),
        connectionVerified: false,
        lastSyncStatus: "NOT_TESTED",
        lastSyncError: null,
      },
      create: {
        shopId: state.shopId,
        platform: "SHOPIFY",
        siteUrl: origin,
        accessTokenEnc: encryptSecret(tokenData.access_token),
        connectionVerified: false,
        lastSyncStatus: "NOT_TESTED",
      },
    });

    const dest = new URL(appUrl);
    dest.searchParams.set("section", "website");
    dest.searchParams.set("shopify_oauth", "connected");
    return NextResponse.redirect(dest.toString());
  } catch (err) {
    return redirectErr(
      err instanceof Error ? err.message : "Shopify OAuth exchange error."
    );
  }
}
