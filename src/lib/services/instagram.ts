import crypto from "node:crypto";
import { decryptSecret, encryptSecret, signHmacState } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import type {
  InstagramConnectionStatus,
  InstagramMediaType,
  InstagramOAuthProvider,
} from "@/types/database";

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v21.0";
const DAY_MS = 24 * 60 * 60 * 1000;

export const INSTAGRAM_LOGIN_SCOPES = [
  "instagram_business_basic",
  "instagram_business_manage_messages",
  "instagram_business_manage_comments",
];

export const FACEBOOK_LOGIN_SCOPES = [
  "instagram_basic",
  "instagram_manage_messages",
  "instagram_manage_comments",
  "pages_show_list",
  "pages_manage_metadata",
  "pages_read_engagement",
];

export interface MetaApiErrorInfo {
  statusCategory: Extract<
    InstagramConnectionStatus,
    "TOKEN_EXPIRED" | "PERMISSION_MISSING" | "ERROR"
  >;
  code?: string;
  message: string;
}

export function getInstagramOAuthConfig(provider: InstagramOAuthProvider) {
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const redirectUri = `${appUrl}/api/instagram/oauth/callback`;

  if (provider === "FACEBOOK_LOGIN") {
    const appId = process.env.META_APP_ID?.trim() || "";
    const appSecret = process.env.META_APP_SECRET?.trim() || "";
    return {
      provider,
      configured: Boolean(appId && appSecret),
      missingVars: [
        ...(!appId ? ["META_APP_ID"] : []),
        ...(!appSecret ? ["META_APP_SECRET"] : []),
      ],
      appId,
      appSecret,
      redirectUri,
    };
  }

  const appId = process.env.META_INSTAGRAM_APP_ID?.trim() || "";
  const appSecret = process.env.META_INSTAGRAM_APP_SECRET?.trim() || "";
  return {
    provider: "INSTAGRAM_LOGIN" as const,
    configured: Boolean(appId && appSecret),
    missingVars: [
      ...(!appId ? ["META_INSTAGRAM_APP_ID"] : []),
      ...(!appSecret ? ["META_INSTAGRAM_APP_SECRET"] : []),
    ],
    appId,
    appSecret,
    redirectUri,
  };
}

export function buildInstagramAuthorizeUrl(params: {
  shopId: string;
  userId: string;
  provider: InstagramOAuthProvider;
}): { url?: string; error?: string; missingVars?: string[] } {
  const cfg = getInstagramOAuthConfig(params.provider);
  if (!cfg.configured) {
    return {
      error: `Meta OAuth credentials are missing (${cfg.missingVars.join(", ")}). Configure them in .env before connecting.`,
      missingVars: cfg.missingVars,
    };
  }

  const state = signHmacState({
    shopId: params.shopId,
    userId: params.userId,
    provider: params.provider,
    nonce: crypto.randomBytes(12).toString("hex"),
    exp: Math.floor(Date.now() / 1000) + 900,
  });

  if (params.provider === "FACEBOOK_LOGIN") {
    const query = new URLSearchParams({
      client_id: cfg.appId,
      redirect_uri: cfg.redirectUri,
      state,
      response_type: "code",
      scope: FACEBOOK_LOGIN_SCOPES.join(","),
    });
    return {
      url: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${query.toString()}`,
    };
  }

  const query = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    state,
    response_type: "code",
    scope: INSTAGRAM_LOGIN_SCOPES.join(","),
  });
  return {
    url: `https://api.instagram.com/oauth/authorize?${query.toString()}`,
  };
}

export function classifyMetaError(
  httpStatus: number,
  rawText: string
): MetaApiErrorInfo {
  let codeNum: number | undefined;
  let subcode: number | undefined;
  let type = "";
  let message = rawText.slice(0, 260);

  try {
    const parsed = JSON.parse(rawText) as {
      error?: {
        code?: number;
        error_subcode?: number;
        type?: string;
        message?: string;
      };
      error_message?: string;
    };
    if (parsed.error) {
      codeNum = parsed.error.code;
      subcode = parsed.error.error_subcode;
      type = parsed.error.type || "";
      message = parsed.error.message || message;
    } else if (parsed.error_message) {
      message = parsed.error_message;
    }
  } catch {
    // keep text slice
  }

  const codeStr = codeNum !== undefined ? String(codeNum) : String(httpStatus);

  if (
    codeNum === 190 ||
    type === "OAuthException" ||
    httpStatus === 401 ||
    subcode === 463 ||
    subcode === 467
  ) {
    return {
      statusCategory: "TOKEN_EXPIRED",
      code: codeStr,
      message: `Instagram OAuth token expired or invalid (${codeStr}): ${message}. Reconnect your Instagram account via Meta OAuth.`,
    };
  }

  if (
    codeNum === 10 ||
    codeNum === 200 ||
    codeNum === 299 ||
    codeNum === 3 ||
    httpStatus === 403 ||
    /permission|capability|app review|not authorized/i.test(message)
  ) {
    return {
      statusCategory: "PERMISSION_MISSING",
      code: codeStr,
      message: `Missing Meta permission or Advanced Access (${codeStr}): ${message}`,
    };
  }

  return {
    statusCategory: "ERROR",
    code: codeStr,
    message: message || `Meta Graph API error (HTTP ${httpStatus})`,
  };
}

/**
 * Validates Meta `X-Hub-Signature-256` against configured app secrets.
 * Rejects all payloads if no Meta App Secret is configured or signature mismatches.
 */
export function verifyInstagramWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): { valid: boolean; reason?: "MISSING_SECRET" | "INVALID_SIGNATURE" } {
  const secrets = [
    process.env.META_INSTAGRAM_APP_SECRET?.trim(),
    process.env.META_APP_SECRET?.trim(),
  ].filter((s): s is string => Boolean(s));

  if (secrets.length === 0) {
    return { valid: false, reason: "MISSING_SECRET" };
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }

  const provided = signatureHeader.slice("sha256=".length);
  const a = Buffer.from(provided, "hex");
  for (const secret of secrets) {
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody, "utf8")
      .digest("hex");
    const b = Buffer.from(expected, "hex");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { valid: true };
    }
  }
  return { valid: false, reason: "INVALID_SIGNATURE" };
}

function getGraphHostAndNode(conn: {
  oauthProvider: string;
  facebookPageId?: string | null;
  instagramUserId?: string | null;
}) {
  const isFb = conn.oauthProvider === "FACEBOOK_LOGIN";
  const host = isFb
    ? "https://graph.facebook.com"
    : "https://graph.instagram.com";
  const msgNode = isFb && conn.facebookPageId ? conn.facebookPageId : "me";
  const mediaNode =
    isFb && conn.instagramUserId
      ? conn.instagramUserId
      : isFb && conn.facebookPageId
        ? conn.facebookPageId
        : "me";
  return { isFb, host, msgNode, mediaNode };
}

async function resolveValidConnection(shopId: string): Promise<{
  ok: true;
  conn: NonNullable<
    Awaited<ReturnType<typeof prisma.instagramConnection.findUnique>>
  >;
  token: string;
} | { ok: false; error: string }> {
  const conn = await prisma.instagramConnection.findUnique({
    where: { shopId },
  });
  const token = decryptSecret(conn?.accessTokenEnc);

  if (!conn || !token) {
    return {
      ok: false,
      error:
        "Instagram account is not authorized yet. Connect via official Meta OAuth first.",
    };
  }

  if (conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() < Date.now()) {
    await prisma.instagramConnection.update({
      where: { shopId },
      data: {
        connectionStatus: "TOKEN_EXPIRED",
        lastError: "Access token expired. Re-authorize with Meta OAuth.",
        lastErrorCode: "190",
      },
    });
    return {
      ok: false,
      error: "Instagram access token expired. Re-authorize via Meta OAuth.",
    };
  }

  return { ok: true, conn, token };
}

/**
 * Links or creates an isolated tenant Customer record for an Instagram sender.
 */
export async function upsertInstagramCustomer(params: {
  shopId: string;
  senderIgId: string;
  username?: string | null;
  fullName?: string | null;
}): Promise<{ id: string; fullName: string }> {
  const existingByIg = await prisma.customer.findFirst({
    where: { shopId: params.shopId, instagramId: params.senderIgId },
  });
  if (existingByIg) {
    const normalizedHandle = params.username
      ? `@${params.username.replace(/^@/, "")}`
      : existingByIg.instagramHandle;
    const nextName =
      params.fullName?.trim() ||
      (params.username ? `@${params.username.replace(/^@/, "")}` : null);
    if (
      normalizedHandle !== existingByIg.instagramHandle ||
      (nextName && existingByIg.fullName.startsWith("Instagram "))
    ) {
      const updated = await prisma.customer.update({
        where: { id: existingByIg.id },
        data: {
          instagramHandle: normalizedHandle,
          ...(nextName && existingByIg.fullName.startsWith("Instagram ")
            ? { fullName: nextName }
            : {}),
        },
      });
      return { id: updated.id, fullName: updated.fullName };
    }
    return { id: existingByIg.id, fullName: existingByIg.fullName };
  }

  const syntheticPhone = `ig:${params.senderIgId}`;
  const displayName =
    params.fullName?.trim() ||
    (params.username
      ? `@${params.username.replace(/^@/, "")}`
      : `Instagram ${params.senderIgId.slice(-6)}`);

  const created = await prisma.customer.upsert({
    where: {
      shopId_phone: { shopId: params.shopId, phone: syntheticPhone },
    },
    update: {
      instagramId: params.senderIgId,
      instagramHandle: params.username
        ? `@${params.username.replace(/^@/, "")}`
        : undefined,
    },
    create: {
      shopId: params.shopId,
      fullName: displayName,
      phone: syntheticPhone,
      instagramId: params.senderIgId,
      instagramHandle: params.username
        ? `@${params.username.replace(/^@/, "")}`
        : null,
      notes: "Auto-created from Instagram messaging integration.",
    },
  });

  return { id: created.id, fullName: created.fullName };
}

export async function completeInstagramOAuthCallback(params: {
  shopId: string;
  provider: InstagramOAuthProvider;
  code: string;
}): Promise<{ ok: boolean; error?: string; username?: string }> {
  const cfg = getInstagramOAuthConfig(params.provider);
  if (!cfg.configured) {
    return {
      ok: false,
      error: `Missing Meta OAuth credentials: ${cfg.missingVars.join(", ")}`,
    };
  }

  if (params.provider === "INSTAGRAM_LOGIN") {
    const form = new URLSearchParams({
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      grant_type: "authorization_code",
      redirect_uri: cfg.redirectUri,
      code: params.code,
    });

    const tokenRes = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      cache: "no-store",
    });
    const tokenText = await tokenRes.text();
    if (!tokenRes.ok) {
      const info = classifyMetaError(tokenRes.status, tokenText);
      await persistIgError(params.shopId, params.provider, info);
      return { ok: false, error: info.message };
    }

    const shortData = JSON.parse(tokenText) as {
      access_token?: string;
      user_id?: string | number;
      permissions?: string[];
    };
    if (!shortData.access_token) {
      return { ok: false, error: "Meta did not return an Instagram access_token." };
    }

    let finalToken = shortData.access_token;
    let expiresInSec = 60 * 60 * 24 * 60;
    const llQuery = new URLSearchParams({
      grant_type: "ig_exchange_token",
      client_secret: cfg.appSecret,
      access_token: shortData.access_token,
    });
    const llRes = await fetch(
      `https://graph.instagram.com/access_token?${llQuery.toString()}`,
      { cache: "no-store" }
    );
    if (llRes.ok) {
      const llJson = (await llRes.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (llJson.access_token) finalToken = llJson.access_token;
      if (typeof llJson.expires_in === "number") {
        expiresInSec = llJson.expires_in;
      }
    }

    const meQuery = new URLSearchParams({
      fields: "id,user_id,username,name,account_type,profile_picture_url",
      access_token: finalToken,
    });
    const meRes = await fetch(
      `https://graph.instagram.com/${GRAPH_VERSION}/me?${meQuery.toString()}`,
      { cache: "no-store" }
    );
    const meText = await meRes.text();
    if (!meRes.ok) {
      const info = classifyMetaError(meRes.status, meText);
      await persistIgError(params.shopId, params.provider, info);
      return { ok: false, error: info.message };
    }

    const me = JSON.parse(meText) as {
      id?: string;
      user_id?: string;
      username?: string;
      account_type?: string;
      profile_picture_url?: string;
    };
    const igAccountId = String(me.user_id || me.id || shortData.user_id || "");
    if (!igAccountId) {
      return {
        ok: false,
        error: "Unable to resolve Instagram Professional account ID from Meta.",
      };
    }

    if (
      me.account_type &&
      !["BUSINESS", "MEDIA_CREATOR", "CREATOR"].includes(
        me.account_type.toUpperCase()
      )
    ) {
      const msg = `Account type "${me.account_type}" is not eligible. Switch your Instagram account to Business or Creator before connecting.`;
      await persistIgError(params.shopId, params.provider, {
        statusCategory: "PERMISSION_MISSING",
        code: "PERSONAL_ACCOUNT_UNSUPPORTED",
        message: msg,
      });
      return { ok: false, error: msg };
    }

    const conflict = await prisma.shop.findFirst({
      where: { instagramAccountId: igAccountId, id: { not: params.shopId } },
    });
    if (conflict) {
      const msg =
        "This Instagram Professional account is already connected to another bakery tenant.";
      await persistIgError(params.shopId, params.provider, {
        statusCategory: "ERROR",
        code: "TENANT_CONFLICT",
        message: msg,
      });
      return { ok: false, error: msg };
    }

    const expiresAt = new Date(Date.now() + expiresInSec * 1000);
    const scopes =
      Array.isArray(shortData.permissions) && shortData.permissions.length > 0
        ? shortData.permissions.join(",")
        : INSTAGRAM_LOGIN_SCOPES.join(",");

    await prisma.instagramConnection.upsert({
      where: { shopId: params.shopId },
      update: {
        oauthProvider: "INSTAGRAM_LOGIN",
        instagramUserId: igAccountId,
        instagramUsername: me.username ?? null,
        accountType: me.account_type ?? "BUSINESS",
        profilePicUrl: me.profile_picture_url ?? null,
        accessTokenEnc: encryptSecret(finalToken),
        tokenExpiresAt: expiresAt,
        grantedScopes: scopes,
        connectionStatus: "CONNECTED",
        lastError: null,
        lastErrorCode: null,
      },
      create: {
        shopId: params.shopId,
        oauthProvider: "INSTAGRAM_LOGIN",
        instagramUserId: igAccountId,
        instagramUsername: me.username ?? null,
        accountType: me.account_type ?? "BUSINESS",
        profilePicUrl: me.profile_picture_url ?? null,
        accessTokenEnc: encryptSecret(finalToken),
        tokenExpiresAt: expiresAt,
        grantedScopes: scopes,
        connectionStatus: "CONNECTED",
      },
    });

    await prisma.shop.update({
      where: { id: params.shopId },
      data: {
        instagramAccountId: igAccountId,
        instagramHandle: me.username ? `@${me.username}` : null,
        instagramConnected: true,
      },
    });

    return { ok: true, username: me.username };
  }

  // Path B: Facebook Login for Business
  const exchangeUrl = new URL(
    `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`
  );
  exchangeUrl.searchParams.set("client_id", cfg.appId);
  exchangeUrl.searchParams.set("redirect_uri", cfg.redirectUri);
  exchangeUrl.searchParams.set("client_secret", cfg.appSecret);
  exchangeUrl.searchParams.set("code", params.code);

  const tokenRes = await fetch(exchangeUrl.toString(), { cache: "no-store" });
  const tokenText = await tokenRes.text();
  if (!tokenRes.ok) {
    const info = classifyMetaError(tokenRes.status, tokenText);
    await persistIgError(params.shopId, params.provider, info);
    return { ok: false, error: info.message };
  }

  const fbShort = JSON.parse(tokenText) as { access_token?: string };
  if (!fbShort.access_token) {
    return { ok: false, error: "Meta did not return a Facebook access_token." };
  }

  let fbToken = fbShort.access_token;
  let expiresInSec = 60 * 60 * 24 * 60;
  const llUrl = new URL(
    `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`
  );
  llUrl.searchParams.set("grant_type", "fb_exchange_token");
  llUrl.searchParams.set("client_id", cfg.appId);
  llUrl.searchParams.set("client_secret", cfg.appSecret);
  llUrl.searchParams.set("fb_exchange_token", fbShort.access_token);
  const llRes = await fetch(llUrl.toString(), { cache: "no-store" });
  if (llRes.ok) {
    const llJson = (await llRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (llJson.access_token) fbToken = llJson.access_token;
    if (typeof llJson.expires_in === "number") expiresInSec = llJson.expires_in;
  }

  const pagesRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(fbToken)}`,
    { cache: "no-store" }
  );
  const pagesText = await pagesRes.text();
  if (!pagesRes.ok) {
    const info = classifyMetaError(pagesRes.status, pagesText);
    await persistIgError(params.shopId, params.provider, info);
    return { ok: false, error: info.message };
  }

  const pagesJson = JSON.parse(pagesText) as {
    data?: {
      id: string;
      name: string;
      access_token?: string;
      instagram_business_account?: {
        id: string;
        username?: string;
        profile_picture_url?: string;
      };
    }[];
  };

  const linkedPage = (pagesJson.data ?? []).find((p) =>
    Boolean(p.instagram_business_account?.id)
  );
  if (!linkedPage || !linkedPage.instagram_business_account) {
    const msg =
      "No Facebook Page with a linked Instagram Professional account was found for this login.";
    await persistIgError(params.shopId, "FACEBOOK_LOGIN", {
      statusCategory: "PERMISSION_MISSING",
      code: "NO_LINKED_IG",
      message: msg,
    });
    return { ok: false, error: msg };
  }

  const igAccountId = linkedPage.instagram_business_account.id;
  const igUsername = linkedPage.instagram_business_account.username;
  const pageAccessToken = linkedPage.access_token || fbToken;

  const conflict = await prisma.shop.findFirst({
    where: { instagramAccountId: igAccountId, id: { not: params.shopId } },
  });
  if (conflict) {
    const msg =
      "This Instagram Professional account is already connected to another bakery tenant.";
    await persistIgError(params.shopId, "FACEBOOK_LOGIN", {
      statusCategory: "ERROR",
      code: "TENANT_CONFLICT",
      message: msg,
    });
    return { ok: false, error: msg };
  }

  await prisma.instagramConnection.upsert({
    where: { shopId: params.shopId },
    update: {
      oauthProvider: "FACEBOOK_LOGIN",
      instagramUserId: igAccountId,
      instagramUsername: igUsername ?? null,
      accountType: "BUSINESS",
      profilePicUrl:
        linkedPage.instagram_business_account.profile_picture_url ?? null,
      facebookPageId: linkedPage.id,
      facebookPageName: linkedPage.name,
      accessTokenEnc: encryptSecret(pageAccessToken),
      tokenExpiresAt: new Date(Date.now() + expiresInSec * 1000),
      grantedScopes: FACEBOOK_LOGIN_SCOPES.join(","),
      connectionStatus: "CONNECTED",
      lastError: null,
      lastErrorCode: null,
    },
    create: {
      shopId: params.shopId,
      oauthProvider: "FACEBOOK_LOGIN",
      instagramUserId: igAccountId,
      instagramUsername: igUsername ?? null,
      accountType: "BUSINESS",
      profilePicUrl:
        linkedPage.instagram_business_account.profile_picture_url ?? null,
      facebookPageId: linkedPage.id,
      facebookPageName: linkedPage.name,
      accessTokenEnc: encryptSecret(pageAccessToken),
      tokenExpiresAt: new Date(Date.now() + expiresInSec * 1000),
      grantedScopes: FACEBOOK_LOGIN_SCOPES.join(","),
      connectionStatus: "CONNECTED",
    },
  });

  await prisma.shop.update({
    where: { id: params.shopId },
    data: {
      instagramAccountId: igAccountId,
      instagramHandle: igUsername ? `@${igUsername}` : null,
      instagramConnected: true,
    },
  });

  return { ok: true, username: igUsername };
}

/**
 * Refreshes a 60-day long-lived Instagram Login token via Meta's `ig_refresh_token` grant.
 */
export async function refreshInstagramLongLivedToken(shopId: string): Promise<{
  ok: boolean;
  expiresAt?: string;
  error?: string;
}> {
  const conn = await prisma.instagramConnection.findUnique({ where: { shopId } });
  const token = decryptSecret(conn?.accessTokenEnc);
  if (!conn || !token) {
    return { ok: false, error: "No authorized Instagram connection found." };
  }

  if (conn.oauthProvider !== "INSTAGRAM_LOGIN") {
    return {
      ok: false,
      error:
        "Facebook Page tokens cannot be refreshed via ig_refresh_token. Re-authorize via Facebook Login if expired.",
    };
  }

  const refreshUrl = new URL("https://graph.instagram.com/refresh_access_token");
  refreshUrl.searchParams.set("grant_type", "ig_refresh_token");
  refreshUrl.searchParams.set("access_token", token);

  let res: Response;
  try {
    res = await fetch(refreshUrl.toString(), {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Network error refreshing token.",
    };
  }

  const rawText = await res.text();
  if (!res.ok) {
    const info = classifyMetaError(res.status, rawText);
    await persistIgError(shopId, "INSTAGRAM_LOGIN", info);
    return { ok: false, error: info.message };
  }

  const json = JSON.parse(rawText) as {
    access_token?: string;
    expires_in?: number;
  };
  const nextToken = json.access_token || token;
  const expiresInSec =
    typeof json.expires_in === "number" ? json.expires_in : 60 * 60 * 24 * 60;
  const nextExpiry = new Date(Date.now() + expiresInSec * 1000);

  await prisma.instagramConnection.update({
    where: { shopId },
    data: {
      accessTokenEnc: encryptSecret(nextToken),
      tokenExpiresAt: nextExpiry,
      connectionStatus: "CONNECTED",
      lastError: null,
      lastErrorCode: null,
    },
  });

  return { ok: true, expiresAt: nextExpiry.toISOString() };
}

/**
 * Best-effort remote token revocation on Meta followed by strict tenant DB credential removal.
 */
export async function revokeAndDisconnectInstagram(
  shopId: string
): Promise<{ revokedRemotely: boolean }> {
  const conn = await prisma.instagramConnection.findUnique({ where: { shopId } });
  const token = decryptSecret(conn?.accessTokenEnc);
  let revokedRemotely = false;

  if (conn && token && conn.oauthProvider === "FACEBOOK_LOGIN") {
    try {
      const revokeRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/permissions?access_token=${encodeURIComponent(token)}`,
        { method: "DELETE", signal: AbortSignal.timeout(5000) }
      );
      revokedRemotely = revokeRes.ok;
    } catch {
      revokedRemotely = false;
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.instagramConnection.deleteMany({ where: { shopId } });
    await tx.shop.update({
      where: { id: shopId },
      data: {
        instagramAccountId: null,
        instagramHandle: null,
        instagramConnected: false,
      },
    });
  });

  return { revokedRemotely };
}

async function persistIgError(
  shopId: string,
  provider: InstagramOAuthProvider,
  info: MetaApiErrorInfo
) {
  await prisma.instagramConnection.upsert({
    where: { shopId },
    update: {
      connectionStatus: info.statusCategory,
      lastError: info.message,
      lastErrorCode: info.code ?? null,
    },
    create: {
      shopId,
      oauthProvider: provider,
      connectionStatus: info.statusCategory,
      lastError: info.message,
      lastErrorCode: info.code ?? null,
    },
  });
}

function extractGraphAttachment(att?: {
  mime_type?: string;
  image_data?: { url?: string };
  video_data?: { url?: string };
  file_url?: string;
}): { mediaUrl?: string; mediaType: InstagramMediaType } {
  if (!att) return { mediaType: "TEXT" };
  if (att.image_data?.url) {
    return { mediaUrl: att.image_data.url, mediaType: "IMAGE" };
  }
  if (att.video_data?.url) {
    return { mediaUrl: att.video_data.url, mediaType: "VIDEO" };
  }
  if (att.file_url) {
    const mime = (att.mime_type || "").toLowerCase();
    const mediaType: InstagramMediaType = mime.startsWith("image")
      ? "IMAGE"
      : mime.startsWith("video")
        ? "VIDEO"
        : mime.startsWith("audio")
          ? "AUDIO"
          : "OTHER";
    return { mediaUrl: att.file_url, mediaType };
  }
  return { mediaType: "OTHER" };
}

export async function syncInstagramConversations(shopId: string): Promise<{
  ok: boolean;
  conversationsSynced: number;
  error?: string;
}> {
  const resolved = await resolveValidConnection(shopId);
  if (!resolved.ok) {
    return { ok: false, conversationsSynced: 0, error: resolved.error };
  }
  const { conn, token } = resolved;
  const { host, msgNode } = getGraphHostAndNode(conn);

  const url = `${host}/${GRAPH_VERSION}/${msgNode}/conversations?platform=instagram&fields=id,updated_time,participants,messages.limit(25){id,message,from,to,created_time,attachments{mime_type,image_data,video_data,file_url}}&access_token=${encodeURIComponent(token)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Network error reaching Meta API.";
    await prisma.instagramConnection.update({
      where: { shopId },
      data: { connectionStatus: "ERROR", lastError: msg },
    });
    return { ok: false, conversationsSynced: 0, error: msg };
  }

  const rawText = await res.text();
  if (!res.ok) {
    const info = classifyMetaError(res.status, rawText);
    await prisma.instagramConnection.update({
      where: { shopId },
      data: {
        connectionStatus: info.statusCategory,
        lastError: info.message,
        lastErrorCode: info.code ?? null,
      },
    });
    return { ok: false, conversationsSynced: 0, error: info.message };
  }

  const data = JSON.parse(rawText) as {
    data?: {
      id: string;
      updated_time?: string;
      participants?: {
        data?: {
          id: string;
          username?: string;
          name?: string;
          profile_pic?: string;
        }[];
      };
      messages?: {
        data?: {
          id: string;
          message?: string;
          from?: { id?: string; username?: string; name?: string };
          created_time?: string;
          attachments?: {
            data?: {
              mime_type?: string;
              image_data?: { url?: string };
              video_data?: { url?: string };
              file_url?: string;
            }[];
          };
        }[];
      };
    }[];
  };

  let synced = 0;
  for (const thread of data.data ?? []) {
    const participants = thread.participants?.data ?? [];
    const customerPart =
      participants.find((p) => p.id !== conn.instagramUserId) ?? participants[0];
    if (!customerPart?.id) continue;

    const linkedCustomer = await upsertInstagramCustomer({
      shopId,
      senderIgId: customerPart.id,
      username: customerPart.username,
      fullName: customerPart.name,
    });

    const msgs = thread.messages?.data ?? [];
    const latestInbound = msgs.find((m) => m.from?.id !== conn.instagramUserId);

    const conv = await prisma.instagramConversation.upsert({
      where: { shopId_igThreadId: { shopId, igThreadId: thread.id } },
      update: {
        customerId: linkedCustomer.id,
        participantIgId: customerPart.id,
        participantUsername:
          customerPart.username ?? customerPart.name ?? undefined,
        participantName: customerPart.name ?? customerPart.username ?? undefined,
        participantProfilePic: customerPart.profile_pic ?? undefined,
        lastMessageAt: thread.updated_time
          ? new Date(thread.updated_time)
          : new Date(),
        ...(latestInbound?.created_time
          ? { lastInboundAt: new Date(latestInbound.created_time) }
          : {}),
      },
      create: {
        shopId,
        customerId: linkedCustomer.id,
        igThreadId: thread.id,
        participantIgId: customerPart.id,
        participantUsername:
          customerPart.username ?? customerPart.name ?? null,
        participantName: customerPart.name ?? customerPart.username ?? null,
        participantProfilePic: customerPart.profile_pic ?? null,
        status: "OPEN",
        categoryTag: "GENERAL",
        lastInboundAt: latestInbound?.created_time
          ? new Date(latestInbound.created_time)
          : new Date(),
        lastMessageAt: thread.updated_time
          ? new Date(thread.updated_time)
          : new Date(),
      },
    });

    for (const msg of [...msgs].reverse()) {
      const att = extractGraphAttachment(msg.attachments?.data?.[0]);
      const body =
        msg.message?.trim() ||
        (att.mediaUrl ? `[${att.mediaType} attachment]` : "");
      if (!body || !msg.id) continue;

      const existingMsg = await prisma.instagramMessage.findFirst({
        where: { shopId, conversationId: conv.id, igMessageId: msg.id },
      });
      if (existingMsg) continue;

      const isSelf = msg.from?.id === conn.instagramUserId;
      await prisma.instagramMessage.create({
        data: {
          shopId,
          conversationId: conv.id,
          igMessageId: msg.id,
          direction: isSelf ? "OUTBOUND" : "INBOUND",
          senderType: isSelf ? "OWNER" : "CUSTOMER",
          body,
          mediaUrl: att.mediaUrl ?? null,
          mediaType: att.mediaType,
          deliveryStatus: isSelf ? "SENT" : "RECEIVED",
          sentAt: msg.created_time ? new Date(msg.created_time) : new Date(),
        },
      });
    }
    synced += 1;
  }

  await prisma.instagramConnection.update({
    where: { shopId },
    data: {
      connectionStatus: "CONNECTED",
      lastSyncAt: new Date(),
      lastError: null,
      lastErrorCode: null,
    },
  });

  return { ok: true, conversationsSynced: synced };
}

export async function sendInstagramMessage(params: {
  shopId: string;
  recipientIgId: string;
  text: string;
  lastInboundAt?: Date | null;
  isAiAutoReply?: boolean;
  useHumanAgentTag?: boolean;
}): Promise<{ ok: boolean; igMessageId?: string; error?: string }> {
  const shop = await prisma.shop.findUnique({
    where: { id: params.shopId },
    select: { instagramEnabled: true },
  });
  if (shop && !shop.instagramEnabled) {
    return {
      ok: false,
      error: "Instagram integration is currently disabled in bakery settings.",
    };
  }

  // Enforce Meta 24-hour / 7-day HUMAN_AGENT messaging window rules
  if (params.lastInboundAt) {
    const ageMs = Date.now() - params.lastInboundAt.getTime();
    if (ageMs > DAY_MS) {
      if (params.isAiAutoReply) {
        return {
          ok: false,
          error:
            "Outside Meta's 24-hour standard reply window. Automated AI replies are blocked by policy.",
        };
      }
      if (!params.useHumanAgentTag || ageMs > 7 * DAY_MS) {
        return {
          ok: false,
          error:
            "Customer's last message was over 24 hours ago. Meta blocks standard DMs outside the 24h window (human agents may only use HUMAN_AGENT within 7 days).",
        };
      }
    }
  } else {
    return {
      ok: false,
      error:
        "No inbound customer DM timestamp found. Cold unsolicited Instagram DMs are not permitted by Meta.",
    };
  }

  const resolved = await resolveValidConnection(params.shopId);
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }
  const { conn, token } = resolved;
  const { host, msgNode } = getGraphHostAndNode(conn);

  const payload: Record<string, unknown> = {
    recipient: { id: params.recipientIgId },
    message: { text: params.text },
  };
  if (
    !params.isAiAutoReply &&
    params.useHumanAgentTag &&
    params.lastInboundAt &&
    Date.now() - params.lastInboundAt.getTime() > DAY_MS
  ) {
    payload.messaging_type = "MESSAGE_TAG";
    payload.tag = "HUMAN_AGENT";
  }

  let res: Response;
  try {
    res = await fetch(`${host}/${GRAPH_VERSION}/${msgNode}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Network error sending Instagram DM.",
    };
  }

  const rawText = await res.text();
  if (!res.ok) {
    const info = classifyMetaError(res.status, rawText);
    if (
      info.statusCategory === "TOKEN_EXPIRED" ||
      info.statusCategory === "PERMISSION_MISSING"
    ) {
      await prisma.instagramConnection.update({
        where: { shopId: params.shopId },
        data: {
          connectionStatus: info.statusCategory,
          lastError: info.message,
          lastErrorCode: info.code ?? null,
        },
      });
    }
    return { ok: false, error: info.message };
  }

  const parsed = JSON.parse(rawText) as { message_id?: string };
  return { ok: true, igMessageId: parsed.message_id };
}

/**
 * Pulls post comments from the connected bakery Instagram account via official Meta Graph API.
 */
export async function syncInstagramComments(shopId: string): Promise<{
  ok: boolean;
  commentsSynced: number;
  error?: string;
}> {
  const resolved = await resolveValidConnection(shopId);
  if (!resolved.ok) {
    return { ok: false, commentsSynced: 0, error: resolved.error };
  }
  const { conn, token } = resolved;
  const { host, mediaNode } = getGraphHostAndNode(conn);

  const url = `${host}/${GRAPH_VERSION}/${mediaNode}/media?fields=id,caption,permalink,comments.limit(25){id,text,username,from,timestamp}&access_token=${encodeURIComponent(token)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
  } catch (err) {
    return {
      ok: false,
      commentsSynced: 0,
      error:
        err instanceof Error ? err.message : "Network error syncing comments.",
    };
  }

  const rawText = await res.text();
  if (!res.ok) {
    const info = classifyMetaError(res.status, rawText);
    await persistIgError(
      shopId,
      conn.oauthProvider as InstagramOAuthProvider,
      info
    );
    return { ok: false, commentsSynced: 0, error: info.message };
  }

  const json = JSON.parse(rawText) as {
    data?: {
      id: string;
      caption?: string;
      permalink?: string;
      comments?: {
        data?: {
          id: string;
          text?: string;
          username?: string;
          from?: { id?: string; username?: string };
          timestamp?: string;
        }[];
      };
    }[];
  };

  let synced = 0;
  for (const media of json.data ?? []) {
    for (const c of media.comments?.data ?? []) {
      const text = c.text?.trim();
      if (!c.id || !text) continue;
      await prisma.instagramComment.upsert({
        where: { shopId_igCommentId: { shopId, igCommentId: c.id } },
        update: {
          mediaCaption: media.caption?.slice(0, 160) ?? undefined,
          mediaPermalink: media.permalink ?? undefined,
          commenterUsername:
            c.username || c.from?.username || undefined,
          commenterIgId: c.from?.id ?? undefined,
          text,
        },
        create: {
          shopId,
          igCommentId: c.id,
          igMediaId: media.id,
          mediaCaption: media.caption?.slice(0, 160) ?? null,
          mediaPermalink: media.permalink ?? null,
          commenterIgId: c.from?.id ?? null,
          commenterUsername: c.username || c.from?.username || null,
          text,
          timestamp: c.timestamp ? new Date(c.timestamp) : new Date(),
          status: "OPEN",
        },
      });
      synced += 1;
    }
  }

  return { ok: true, commentsSynced: synced };
}

/**
 * Replies publicly to an Instagram post comment via `POST /{ig_comment_id}/replies`.
 */
export async function replyToInstagramCommentPublic(params: {
  shopId: string;
  commentDbId: string;
  text: string;
}): Promise<{ ok: boolean; error?: string }> {
  const comment = await prisma.instagramComment.findFirst({
    where: { id: params.commentDbId, shopId: params.shopId },
  });
  if (!comment) {
    return { ok: false, error: "Instagram comment not found in this bakery." };
  }

  const resolved = await resolveValidConnection(params.shopId);
  if (!resolved.ok) return { ok: false, error: resolved.error };
  const { conn, token } = resolved;
  const { host } = getGraphHostAndNode(conn);

  let res: Response;
  try {
    res = await fetch(
      `${host}/${GRAPH_VERSION}/${encodeURIComponent(comment.igCommentId)}/replies`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: params.text }),
        signal: AbortSignal.timeout(10000),
      }
    );
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Network error posting public reply.",
    };
  }

  const rawText = await res.text();
  if (!res.ok) {
    const info = classifyMetaError(res.status, rawText);
    return { ok: false, error: info.message };
  }

  await prisma.instagramComment.update({
    where: { id: comment.id },
    data: {
      publicReplyText: params.text,
      publicRepliedAt: new Date(),
      status: comment.privateReplySent ? "PRIVATE_REPLIED" : "REPLIED",
    },
  });

  return { ok: true };
}

/**
 * Sends Meta-approved Private Reply (Comment-to-DM) using `{ recipient: { comment_id } }`.
 * Strictly enforces: 1 private reply max per comment, within Meta's 7-day comment window.
 */
export async function sendInstagramCommentPrivateReply(params: {
  shopId: string;
  commentDbId: string;
  text: string;
}): Promise<{ ok: boolean; igMessageId?: string; error?: string }> {
  const comment = await prisma.instagramComment.findFirst({
    where: { id: params.commentDbId, shopId: params.shopId },
  });
  if (!comment) {
    return { ok: false, error: "Instagram comment not found in this bakery." };
  }
  if (comment.privateReplySent) {
    return {
      ok: false,
      error:
        "A Private Reply was already sent for this comment. Meta allows strictly one private reply per comment ID.",
    };
  }
  if (Date.now() - comment.timestamp.getTime() > 7 * DAY_MS) {
    return {
      ok: false,
      error:
        "This comment is older than 7 days. Meta Private Replies must be sent within 7 days of the comment.",
    };
  }

  const resolved = await resolveValidConnection(params.shopId);
  if (!resolved.ok) return { ok: false, error: resolved.error };
  const { conn, token } = resolved;
  const { host, msgNode } = getGraphHostAndNode(conn);

  let res: Response;
  try {
    res = await fetch(`${host}/${GRAPH_VERSION}/${msgNode}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient: { comment_id: comment.igCommentId },
        message: { text: params.text },
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Network error sending Private Reply.",
    };
  }

  const rawText = await res.text();
  if (!res.ok) {
    const info = classifyMetaError(res.status, rawText);
    return { ok: false, error: info.message };
  }

  const json = JSON.parse(rawText) as { message_id?: string };
  await prisma.instagramComment.update({
    where: { id: comment.id },
    data: {
      privateReplySent: true,
      privateReplyText: params.text,
      privateRepliedAt: new Date(),
      privateReplyMessageId: json.message_id ?? null,
      status: "PRIVATE_REPLIED",
    },
  });

  return { ok: true, igMessageId: json.message_id };
}
