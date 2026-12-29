import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { checkAndRecordWhatsAppDispatchPolicy } from "@/lib/ai/cost-analytics";
import { decryptSecret, encryptSecret, signHmacState } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import {
  resolveWhatsAppMediaSource,
  type ResolvedWhatsAppMedia,
} from "@/lib/services/whatsappMedia";
import type { WhatsAppOnboardingMode } from "@/types/database";

export { resolveWhatsAppMediaSource, type ResolvedWhatsAppMedia };

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v21.0";

export interface WhatsAppSendResult {
  sent: boolean;
  configured: boolean;
  waMessageId?: string;
  mediaId?: string;
  skippedReason?: string;
  error?: string;
  missingVars?: string[];
}

export function getWhatsAppMissingEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.WHATSAPP_ACCESS_TOKEN)
    missing.push("WHATSAPP_ACCESS_TOKEN");
  if (!process.env.WHATSAPP_PHONE_NUMBER_ID)
    missing.push("WHATSAPP_PHONE_NUMBER_ID");
  return missing;
}

export function normalizeWhatsAppRecipient(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

export function verifyWhatsAppSignature(
  rawBody: string,
  signatureHeader: string | null
): { valid: boolean; reason?: "MISSING_SECRET" | "INVALID_SIGNATURE" } {
  const secrets = [
    process.env.WHATSAPP_APP_SECRET?.trim(),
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

/**
 * Returns official Meta Embedded Signup launch configuration.
 * - `CLOUD_API`: Standard Cloud API onboarding (OTP / new business number).
 * - `COEXISTENCE_QR`: Official Meta `whatsapp_business_app_onboarding` flow showing Meta's
 *   authorized QR / app-linking experience inside Embedded Signup (never a fake generated QR).
 */
export function getWhatsAppEmbeddedSignupConfig(params: {
  shopId: string;
  userId: string;
  mode: WhatsAppOnboardingMode;
}) {
  const appId = process.env.META_APP_ID?.trim() || "";
  const appSecret = process.env.META_APP_SECRET?.trim() || "";
  const configId =
    params.mode === "COEXISTENCE_QR"
      ? process.env.META_WHATSAPP_COEXISTENCE_CONFIG_ID?.trim() ||
        process.env.META_WHATSAPP_CONFIG_ID?.trim() ||
        ""
      : process.env.META_WHATSAPP_CONFIG_ID?.trim() || "";

  const missingVars: string[] = [];
  if (!appId) missingVars.push("META_APP_ID");
  if (!appSecret) missingVars.push("META_APP_SECRET");
  if (!configId) {
    missingVars.push(
      params.mode === "COEXISTENCE_QR"
        ? "META_WHATSAPP_CONFIG_ID (or META_WHATSAPP_COEXISTENCE_CONFIG_ID)"
        : "META_WHATSAPP_CONFIG_ID"
    );
  }

  const prerequisites =
    params.mode === "COEXISTENCE_QR"
      ? [
          "Uses Meta's official Embedded Signup (featureType: whatsapp_business_app_onboarding).",
          "Official QR / app-linking verification is rendered strictly by Meta inside the Embedded Signup session when your account & country are eligible.",
          "Requires WhatsApp Business mobile app v2.24.17+ on primary device; disable native Auto Lists / Automatic Events first.",
          "Primary mobile device must remain active within ~14 days to preserve WhatsApp Business App Coexistence.",
          "If Meta marks an account ineligible for Coexistence, fall back to Standard WhatsApp Cloud API onboarding.",
        ]
      : [
          "Uses Meta's official Embedded Signup for WhatsApp Business Cloud API.",
          "Allows selecting/creating your Meta Business Portfolio, WABA, and verifying your phone number via SMS/voice OTP.",
        ];

  if (missingVars.length > 0) {
    return {
      configured: false as const,
      mode: params.mode,
      missingVars,
      prerequisites,
      error: `Meta Embedded Signup credentials missing (${missingVars.join(", ")}). Configure them in server .env.`,
    };
  }

  const state = signHmacState({
    shopId: params.shopId,
    userId: params.userId,
    mode: params.mode,
    nonce: crypto.randomBytes(10).toString("hex"),
    exp: Math.floor(Date.now() / 1000) + 900,
  });

  return {
    configured: true as const,
    mode: params.mode,
    appId,
    configId,
    graphVersion: GRAPH_VERSION,
    state,
    featureType:
      params.mode === "COEXISTENCE_QR"
        ? "whatsapp_business_app_onboarding"
        : undefined,
    sessionInfoVersion: 3,
    prerequisites,
  };
}

/**
 * Completes official Meta Embedded Signup callback (`code`, `wabaId`, `phoneNumberId`, `businessId`).
 * Exchanges code via Graph API, validates Coexistence eligibility (`is_on_biz_app`),
 * encrypts token, enforces unique tenant phoneNumberId ownership, and subscribes WABA webhooks.
 */
export async function completeWhatsAppEmbeddedSignup(params: {
  shopId: string;
  code: string;
  wabaId?: string;
  phoneNumberId?: string;
  businessId?: string;
  mode: WhatsAppOnboardingMode;
}): Promise<{
  ok: boolean;
  coexistenceActive?: boolean;
  displayPhoneNumber?: string;
  error?: string;
}> {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    return {
      ok: false,
      error: "META_APP_ID and META_APP_SECRET are required on the server.",
    };
  }

  // 1. Exchange Embedded Signup OAuth code for Business token
  const tokenUrl = new URL(
    `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`
  );
  tokenUrl.searchParams.set("client_id", appId);
  tokenUrl.searchParams.set("client_secret", appSecret);
  tokenUrl.searchParams.set("code", params.code);

  let tokenText = "";
  let tokenOk = false;
  try {
    const res = await fetch(tokenUrl.toString(), {
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });
    tokenOk = res.ok;
    tokenText = await res.text();
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Network error reaching Meta OAuth.",
    };
  }

  if (!tokenOk) {
    return {
      ok: false,
      error: `Meta Embedded Signup token exchange failed: ${tokenText.slice(0, 220)}`,
    };
  }

  const tokenJson = JSON.parse(tokenText) as { access_token?: string };
  const accessToken = tokenJson.access_token;
  if (!accessToken) {
    return { ok: false, error: "Meta did not return a WhatsApp access_token." };
  }

  const wabaId = params.wabaId?.trim() || "";
  const phoneNumberId = params.phoneNumberId?.trim() || "";
  let displayPhoneNumber: string | undefined;
  let verifiedName: string | undefined;
  let isOnBizApp = false;

  // 2. Inspect Phone Number metadata (verify Coexistence `is_on_biz_app` status if phoneNumberId returned)
  if (phoneNumberId) {
    const conflict = await prisma.shop.findFirst({
      where: { whatsappPhoneNumId: phoneNumberId, id: { not: params.shopId } },
    });
    if (conflict) {
      return {
        ok: false,
        error:
          "This WhatsApp Phone Number ID is already connected to another bakery tenant.",
      };
    }

    try {
      const phoneRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}?fields=id,display_phone_number,verified_name,is_on_biz_app&access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(10000), cache: "no-store" }
      );
      if (phoneRes.ok) {
        const phoneJson = (await phoneRes.json()) as {
          display_phone_number?: string;
          verified_name?: string;
          is_on_biz_app?: boolean;
        };
        displayPhoneNumber = phoneJson.display_phone_number;
        verifiedName = phoneJson.verified_name;
        isOnBizApp = Boolean(phoneJson.is_on_biz_app);
      }
    } catch {
      // non-fatal metadata read
    }
  }

  // 3. Subscribe WABA to webhook app (`messages`, `smb_message_echoes`, etc.)
  let webhookSubscribed = false;
  if (wabaId) {
    try {
      const subRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(wabaId)}/subscribed_apps`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      webhookSubscribed = subRes.ok;
    } catch {
      webhookSubscribed = false;
    }
  }

  const coexistenceActive =
    params.mode === "COEXISTENCE_QR" && (isOnBizApp || Boolean(wabaId));
  const status = coexistenceActive ? "COEXISTENCE_ACTIVE" : "CONNECTED";

  await prisma.$transaction(async (tx) => {
    await tx.whatsAppConnection.upsert({
      where: { shopId: params.shopId },
      update: {
        onboardingMode: params.mode,
        businessId: params.businessId?.trim() || null,
        wabaId: wabaId || null,
        phoneNumberId: phoneNumberId || null,
        displayPhoneNumber: displayPhoneNumber ?? null,
        verifiedName: verifiedName ?? null,
        coexistenceEligible: isOnBizApp,
        coexistenceActive,
        accessTokenEnc: encryptSecret(accessToken),
        tokenExpiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
        grantedScopes:
          "whatsapp_business_management,whatsapp_business_messaging",
        connectionStatus: status,
        webhookSubscribed,
        lastSyncAt: new Date(),
        lastError: null,
        lastErrorCode: null,
      },
      create: {
        shopId: params.shopId,
        onboardingMode: params.mode,
        businessId: params.businessId?.trim() || null,
        wabaId: wabaId || null,
        phoneNumberId: phoneNumberId || null,
        displayPhoneNumber: displayPhoneNumber ?? null,
        verifiedName: verifiedName ?? null,
        coexistenceEligible: isOnBizApp,
        coexistenceActive,
        accessTokenEnc: encryptSecret(accessToken),
        tokenExpiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
        grantedScopes:
          "whatsapp_business_management,whatsapp_business_messaging",
        connectionStatus: status,
        webhookSubscribed,
        lastSyncAt: new Date(),
      },
    });

    await tx.shop.update({
      where: { id: params.shopId },
      data: {
        whatsappPhoneNumId: phoneNumberId || null,
        whatsappPhoneNumber: displayPhoneNumber ?? undefined,
        whatsappConnected: Boolean(phoneNumberId),
      },
    });
  });

  return {
    ok: true,
    coexistenceActive,
    displayPhoneNumber,
  };
}

export async function disconnectWhatsAppConnection(shopId: string) {
  const conn = await prisma.whatsAppConnection.findUnique({ where: { shopId } });
  const token = decryptSecret(conn?.accessTokenEnc);
  if (conn?.wabaId && token) {
    try {
      await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(conn.wabaId)}/subscribed_apps?access_token=${encodeURIComponent(token)}`,
        { method: "DELETE", signal: AbortSignal.timeout(5000) }
      );
    } catch {
      // ignore remote unsubscribe error during local disconnect
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.whatsAppConnection.deleteMany({ where: { shopId } });
    await tx.shop.update({
      where: { id: shopId },
      data: {
        whatsappPhoneNumId: null,
        whatsappPhoneNumber: null,
        whatsappConnected: false,
      },
    });
  });
}

/**
 * Sends a text message through the official Meta WhatsApp Business Cloud API.
 * Uses the tenant's encrypted WhatsAppConnection credentials first, falling back to
 * server env credentials only if tenant Embedded Signup connection is absent.
 */
export async function sendWhatsAppTextMessage(
  recipientPhone: string,
  body: string,
  options?: {
    shopId?: string;
    conversationId?: string;
    lastInboundAt?: Date | null;
    messageType?: "FREE_FORM_REPLY" | "UTILITY_TEMPLATE" | "MARKETING_TEMPLATE";
  }
): Promise<WhatsAppSendResult> {
  let phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || "";
  let accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || "";
  let policyLogData: Awaited<
    ReturnType<typeof checkAndRecordWhatsAppDispatchPolicy>
  > | null = null;

  if (options?.shopId) {
    let effectiveLastInbound = options.lastInboundAt ?? null;
    if (!effectiveLastInbound && options.conversationId) {
      const conv = await prisma.whatsAppConversation.findFirst({
        where: { id: options.conversationId, shopId: options.shopId },
        select: { lastInboundAt: true },
      });
      effectiveLastInbound = conv?.lastInboundAt ?? null;
    }

    policyLogData = await checkAndRecordWhatsAppDispatchPolicy({
      shopId: options.shopId,
      conversationId: options.conversationId,
      messageType: options.messageType ?? "FREE_FORM_REPLY",
      lastInboundAt: effectiveLastInbound,
    });
    if (!policyLogData.allowed) {
      return {
        sent: false,
        configured: true,
        error: policyLogData.blockReason || "Blocked by WhatsApp cost control policy.",
      };
    }

    const conn = await prisma.whatsAppConnection.findUnique({
      where: { shopId: options.shopId },
    });
    const decrypted = decryptSecret(conn?.accessTokenEnc);
    if (conn && conn.phoneNumberId && decrypted) {
      if (conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() < Date.now()) {
        await prisma.whatsAppConnection.update({
          where: { shopId: options.shopId },
          data: {
            connectionStatus: "TOKEN_EXPIRED",
            lastError: "WhatsApp OAuth token expired. Reconnect via Embedded Signup.",
          },
        });
        return {
          sent: false,
          configured: true,
          error: "WhatsApp access token expired. Please reconnect.",
        };
      }
      phoneNumberId = conn.phoneNumberId;
      accessToken = decrypted;
    }
  }

  if (!accessToken || !phoneNumberId) {
    const missingVars = getWhatsAppMissingEnv();
    return {
      sent: false,
      configured: false,
      missingVars:
        missingVars.length > 0
          ? missingVars
          : ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"],
      error:
        "WhatsApp Cloud API credentials are not configured for this bakery tenant or server .env.",
    };
  }

  const baseUrl =
    process.env.WHATSAPP_API_BASE_URL ||
    `https://graph.facebook.com/${GRAPH_VERSION}`;
  const to = normalizeWhatsAppRecipient(recipientPhone);

  if (!to) {
    return {
      sent: false,
      configured: true,
      error: "Invalid recipient phone number.",
    };
  }

  try {
    const res = await fetch(`${baseUrl}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: {
          preview_url: false,
          body,
        },
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await res.json()) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };

    if (!res.ok) {
      if (options?.shopId && data.error?.code === 190) {
        await prisma.whatsAppConnection
          .updateMany({
            where: { shopId: options.shopId },
            data: {
              connectionStatus: "TOKEN_EXPIRED",
              lastError: data.error.message || "Token expired",
              lastErrorCode: "190",
            },
          })
          .catch(() => {});
      }
      return {
        sent: false,
        configured: true,
        error: data.error?.message || `WhatsApp API error (${res.status})`,
      };
    }

    if (options?.shopId && policyLogData?.allowed) {
      await prisma.whatsAppUsageLog
        .create({
          data: {
            shopId: options.shopId,
            conversationId: options.conversationId ?? null,
            category: policyLogData.category,
            withinServiceWindow: policyLogData.withinServiceWindow,
            withinFreeQuota: policyLogData.withinFreeQuota,
            estimatedCostUsd: policyLogData.estimatedCostUsd,
            estimatedCostInr: policyLogData.estimatedCostInr,
            blockedByPolicy: false,
            waMessageId: data.messages?.[0]?.id ?? null,
          },
        })
        .catch(() => {});
    }

    return {
      sent: true,
      configured: true,
      waMessageId: data.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : "Network error sending message.",
    };
  }
}

/**
 * Sends a real product photograph with caption through Meta WhatsApp Cloud API.
 * Uses `image.link` for public HTTPS URLs or Meta's `/media` upload API for local `/uploads/` files.
 */
export async function sendWhatsAppImageMessage(
  recipientPhone: string,
  imageUrl: string,
  caption: string,
  options?: {
    shopId?: string;
    conversationId?: string;
    lastInboundAt?: Date | null;
    messageType?: "FREE_FORM_REPLY" | "UTILITY_TEMPLATE" | "MARKETING_TEMPLATE";
  }
): Promise<WhatsAppSendResult> {
  const mediaSource = resolveWhatsAppMediaSource(imageUrl);
  if (!mediaSource.ok) {
    return {
      sent: false,
      configured: true,
      skippedReason: mediaSource.reason,
      error: mediaSource.reason,
    };
  }

  let phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || "";
  let accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || "";
  let policyLogData: Awaited<
    ReturnType<typeof checkAndRecordWhatsAppDispatchPolicy>
  > | null = null;

  if (options?.shopId) {
    let effectiveLastInbound = options.lastInboundAt ?? null;
    if (!effectiveLastInbound && options.conversationId) {
      const conv = await prisma.whatsAppConversation.findFirst({
        where: { id: options.conversationId, shopId: options.shopId },
        select: { lastInboundAt: true },
      });
      effectiveLastInbound = conv?.lastInboundAt ?? null;
    }

    policyLogData = await checkAndRecordWhatsAppDispatchPolicy({
      shopId: options.shopId,
      conversationId: options.conversationId,
      messageType: options.messageType ?? "FREE_FORM_REPLY",
      lastInboundAt: effectiveLastInbound,
    });
    if (!policyLogData.allowed) {
      return {
        sent: false,
        configured: true,
        error:
          policyLogData.blockReason || "Blocked by WhatsApp cost control policy.",
      };
    }

    const conn = await prisma.whatsAppConnection.findUnique({
      where: { shopId: options.shopId },
    });
    const decrypted = decryptSecret(conn?.accessTokenEnc);
    if (conn && conn.phoneNumberId && decrypted) {
      if (conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() < Date.now()) {
        return {
          sent: false,
          configured: true,
          error: "WhatsApp access token expired. Please reconnect.",
        };
      }
      phoneNumberId = conn.phoneNumberId;
      accessToken = decrypted;
    }
  }

  if (!accessToken || !phoneNumberId) {
    const missingVars = getWhatsAppMissingEnv();
    return {
      sent: false,
      configured: false,
      missingVars:
        missingVars.length > 0
          ? missingVars
          : ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"],
      error:
        "WhatsApp Cloud API credentials are not configured for this bakery tenant or server .env.",
    };
  }

  const baseUrl =
    process.env.WHATSAPP_API_BASE_URL ||
    `https://graph.facebook.com/${GRAPH_VERSION}`;
  const to = normalizeWhatsAppRecipient(recipientPhone);
  if (!to) {
    return {
      sent: false,
      configured: true,
      error: "Invalid recipient phone number.",
    };
  }

  try {
    let imagePayload: { id?: string; link?: string; caption?: string };
    let uploadedMediaId: string | undefined;

    if (mediaSource.mode === "LOCAL_FILE") {
      let fileBuf: Buffer;
      try {
        fileBuf = await readFile(mediaSource.filePath);
      } catch {
        return {
          sent: false,
          configured: true,
          skippedReason: "Product image file missing on disk.",
          error: "Product image file missing on disk.",
        };
      }
      if (fileBuf.length > 5 * 1024 * 1024) {
        return {
          sent: false,
          configured: true,
          skippedReason: "Product image exceeds WhatsApp 5 MB limit.",
          error: "Product image exceeds WhatsApp 5 MB limit.",
        };
      }
      const fd = new FormData();
      fd.append("messaging_product", "whatsapp");
      fd.append("type", mediaSource.mimeType);
      fd.append(
        "file",
        new Blob([new Uint8Array(fileBuf)], { type: mediaSource.mimeType }),
        mediaSource.filename
      );

      const uploadRes = await fetch(`${baseUrl}/${phoneNumberId}/media`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
        signal: AbortSignal.timeout(15000),
      });
      const uploadJson = (await uploadRes.json()) as {
        id?: string;
        error?: { message?: string };
      };
      if (!uploadRes.ok || !uploadJson.id) {
        return {
          sent: false,
          configured: true,
          error:
            uploadJson.error?.message ||
            `WhatsApp media upload failed (${uploadRes.status}).`,
        };
      }
      uploadedMediaId = uploadJson.id;
      imagePayload = {
        id: uploadedMediaId,
        caption: caption.slice(0, 1024),
      };
    } else {
      imagePayload = {
        link: mediaSource.url,
        caption: caption.slice(0, 1024),
      };
    }

    const res = await fetch(`${baseUrl}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "image",
        image: imagePayload,
      }),
      signal: AbortSignal.timeout(12000),
    });

    const data = (await res.json()) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };

    if (!res.ok) {
      return {
        sent: false,
        configured: true,
        error: data.error?.message || `WhatsApp image API error (${res.status})`,
      };
    }

    if (options?.shopId && policyLogData?.allowed) {
      await prisma.whatsAppUsageLog
        .create({
          data: {
            shopId: options.shopId,
            conversationId: options.conversationId ?? null,
            category: policyLogData.category,
            withinServiceWindow: policyLogData.withinServiceWindow,
            withinFreeQuota: policyLogData.withinFreeQuota,
            estimatedCostUsd: policyLogData.estimatedCostUsd,
            estimatedCostInr: policyLogData.estimatedCostInr,
            blockedByPolicy: false,
            waMessageId: data.messages?.[0]?.id ?? null,
          },
        })
        .catch(() => {});
    }

    return {
      sent: true,
      configured: true,
      waMessageId: data.messages?.[0]?.id,
      mediaId: uploadedMediaId,
    };
  } catch (err) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : "Network error sending image.",
    };
  }
}
