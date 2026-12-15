import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { verifyHmacState } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { completeInstagramOAuthCallback } from "@/lib/services/instagram";
import type { InstagramOAuthProvider } from "@/types/database";

type IgOAuthState = {
  shopId: string;
  userId: string;
  provider: InstagramOAuthProvider;
  nonce: string;
  exp: number;
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );

  const redirectWithError = (msg: string) => {
    const dest = new URL(appUrl);
    dest.searchParams.set("section", "instagram");
    dest.searchParams.set("ig_oauth", "error");
    dest.searchParams.set("ig_error", msg.slice(0, 300));
    return NextResponse.redirect(dest.toString());
  };

  const oauthError =
    searchParams.get("error_description") ||
    searchParams.get("error_reason") ||
    searchParams.get("error");
  if (oauthError) {
    return redirectWithError(`Meta OAuth declined or failed: ${oauthError}`);
  }

  const code = searchParams.get("code")?.trim();
  const stateToken = searchParams.get("state")?.trim();
  if (!code || !stateToken) {
    return redirectWithError(
      "Missing OAuth authorization code or state parameter."
    );
  }

  const state = verifyHmacState<IgOAuthState>(stateToken);
  if (
    !state ||
    !state.shopId ||
    !state.userId ||
    !state.exp ||
    state.exp < Math.floor(Date.now() / 1000)
  ) {
    return redirectWithError(
      "Instagram OAuth state signature is invalid or expired. Please start authorization again."
    );
  }

  const session = await getSession();
  if (session && session.userId !== state.userId) {
    return redirectWithError(
      "OAuth callback user mismatch. Sign in as the initiating bakery owner."
    );
  }

  const membership = await prisma.userShopMembership.findUnique({
    where: {
      userId_shopId: { userId: state.userId, shopId: state.shopId },
    },
  });
  if (!membership || membership.role !== "OWNER") {
    return redirectWithError(
      "Only an authorized OWNER can complete Instagram OAuth for this bakery."
    );
  }

  const result = await completeInstagramOAuthCallback({
    shopId: state.shopId,
    provider: state.provider || "INSTAGRAM_LOGIN",
    code,
  });

  if (!result.ok) {
    return redirectWithError(
      result.error || "Instagram OAuth token exchange failed."
    );
  }

  const dest = new URL(appUrl);
  dest.searchParams.set("section", "instagram");
  dest.searchParams.set("ig_oauth", "connected");
  return NextResponse.redirect(dest.toString());
}
