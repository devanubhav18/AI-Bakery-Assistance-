import crypto from "node:crypto";
import { ensureDatabaseSeeded } from "@/lib/ensureSeeded";
import { recordSystemEvent } from "@/lib/logger";
import { checkBackendAiEntitlement } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { generateBakeryAiReply } from "@/lib/services/ai-assistant";
import {
  sendWhatsAppImageMessage,
  sendWhatsAppTextMessage,
  verifyWhatsAppSignature,
} from "@/lib/services/whatsapp";

/**
 * Meta WhatsApp Business Cloud API Webhook Verification
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!expectedToken) {
    return Response.json(
      { error: "WHATSAPP_VERIFY_TOKEN is not configured." },
      { status: 503 }
    );
  }

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new Response(challenge, { status: 200 });
  }

  return Response.json({ error: "Webhook verification failed." }, { status: 403 });
}

interface MetaWaWebhookPayload {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { profile?: { name?: string }; wa_id?: string }[];
        statuses?: {
          id?: string;
          status?: string;
          timestamp?: string;
          errors?: { title?: string; message?: string }[];
        }[];
        messages?: {
          id?: string;
          from?: string;
          to?: string;
          type?: string;
          timestamp?: string;
          text?: { body?: string };
          image?: { id?: string; caption?: string };
          video?: { id?: string; caption?: string };
          document?: { id?: string; caption?: string };
        }[];
        message_echoes?: {
          id?: string;
          from?: string;
          to?: string;
          type?: string;
          text?: { body?: string };
        }[];
      };
    }[];
  }[];
}

async function claimWaEvent(params: {
  shopId?: string;
  eventKey: string;
  eventType: "MESSAGE" | "SMB_ECHO" | "STATUS" | "HISTORY" | "OTHER";
  payloadSummary?: string;
  status?: "PROCESSED" | "IGNORED_DISABLED";
}): Promise<boolean> {
  try {
    await prisma.whatsAppWebhookEvent.create({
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
    return false;
  }
}

/**
 * Meta WhatsApp Business Cloud API & Coexistence Incoming Webhook Handler
 * Enforces HMAC-SHA256 validation, strict tenant routing, idempotent duplicate prevention,
 * backend SaaS membership entitlement verification, and the Shared Bakery AI Brain.
 */
export async function POST(request: Request) {
  await ensureDatabaseSeeded();
  const rawBody = await request.text();
  const sig = request.headers.get("x-hub-signature-256");

  const sigCheck = verifyWhatsAppSignature(rawBody, sig);
  if (!sigCheck.valid) {
    if (sigCheck.reason === "MISSING_SECRET") {
      return Response.json(
        {
          error:
            "WHATSAPP_APP_SECRET (or META_APP_SECRET) is required for webhook signature verification.",
        },
        { status: 503 }
      );
    }
    return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: MetaWaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWaWebhookPayload;
  } catch {
    return Response.json(
      { error: "Invalid WhatsApp webhook JSON." },
      { status: 400 }
    );
  }

  let processed = 0;
  let duplicateSkipped = 0;

  try {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const val = change.value;
        const phoneNumId = val?.metadata?.phone_number_id?.trim();
        if (!phoneNumId) continue;

        // Strict multi-tenant isolation: match ONLY the shop owning this WhatsApp Phone Number ID.
        const shop = await prisma.shop.findFirst({
          where: {
            isActive: true,
            OR: [
              { whatsappPhoneNumId: phoneNumId },
              {
                whatsappConnection: {
                  is: { phoneNumberId: phoneNumId },
                },
              },
            ],
          },
        });
        if (!shop) continue;

        // 1. Track Delivery & Read Statuses (`val.statuses`)
        for (const st of val?.statuses ?? []) {
          if (!st.id || !st.status) continue;
          const stKey = `wa_status:${shop.id}:${st.id}:${st.status.toUpperCase()}`;
          const claimed = await claimWaEvent({
            shopId: shop.id,
            eventKey: stKey,
            eventType: "STATUS",
            payloadSummary: `${st.id}:${st.status}`,
          });
          if (!claimed) {
            duplicateSkipped += 1;
            continue;
          }
          const normalized = st.status.toUpperCase();
          const mappedStatus =
            normalized === "DELIVERED"
              ? "DELIVERED"
              : normalized === "READ"
                ? "READ"
                : normalized === "FAILED"
                  ? "FAILED"
                  : "SENT";
          await prisma.whatsAppMessage.updateMany({
            where: { shopId: shop.id, waMessageId: st.id },
            data: {
              deliveryStatus: mappedStatus,
              ...(normalized === "FAILED" && st.errors?.[0]?.message
                ? { deliveryError: st.errors[0].message }
                : {}),
            },
          });
          processed += 1;
        }

        // 2. Coexistence Mobile App Message Echoes (`smb_message_echoes`)
        const echoMessages =
          change.field === "smb_message_echoes"
            ? val?.message_echoes ?? val?.messages ?? []
            : [];
        for (const echo of echoMessages) {
          const toPhone = echo.to?.trim();
          const echoText = echo.text?.body?.trim();
          if (!toPhone || !echoText) continue;

          const echoKey = `wa_echo:${shop.id}:${echo.id || crypto.createHash("sha1").update(echoText + toPhone).digest("hex").slice(0, 12)}`;
          const claimed = await claimWaEvent({
            shopId: shop.id,
            eventKey: echoKey,
            eventType: "SMB_ECHO",
            payloadSummary: echoText.slice(0, 140),
          });
          if (!claimed) {
            duplicateSkipped += 1;
            continue;
          }

          const cust = await prisma.customer.upsert({
            where: { shopId_phone: { shopId: shop.id, phone: toPhone } },
            update: { whatsappId: toPhone },
            create: {
              shopId: shop.id,
              fullName: `WhatsApp ${toPhone}`,
              phone: toPhone,
              whatsappId: toPhone,
            },
          });

          const conv = await prisma.whatsAppConversation.upsert({
            where: {
              shopId_waThreadId: { shopId: shop.id, waThreadId: `wa_${toPhone}` },
            },
            update: {
              lastMessageAt: new Date(),
              aiPaused: true, // Pause automated AI when owner replies manually via WhatsApp Business mobile app
            },
            create: {
              shopId: shop.id,
              customerId: cust.id,
              waThreadId: `wa_${toPhone}`,
              status: "OPEN",
              aiPaused: true,
            },
          });

          await prisma.whatsAppMessage.create({
            data: {
              shopId: shop.id,
              conversationId: conv.id,
              waMessageId: echo.id ?? null,
              direction: "OUTBOUND",
              senderType: "OWNER",
              body: echoText,
              mediaType: "TEXT",
              deliveryStatus: "SENT",
            },
          });
          processed += 1;
        }

        if (change.field === "smb_message_echoes") continue;

        // 3. Standard Inbound Customer Messages
        const messages = val?.messages ?? [];
        const contacts = val?.contacts ?? [];
        for (const msg of messages) {
          const fromPhone = msg.from?.trim();
          if (!fromPhone) continue;

          const msgType = (msg.type || "text").toLowerCase();
          const hasImage = msgType === "image" && Boolean(msg.image?.id);
          const hasVideo = msgType === "video" && Boolean(msg.video?.id);
          const bodyText =
            msg.text?.body?.trim() ||
            msg.image?.caption?.trim() ||
            msg.video?.caption?.trim() ||
            msg.document?.caption?.trim() ||
            (hasImage
              ? "[Customer sent a reference cake photo]"
              : hasVideo
                ? "[Customer sent a video attachment]"
                : "");
          if (!bodyText) continue;

          const dedupKey = msg.id
            ? `wa_msg:${shop.id}:${msg.id}`
            : `wa_msg_anon:${shop.id}:${fromPhone}:${msg.timestamp ?? Date.now()}:${crypto
                .createHash("sha1")
                .update(bodyText)
                .digest("hex")
                .slice(0, 12)}`;

          const claimed = await claimWaEvent({
            shopId: shop.id,
            eventKey: dedupKey,
            eventType: "MESSAGE",
            payloadSummary: bodyText.slice(0, 140),
          });
          if (!claimed) {
            duplicateSkipped += 1;
            continue;
          }

          const contact = contacts.find((c) => c.wa_id === fromPhone);
          const customerName =
            contact?.profile?.name?.trim() || `WhatsApp ${fromPhone}`;

          const customer = await prisma.customer.upsert({
            where: { shopId_phone: { shopId: shop.id, phone: fromPhone } },
            update: { whatsappId: fromPhone },
            create: {
              shopId: shop.id,
              fullName: customerName,
              phone: fromPhone,
              whatsappId: fromPhone,
            },
          });

          const waThreadId = `wa_${fromPhone}`;
          const now = new Date();
          const conversation = await prisma.whatsAppConversation.upsert({
            where: { shopId_waThreadId: { shopId: shop.id, waThreadId } },
            update: {
              unreadCount: { increment: 1 },
              lastMessageAt: now,
              lastInboundAt: now,
              status: hasImage ? "WAITING_FOR_OWNER" : "OPEN",
            },
            create: {
              shopId: shop.id,
              customerId: customer.id,
              waThreadId,
              status: hasImage ? "WAITING_FOR_OWNER" : "OPEN",
              unreadCount: 1,
              lastInboundAt: now,
            },
          });

          const mediaRef = hasImage
            ? `meta-wa-media://${msg.image?.id}`
            : hasVideo
              ? `meta-wa-media://${msg.video?.id}`
              : null;

          await prisma.whatsAppMessage.create({
            data: {
              shopId: shop.id,
              conversationId: conversation.id,
              waMessageId: msg.id ?? null,
              direction: "INBOUND",
              senderType: "CUSTOMER",
              body: bodyText,
              mediaUrl: mediaRef,
              mediaType: hasImage ? "IMAGE" : hasVideo ? "VIDEO" : "TEXT",
              deliveryStatus: "RECEIVED",
            },
          });
          processed += 1;

          // Check Backend Membership Entitlement, Manual App Mode & AI Automation Toggle before invoking Shared AI Brain
          const entitlement = await checkBackendAiEntitlement(shop.id);
          const isManualAppMode = shop.whatsappMessagingMode === "MANUAL_APP";
          if (!isManualAppMode && !conversation.aiPaused && entitlement.canTriggerAutoReply) {
            const history = await prisma.whatsAppMessage.findMany({
              where: { shopId: shop.id, conversationId: conversation.id },
              orderBy: { sentAt: "asc" },
              take: 10,
            });

            const aiRes = await generateBakeryAiReply({
              shopId: shop.id,
              customerMessage: bodyText,
              recentHistory: history.map((h) => ({
                senderType: h.senderType,
                body: h.body,
              })),
              channel: "WHATSAPP",
              hasReferenceImage: hasImage,
              referenceImageUrl: mediaRef,
              customerId: customer.id,
              conversationId: conversation.id,
              sourceMessageId: msg.id ?? dedupKey,
              enforceMembership: true,
            });

            if (aiRes.customCakeIntentDetected || aiRes.humanHandoverRequested) {
              await prisma.whatsAppConversation.update({
                where: { id: conversation.id },
                data: {
                  status: "WAITING_FOR_OWNER",
                  ...(aiRes.humanHandoverRequested ? { aiPaused: true } : {}),
                },
              });
            }

            if (aiRes.configured && aiRes.entitled !== false && aiRes.reply) {
              if (
                shop.aiReplyMode === "MANUAL_APPROVAL" ||
                aiRes.priceApprovalRequired
              ) {
                await prisma.whatsAppConversation.update({
                  where: { id: conversation.id },
                  data: {
                    pendingAiDraft: aiRes.reply,
                    pendingAiDraftAt: new Date(),
                    pendingAiMediaJson:
                      aiRes.mediaAttachments && aiRes.mediaAttachments.length > 0
                        ? JSON.stringify(aiRes.mediaAttachments)
                        : null,
                    status: aiRes.priceApprovalRequired
                      ? "WAITING_FOR_OWNER"
                      : undefined,
                  },
                });
              } else {
                const sentRes = await sendWhatsAppTextMessage(
                  fromPhone,
                  aiRes.reply,
                  {
                    shopId: shop.id,
                    conversationId: conversation.id,
                    lastInboundAt: now,
                    messageType: "FREE_FORM_REPLY",
                  }
                );
                if (sentRes.sent) {
                  await prisma.whatsAppMessage.create({
                    data: {
                      shopId: shop.id,
                      conversationId: conversation.id,
                      waMessageId: sentRes.waMessageId ?? null,
                      direction: "OUTBOUND",
                      senderType: "AI_ASSISTANT",
                      body: aiRes.reply,
                      mediaType: "TEXT",
                      deliveryStatus: "SENT",
                    },
                  });

                  // Send actual saved product images with name & price captions
                  for (const media of aiRes.mediaAttachments ?? []) {
                    const imgRes = await sendWhatsAppImageMessage(
                      fromPhone,
                      media.imageUrl,
                      media.caption,
                      {
                        shopId: shop.id,
                        conversationId: conversation.id,
                        lastInboundAt: now,
                        messageType: "FREE_FORM_REPLY",
                      }
                    );
                    if (imgRes.sent) {
                      await prisma.whatsAppMessage.create({
                        data: {
                          shopId: shop.id,
                          conversationId: conversation.id,
                          waMessageId: imgRes.waMessageId ?? null,
                          direction: "OUTBOUND",
                          senderType: "AI_ASSISTANT",
                          body: media.caption,
                          mediaUrl: media.imageUrl,
                          mediaType: "IMAGE",
                          deliveryStatus: "SENT",
                        },
                      });
                    }
                  }
                } else {
                  await prisma.whatsAppConversation.update({
                    where: { id: conversation.id },
                    data: {
                      pendingAiDraft: aiRes.reply,
                      pendingAiDraftAt: new Date(),
                      pendingAiMediaJson:
                        aiRes.mediaAttachments && aiRes.mediaAttachments.length > 0
                          ? JSON.stringify(aiRes.mediaAttachments)
                          : null,
                    },
                  });
                  await prisma.whatsAppMessage.create({
                    data: {
                      shopId: shop.id,
                      conversationId: conversation.id,
                      direction: "OUTBOUND",
                      senderType: "AI_ASSISTANT",
                      body: aiRes.reply,
                      mediaType: "TEXT",
                      deliveryStatus: "FAILED",
                      deliveryError:
                        sentRes.error || "WhatsApp Cloud dispatch failed.",
                    },
                  });
                }
              }
            }
          }
        }
      }
    }

    return Response.json({
      status: "ok",
      processed,
      duplicateSkipped,
    });
  } catch (error) {
    await recordSystemEvent({
      level: "ERROR",
      category: "WEBHOOK",
      summary: "WhatsApp webhook processing failed.",
      detail: error instanceof Error ? error.message : "Unknown webhook error",
    });
    return Response.json(
      { error: "Failed to process WhatsApp webhook." },
      { status: 500 }
    );
  }
}
