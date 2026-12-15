import crypto from "node:crypto";
import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { recordSystemEvent } from "@/lib/logger";
import { checkBackendAiEntitlement } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { generateBakeryAiReply } from "@/lib/services/ai-assistant";
import {
  sendInstagramMessage,
  upsertInstagramCustomer,
  verifyInstagramWebhookSignature,
} from "@/lib/services/instagram";
import type { InstagramMediaType } from "@/types/database";

/**
 * Meta Instagram Webhooks Verification Challenge
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN;
  if (!expectedToken) {
    return Response.json(
      { error: "INSTAGRAM_WEBHOOK_VERIFY_TOKEN is not configured." },
      { status: 503 }
    );
  }

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new Response(challenge, { status: 200 });
  }

  return Response.json(
    { error: "Instagram webhook verification failed." },
    { status: 403 }
  );
}

interface MetaIgAttachment {
  type?: string;
  payload?: { url?: string };
}

interface MetaIgWebhookPayload {
  object?: string;
  entry?: {
    id?: string;
    time?: number;
    messaging?: {
      sender?: { id?: string };
      recipient?: { id?: string };
      timestamp?: number;
      message?: {
        mid?: string;
        text?: string;
        is_echo?: boolean;
        attachments?: MetaIgAttachment[];
      };
      delivery?: {
        mids?: string[];
        watermark?: number;
      };
      read?: {
        watermark?: number;
      };
    }[];
    changes?: {
      field?: string;
      value?: {
        id?: string;
        text?: string;
        from?: { id?: string; username?: string };
        media?: { id?: string };
        timestamp?: string | number;
      };
    }[];
  }[];
}

function mapWebhookAttachment(att?: MetaIgAttachment): {
  mediaUrl?: string;
  mediaType: InstagramMediaType;
} {
  if (!att?.payload?.url && !att?.type) return { mediaType: "TEXT" };
  const t = (att.type || "").toLowerCase();
  const mediaType: InstagramMediaType = t.includes("image")
    ? "IMAGE"
    : t.includes("video")
      ? "VIDEO"
      : t.includes("audio")
        ? "AUDIO"
        : t.includes("story")
          ? "STORY_MENTION"
          : "OTHER";
  return {
    mediaUrl: att.payload?.url,
    mediaType,
  };
}

async function claimIdempotentEvent(params: {
  shopId?: string;
  eventKey: string;
  eventType: "MESSAGE" | "DELIVERY" | "READ" | "COMMENT" | "OTHER";
  payloadSummary?: string;
  status?: "PROCESSED" | "IGNORED_DISABLED";
}): Promise<boolean> {
  try {
    await prisma.instagramWebhookEvent.create({
      data: {
        shopId: params.shopId ?? null,
        eventKey: params.eventKey,
        eventType: params.eventType,
        status: params.status ?? "PROCESSED",
        payloadSummary: params.payloadSummary?.slice(0, 240) ?? null,
      },
    });
    return true;
  } catch {
    // Unique constraint hit => duplicate webhook delivery
    return false;
  }
}

/**
 * Meta Instagram Messaging & Comments Webhook Handler
 * Enforces HMAC-SHA256 validation, strict tenant routing, idempotent duplicate prevention,
 * and catalog-grounded AI response handling.
 */
export async function POST(request: Request) {
  await ensureDatabaseSeeded();
  const rawBody = await request.text();
  const sig = request.headers.get("x-hub-signature-256");

  const sigCheck = verifyInstagramWebhookSignature(rawBody, sig);
  if (!sigCheck.valid) {
    if (sigCheck.reason === "MISSING_SECRET") {
      return Response.json(
        {
          error:
            "Meta App Secret (META_INSTAGRAM_APP_SECRET or META_APP_SECRET) is required for webhook signature verification.",
        },
        { status: 503 }
      );
    }
    return Response.json(
      { error: "Invalid Instagram webhook signature." },
      { status: 401 }
    );
  }

  let payload: MetaIgWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaIgWebhookPayload;
  } catch {
    return Response.json({ error: "Malformed JSON webhook payload." }, { status: 400 });
  }

  let processedCount = 0;
  let duplicateSkipped = 0;

  try {
    for (const entry of payload.entry ?? []) {
      const targetIgOrPageId = entry.id?.trim();
      if (!targetIgOrPageId) continue;

      const shop = await prisma.shop.findFirst({
        where: {
          isActive: true,
          instagramConnected: true,
          OR: [
            { instagramAccountId: targetIgOrPageId },
            {
              instagramConnection: {
                is: {
                  OR: [
                    { instagramUserId: targetIgOrPageId },
                    { facebookPageId: targetIgOrPageId },
                  ],
                },
              },
            },
          ],
        },
        include: { instagramConnection: true },
      });

      if (!shop) continue;

      if (!shop.instagramEnabled) {
        const disabledKey = `disabled:${shop.id}:${crypto
          .createHash("sha1")
          .update(rawBody)
          .digest("hex")
          .slice(0, 16)}`;
        await claimIdempotentEvent({
          shopId: shop.id,
          eventKey: disabledKey,
          eventType: "OTHER",
          status: "IGNORED_DISABLED",
          payloadSummary: "Instagram integration disabled in shop settings",
        });
        continue;
      }

      // 1. Messaging Events (Inbound DMs, Media, Delivery & Read Receipts)
      for (const evt of entry.messaging ?? []) {
        const senderId = evt.sender?.id?.trim();
        const recipientId = evt.recipient?.id?.trim();

        // Handle Delivery Receipts
        if (evt.delivery?.mids?.length) {
          const delivKey = `ig_deliv:${shop.id}:${evt.delivery.mids[0]}:${evt.delivery.watermark ?? 0}`;
          const claimed = await claimIdempotentEvent({
            shopId: shop.id,
            eventKey: delivKey,
            eventType: "DELIVERY",
          });
          if (!claimed) {
            duplicateSkipped += 1;
            continue;
          }
          await prisma.instagramMessage.updateMany({
            where: {
              shopId: shop.id,
              igMessageId: { in: evt.delivery.mids },
              direction: "OUTBOUND",
            },
            data: { deliveryStatus: "DELIVERED" },
          });
          processedCount += 1;
          continue;
        }

        // Handle Read Receipts
        if (evt.read?.watermark && senderId) {
          const readKey = `ig_read:${shop.id}:${senderId}:${evt.read.watermark}`;
          const claimed = await claimIdempotentEvent({
            shopId: shop.id,
            eventKey: readKey,
            eventType: "READ",
          });
          if (!claimed) {
            duplicateSkipped += 1;
            continue;
          }
          await prisma.instagramMessage.updateMany({
            where: {
              shopId: shop.id,
              direction: "OUTBOUND",
              conversation: { participantIgId: senderId },
              sentAt: { lte: new Date(evt.read.watermark) },
            },
            data: { deliveryStatus: "READ" },
          });
          processedCount += 1;
          continue;
        }

        if (!senderId || evt.message?.is_echo) continue;
        if (
          senderId === shop.instagramAccountId ||
          senderId === shop.instagramConnection?.instagramUserId
        ) {
          continue;
        }
        if (
          recipientId &&
          shop.instagramAccountId &&
          recipientId !== shop.instagramAccountId &&
          recipientId !== shop.instagramConnection?.facebookPageId
        ) {
          continue;
        }

        const att = mapWebhookAttachment(evt.message?.attachments?.[0]);
        const text =
          evt.message?.text?.trim() ||
          (att.mediaUrl ? `[Customer sent ${att.mediaType} attachment]` : "");
        if (!text) continue;

        const mid = evt.message?.mid?.trim();
        const eventKey = mid
          ? `ig_msg:${shop.id}:${mid}`
          : `ig_msg_anon:${shop.id}:${senderId}:${evt.timestamp ?? Date.now()}:${crypto
              .createHash("sha1")
              .update(text)
              .digest("hex")
              .slice(0, 12)}`;

        const claimed = await claimIdempotentEvent({
          shopId: shop.id,
          eventKey,
          eventType: "MESSAGE",
          payloadSummary: text.slice(0, 140),
        });
        if (!claimed) {
          duplicateSkipped += 1;
          continue;
        }

        const msgTime = evt.timestamp ? new Date(evt.timestamp) : new Date();
        const linkedCustomer = await upsertInstagramCustomer({
          shopId: shop.id,
          senderIgId: senderId,
        });

        const igThreadId = `ig_${senderId}`;
        const hasRefImage = att.mediaType === "IMAGE";
        const isCakeKeyword =
          hasRefImage ||
          /cake|custom|tier|wedding|birthday|photo|anniversary/i.test(text);

        const conv = await prisma.instagramConversation.upsert({
          where: { shopId_igThreadId: { shopId: shop.id, igThreadId } },
          update: {
            customerId: linkedCustomer.id,
            participantIgId: senderId,
            unreadCount: { increment: 1 },
            lastInboundAt: msgTime,
            lastMessageAt: msgTime,
            status: isCakeKeyword ? "WAITING_FOR_OWNER" : "OPEN",
            ...(isCakeKeyword ? { categoryTag: "CUSTOM_CAKE" } : {}),
          },
          create: {
            shopId: shop.id,
            customerId: linkedCustomer.id,
            igThreadId,
            participantIgId: senderId,
            participantName: linkedCustomer.fullName,
            status: isCakeKeyword ? "WAITING_FOR_OWNER" : "OPEN",
            categoryTag: /cake|order|price|custom|birthday|wedding|delivery/i.test(
              text
            )
              ? isCakeKeyword
                ? "CUSTOM_CAKE"
                : "ORDER_INQUIRY"
              : "GENERAL",
            aiPaused: shop.instagramHumanTakeoverDefault,
            unreadCount: 1,
            lastInboundAt: msgTime,
            lastMessageAt: msgTime,
          },
        });

        await prisma.instagramMessage.create({
          data: {
            shopId: shop.id,
            conversationId: conv.id,
            igMessageId: mid ?? null,
            direction: "INBOUND",
            senderType: "CUSTOMER",
            body: text,
            mediaUrl: att.mediaUrl ?? null,
            mediaType: att.mediaType,
            deliveryStatus: "RECEIVED",
            sentAt: msgTime,
          },
        });
        processedCount += 1;

        // Run shared AI Bakery Assistant only when backend SaaS entitlement & AI toggles are active
        const entitlement = await checkBackendAiEntitlement(shop.id);
        let aiRes: Awaited<ReturnType<typeof generateBakeryAiReply>> | null = null;

        if (
          shop.instagramAiEnabled &&
          entitlement.canTriggerAutoReply &&
          !conv.aiPaused
        ) {
          const history = await prisma.instagramMessage.findMany({
            where: { shopId: shop.id, conversationId: conv.id },
            orderBy: { sentAt: "asc" },
            take: 10,
          });

          aiRes = await generateBakeryAiReply({
            shopId: shop.id,
            customerMessage: text,
            recentHistory: history.map((h) => ({
              senderType: h.senderType,
              body: h.body,
            })),
            channel: "INSTAGRAM",
            hasReferenceImage: hasRefImage,
            referenceImageUrl: att.mediaUrl ?? null,
            customerId: linkedCustomer.id,
            conversationId: conv.id,
            sourceMessageId: eventKey,
            enforceMembership: true,
          });
        }

        // Persist custom cake inquiry for bakery owner quotation approval (never auto-priced, deduped!)
        if (
          (hasRefImage || aiRes?.customCakeIntentDetected) &&
          !aiRes?.createdCustomCakeId
        ) {
          const existingCake = await prisma.customCakeRequest.findFirst({
            where: {
              shopId: shop.id,
              source: "INSTAGRAM",
              sourceMessageId: eventKey,
            },
          });
          if (!existingCake) {
            const draft = aiRes?.extractedCakeDraft;
            const reqNum = `IG-${Date.now().toString(36).toUpperCase().slice(-5)}`;
            await prisma.customCakeRequest.create({
              data: {
                shopId: shop.id,
                customerId: linkedCustomer.id,
                requestNumber: reqNum,
                occasion: draft?.occasion || "Instagram Custom Cake Inquiry",
                flavorProfile: draft?.flavorProfile || "Customer to confirm flavor",
                servings: Number(draft?.servings) || 15,
                tiers: Number(draft?.tiers) || 1,
                eventDate:
                  draft?.eventDate ||
                  new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
                    .toISOString()
                    .slice(0, 10),
                designNotes:
                  draft?.designNotes ||
                  `${text}${att.mediaUrl ? ` (Ref image attached)` : ""}`,
                source: "INSTAGRAM",
                sourceMessageId: eventKey,
                dietaryNotes: draft?.dietaryNotes ?? null,
                referenceImageUrlsJson:
                  hasRefImage && att.mediaUrl
                    ? JSON.stringify([att.mediaUrl])
                    : "[]",
                status: "NEEDS_OWNER_REVIEW",
              },
            });
          }
          await prisma.instagramConversation.update({
            where: { id: conv.id },
            data: {
              categoryTag: "CUSTOM_CAKE",
              status: "WAITING_FOR_OWNER",
            },
          });
        }

        if (aiRes?.humanHandoverRequested) {
          await prisma.instagramConversation.update({
            where: { id: conv.id },
            data: { aiPaused: true, status: "WAITING_FOR_OWNER" },
          });
        }

        if (aiRes?.configured && aiRes.entitled !== false && aiRes.reply) {
          const effectiveReplyMode =
            shop.aiReplyMode === "AUTO_REPLY" &&
            shop.instagramReplyMode === "AUTO_REPLY" &&
            !aiRes.priceApprovalRequired
              ? "AUTO_REPLY"
              : "MANUAL_APPROVAL";

          if (effectiveReplyMode === "AUTO_REPLY") {
            const sendRes = await sendInstagramMessage({
              shopId: shop.id,
              recipientIgId: senderId,
              text: aiRes.reply,
              lastInboundAt: msgTime,
              isAiAutoReply: true,
            });

            if (sendRes.ok) {
              await prisma.instagramMessage.create({
                data: {
                  shopId: shop.id,
                  conversationId: conv.id,
                  igMessageId: sendRes.igMessageId ?? null,
                  direction: "OUTBOUND",
                  senderType: "AI_ASSISTANT",
                  body: aiRes.reply,
                  mediaType: "TEXT",
                  deliveryStatus: "SENT",
                  sentAt: new Date(),
                },
              });
              await prisma.instagramConversation.update({
                where: { id: conv.id },
                data: {
                  lastMessageAt: new Date(),
                  pendingAiDraft: null,
                  pendingAiDraftAt: null,
                },
              });
            } else {
              await prisma.instagramConversation.update({
                where: { id: conv.id },
                data: {
                  pendingAiDraft: aiRes.reply,
                  pendingAiDraftAt: new Date(),
                },
              });
              await prisma.instagramMessage.create({
                data: {
                  shopId: shop.id,
                  conversationId: conv.id,
                  direction: "OUTBOUND",
                  senderType: "AI_ASSISTANT",
                  body: aiRes.reply,
                  mediaType: "TEXT",
                  deliveryStatus: "FAILED",
                  deliveryError: sendRes.error || "Meta dispatch failed",
                  sentAt: new Date(),
                },
              });
            }
          } else {
            await prisma.instagramConversation.update({
              where: { id: conv.id },
              data: {
                pendingAiDraft: aiRes.reply,
                pendingAiDraftAt: new Date(),
                ...(aiRes.priceApprovalRequired
                  ? { status: "WAITING_FOR_OWNER" }
                  : {}),
              },
            });
          }
        }
      }

      // 2. Post Comments Webhook Events (`field === "comments"`)
      for (const change of entry.changes ?? []) {
        if (change.field !== "comments") continue;
        const val = change.value;
        const commentId = val?.id?.trim();
        const text = val?.text?.trim();
        if (!commentId || !text) continue;

        const commentKey = `ig_comment:${shop.id}:${commentId}`;
        const claimed = await claimIdempotentEvent({
          shopId: shop.id,
          eventKey: commentKey,
          eventType: "COMMENT",
          payloadSummary: text.slice(0, 140),
        });
        if (!claimed) {
          duplicateSkipped += 1;
          continue;
        }

        const parsedTime =
          typeof val?.timestamp === "number"
            ? new Date(val.timestamp * 1000)
            : val?.timestamp
              ? new Date(val.timestamp)
              : new Date();

        await prisma.instagramComment.upsert({
          where: {
            shopId_igCommentId: { shopId: shop.id, igCommentId: commentId },
          },
          update: {
            text,
            commenterIgId: val?.from?.id ?? undefined,
            commenterUsername: val?.from?.username ?? undefined,
          },
          create: {
            shopId: shop.id,
            igCommentId: commentId,
            igMediaId: val?.media?.id ?? null,
            commenterIgId: val?.from?.id ?? null,
            commenterUsername: val?.from?.username ?? null,
            text,
            timestamp: Number.isNaN(parsedTime.getTime())
              ? new Date()
              : parsedTime,
            status: "OPEN",
          },
        });
        processedCount += 1;
      }
    }

    return Response.json({
      received: true,
      processed: processedCount,
      duplicateSkipped,
    });
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : "Failed to process webhook.";
    await recordSystemEvent({
      level: "ERROR",
      category: "WEBHOOK",
      summary: "Instagram webhook processing failed.",
      detail: errMsg,
    });
    try {
      await prisma.instagramWebhookEvent.create({
        data: {
          eventKey: `ig_err:${Date.now()}:${crypto.randomBytes(4).toString("hex")}`,
          eventType: "OTHER",
          status: "FAILED",
          errorMessage: errMsg.slice(0, 300),
        },
      });
    } catch {
      // ignore logging error
    }
    return Response.json(
      { error: "Failed to process Instagram webhook." },
      { status: 500 }
    );
  }
}
