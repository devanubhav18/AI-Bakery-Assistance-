import {
  evaluateAiCatalogSearch,
  type AiCatalogItemView,
} from "@/lib/ai/catalogSearchHelpers";
import {
  checkPlanUsageQuotas,
  isAiMonthlyBudgetExceeded,
} from "@/lib/ai/cost-analytics";
import {
  getProviderDescriptor,
  invokeAiProviderAgent,
  resolveEffectiveAiConfig,
  type BakeryAiToolDefinition,
} from "@/lib/ai/providers";
import { formatCurrency } from "@/lib/currency";
import { checkBackendAiEntitlement, recordAiUsage } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { checkRateLimitDistributed } from "@/lib/rateLimit";
import { serializeCategory, serializeProduct } from "@/lib/serializers";
import type { AiPriceSharingMode, AiProductMediaAttachment } from "@/types/database";

export interface AiReplyResult {
  configured: boolean;
  entitled?: boolean;
  blockedReason?: string;
  reply?: string;
  customCakeIntentDetected?: boolean;
  humanHandoverRequested?: boolean;
  priceApprovalRequired?: boolean;
  createdCustomCakeId?: string;
  createdOrderId?: string;
  mediaAttachments?: AiProductMediaAttachment[];
  providerUsed?: string;
  configMode?: string;
  modelUsed?: string;
  visionSupported?: boolean;
  toolCallingSupported?: boolean;
  usedFallback?: boolean;
  errorCategory?: string;
  usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
  extractedCakeDraft?: {
    occasion?: string;
    flavorProfile?: string;
    servings?: number;
    tiers?: number;
    weight?: string;
    eventDate?: string;
    deliveryTime?: string;
    cakeMessage?: string;
    designNotes?: string;
    dietaryNotes?: string;
    deliveryPreference?: string;
  };
  error?: string;
}

/**
 * Deterministic backend guardrail ensuring AI replies NEVER leak numeric prices
 * when catalog price-sharing is disabled/approval-required or for custom cakes.
 */
export function sanitizeAssistantPricingOutput(params: {
  text: string;
  priceSharingMode: AiPriceSharingMode;
  isCustomCake: boolean;
}): { text: string; redacted: boolean } {
  if (!params.isCustomCake && params.priceSharingMode === "AUTO") {
    return { text: params.text, redacted: false };
  }

  const pricePattern =
    /(?:₹|rs\.?|inr|\$|usd|eur|€|£)\s*\d[\d,]*(?:\.\d{1,2})?/gi;
  if (!pricePattern.test(params.text)) {
    return { text: params.text, redacted: false };
  }

  const sanitized = params.text.replace(
    pricePattern,
    "[confirmed directly by our bakery owner]"
  );
  return { text: sanitized, redacted: true };
}

/**
 * Backend catalog query with strict tenant isolation and Module 6 price-visibility locks.
 * Missing/null/zero/custom-only/hidden prices are NEVER returned to the AI model.
 */
export async function searchTenantCatalogForAi(params: {
  shopId: string;
  currency: string;
  priceSharingMode: AiPriceSharingMode;
  query?: string;
  egglessOnly?: boolean;
  forWhatsapp?: boolean;
}): Promise<{
  requestedQuantity: number;
  effectiveQuery: string;
  items: AiCatalogItemView[];
  mediaAttachments: AiProductMediaAttachment[];
  hasMissingPriceMatch: boolean;
}> {
  const [rawProducts, rawCategories] = await Promise.all([
    prisma.product.findMany({
      where: { shopId: params.shopId },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: { orderBy: { sortOrder: "asc" } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({
      where: { shopId: params.shopId },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return evaluateAiCatalogSearch({
    products: rawProducts.map(serializeProduct),
    categories: rawCategories.map(serializeCategory),
    currency: params.currency,
    priceSharingMode: params.priceSharingMode,
    query: params.query,
    egglessOnly: params.egglessOnly,
    forWhatsapp: params.forWhatsapp ?? true,
  });
}

function getSharedBakeryTools(): BakeryAiToolDefinition[] {
  return [
    {
      name: "get_bakery_profile",
      description:
        "Retrieve this bakery tenant's verified address, opening hours, contact phone, delivery areas, pickup policy, and payment instructions.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
    {
      name: "search_bakery_catalog",
      description:
        "Search this bakery's real product catalog. Never guess prices: only quote priceDisplay if non-null.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Cake/pastry name, flavor, or keyword (optional)",
          },
          eggless_only: {
            type: "boolean",
            description: "Filter strictly to eggless items if requested",
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: "create_custom_cake_request",
      description:
        "Submit a customized/themed/photo cake inquiry to the bakery owner for quotation. NEVER quote or promise any price.",
      parameters: {
        type: "object",
        properties: {
          occasion: { type: "string" },
          flavorProfile: { type: "string" },
          weight: { type: "string" },
          servings: { type: "number" },
          tiers: { type: "number" },
          eventDate: { type: "string", description: "Required date (YYYY-MM-DD or text)" },
          deliveryTime: { type: "string" },
          cakeMessage: { type: "string" },
          designNotes: { type: "string" },
          dietaryNotes: { type: "string" },
          deliveryPreference: { type: "string", enum: ["PICKUP", "DELIVERY"] },
        },
        required: ["designNotes"],
        additionalProperties: false,
      },
    },
    {
      name: "create_catalog_order",
      description:
        "Create a standard catalog order ONLY after customer confirms the order summary and only for priced, available catalog items.",
      parameters: {
        type: "object",
        properties: {
          productId: { type: "string" },
          quantity: { type: "number" },
          selectedWeightOrFlavor: { type: "string" },
          customerName: { type: "string" },
          customerPhone: { type: "string" },
          fulfillmentType: { type: "string", enum: ["PICKUP", "DELIVERY"] },
          scheduledFor: { type: "string" },
          deliveryAddress: { type: "string" },
          customerNotes: { type: "string" },
          confirmedByCustomer: { type: "boolean" },
        },
        required: ["productId", "quantity", "fulfillmentType", "confirmedByCustomer"],
        additionalProperties: false,
      },
    },
    {
      name: "check_customer_orders",
      description: "Check order status for the current customer in this bakery.",
      parameters: {
        type: "object",
        properties: {
          orderNumber: { type: "string" },
        },
        additionalProperties: false,
      },
    },
    {
      name: "request_human_handover",
      description:
        "Pause automated AI replies for this conversation and notify the bakery owner/staff when the customer asks for a human or needs special help.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string" },
        },
        required: ["reason"],
        additionalProperties: false,
      },
    },
  ];
}

/**
 * ONE SHARED BAKERY AI BRAIN
 * Powers WhatsApp, Instagram DMs, and Manage Assistant Test Sandbox.
 *
 * Uses OpenAI Responses API + Function Calling by default (with Gemini fallback
 * if AI_PROVIDER="gemini" and OpenAI key is unset), strictly enforces:
 * - Backend SaaS Membership Entitlement
 * - Bakery-only topic restriction
 * - 3-mode catalog price protection (AUTO / HIDDEN / APPROVAL_REQUIRED)
 * - Owner-only custom cake pricing lock
 * - Per-tenant token & cost telemetry (AiUsageLog)
 */
export async function generateBakeryAiReply(params: {
  shopId: string;
  customerMessage: string;
  recentHistory?: { senderType: string; body: string }[];
  channel?: "WHATSAPP" | "INSTAGRAM" | "GENERAL" | "TEST_SANDBOX";
  hasReferenceImage?: boolean;
  referenceImageUrl?: string | null;
  customerId?: string;
  conversationId?: string;
  sourceMessageId?: string;
  enforceMembership?: boolean;
}): Promise<AiReplyResult> {
  const channelNorm: "WHATSAPP" | "INSTAGRAM" | "TEST_SANDBOX" =
    params.channel === "WHATSAPP"
      ? "WHATSAPP"
      : params.channel === "INSTAGRAM"
        ? "INSTAGRAM"
        : "TEST_SANDBOX";

  const entitlement = await checkBackendAiEntitlement(params.shopId);
  const shop = entitlement.shop;
  if (!shop) {
    return { configured: true, entitled: false, error: "Shop not found." };
  }

  const effectiveConfig = await resolveEffectiveAiConfig(shop);

  // Enforce SaaS entitlement in backend for real channel automation
  if (params.enforceMembership !== false) {
    if (!entitlement.entitledForAi) {
      await recordAiUsage({
        shopId: shop.id,
        channel: channelNorm,
        configMode: effectiveConfig.configMode,
        model: effectiveConfig.model,
        provider: effectiveConfig.provider,
        inputTokens: 0,
        outputTokens: 0,
        blockedByEntitlement: true,
        status: "BLOCKED_ENTITLEMENT",
        errorMessage: entitlement.reason,
        conversationId: params.conversationId,
      });
      return {
        configured: Boolean(effectiveConfig.apiKey),
        entitled: false,
        providerUsed: effectiveConfig.provider,
        configMode: effectiveConfig.configMode,
        modelUsed: effectiveConfig.model,
        blockedReason: entitlement.reason,
        error:
          entitlement.reason ||
          "Active paid membership entitlement is required for AI automation.",
      };
    }
  }

  if (
    effectiveConfig.configMode === "PLATFORM_MANAGED" &&
    !effectiveConfig.platformEnabled
  ) {
    return {
      configured: Boolean(effectiveConfig.apiKey),
      entitled: entitlement.entitledForAi,
      providerUsed: effectiveConfig.provider,
      configMode: effectiveConfig.configMode,
      modelUsed: effectiveConfig.model,
      blockedReason: "Platform AI engine is currently paused by the administrator.",
      error: "Platform AI engine is currently disabled by administrator.",
    };
  }

  if (!effectiveConfig.apiKey) {
    const desc = getProviderDescriptor(effectiveConfig.provider);
    return {
      configured: false,
      entitled: entitlement.entitledForAi,
      providerUsed: effectiveConfig.provider,
      configMode: effectiveConfig.configMode,
      modelUsed: effectiveConfig.model,
      error: `API key is not configured for ${desc.label} (${effectiveConfig.configMode}). Configure it in Manage Assistant -> AI Provider Settings.`,
    };
  }

  // Plan-level quotas: BYOK permission, allowed providers, monthly token & message caps
  const quotaCheck = await checkPlanUsageQuotas({
    shopId: shop.id,
    planTier: shop.planTier,
    provider: effectiveConfig.provider,
    configMode: effectiveConfig.configMode,
  });
  if (params.enforceMembership !== false && !quotaCheck.allowed) {
    return {
      configured: true,
      entitled: false,
      providerUsed: effectiveConfig.provider,
      configMode: effectiveConfig.configMode,
      modelUsed: effectiveConfig.model,
      blockedReason: quotaCheck.reason,
      error: quotaCheck.reason,
    };
  }

  // Monthly AI budget & pause protection
  const budgetCheck = await isAiMonthlyBudgetExceeded(shop.id);
  if (budgetCheck.exceeded) {
    const reason = `Monthly AI spending limit reached (₹${budgetCheck.monthlyInr} / ₹${budgetCheck.budgetInr}). AI automation paused cleanly.`;
    await recordAiUsage({
      shopId: shop.id,
      channel: channelNorm,
      configMode: effectiveConfig.configMode,
      model: effectiveConfig.model,
      provider: effectiveConfig.provider,
      inputTokens: 0,
      outputTokens: 0,
      status: "BLOCKED_BUDGET",
      errorMessage: reason,
      conversationId: params.conversationId,
    });
    return {
      configured: true,
      entitled: entitlement.entitledForAi,
      providerUsed: effectiveConfig.provider,
      configMode: effectiveConfig.configMode,
      modelUsed: effectiveConfig.model,
      blockedReason: reason,
      error: reason,
    };
  }

  // Per-shop sliding-window rate limiter
  const shopRate = await checkRateLimitDistributed({
    key: `ai:shop:${shop.id}`,
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (!shopRate.allowed) {
    const reason = `Rate limit reached (${shopRate.retryAfterSeconds}s retry). Protecting AI quota.`;
    await recordAiUsage({
      shopId: shop.id,
      channel: channelNorm,
      configMode: effectiveConfig.configMode,
      model: effectiveConfig.model,
      provider: effectiveConfig.provider,
      inputTokens: 0,
      outputTokens: 0,
      status: "BLOCKED_RATE_LIMIT",
      errorMessage: reason,
      conversationId: params.conversationId,
    });
    return {
      configured: true,
      entitled: entitlement.entitledForAi,
      providerUsed: effectiveConfig.provider,
      configMode: effectiveConfig.configMode,
      modelUsed: effectiveConfig.model,
      blockedReason: reason,
      error: reason,
    };
  }

  const priceSharingMode =
    (shop.aiPriceSharingMode as AiPriceSharingMode) || "HIDDEN";
  const currency = shop.currency || "INR";

  const greetingText = shop.aiGreetingMessage || shop.instagramGreeting || "";
  const hoursText = shop.instagramBusinessHours || shop.openingHours || "";

  const instructions = [
    `You are the official AI Bakery Assistant exclusively for "${shop.name}" on ${channelNorm}.`,
    `SUPPORTED LANGUAGES: ${shop.aiSupportedLanguages || "English, Hindi, Hinglish"}. Match the customer's language naturally.`,
    greetingText ? `BAKERY GREETING STYLE: "${greetingText}"` : "",
    shop.aiBusinessDescription ? `ABOUT THIS BAKERY: ${shop.aiBusinessDescription}` : "",
    hoursText ? `OPENING HOURS: ${hoursText}` : "",
    shop.aiFaqText ? `FREQUENTLY ASKED QUESTIONS:\n${shop.aiFaqText}` : "",
    params.hasReferenceImage
      ? `REFERENCE CAKE PHOTO ATTACHED BY CUSTOMER: The customer sent an image of a cake design (${params.referenceImageUrl || "attached"}). Classify as a CUSTOM CAKE REQUEST, call create_custom_cake_request, NEVER quote or guess any price, and politely ask for preferred weight/servings, flavor, and required date & time.`
      : "",
    ``,
    `MANDATORY BAKERY-ONLY POLICY:`,
    `1. Only answer questions related to "${shop.name}" bakery cakes, pastries, products, flavors, weights, availability, eggless/dietary options, address, opening hours, delivery/pickup, orders, custom cake inquiries, order status, and owner payment instructions.`,
    `2. Politely redirect any unrelated, personal, flirting, dating, or general chit-chat questions back to cakes and bakery orders. Example: "Hello! 😊 I'm the virtual assistant for ${shop.name}. I can help you with cakes, products and orders. What would you like to know?"`,
    `3. NEVER behave like a personal friend or general-purpose chatbot.`,
    ``,
    `STRICT PRICING, STOCK & CUSTOM CAKE RULES:`,
    `4. Call search_bakery_catalog before answering product/availability/price questions. ONLY share priceDisplay when it is non-null.`,
    `5. Never recommend or expose disabled or hidden products. If availabilityStatus is OUT_OF_STOCK, clearly inform the customer it is currently out of stock—never advertise out-of-stock items as available.`,
    `6. If priceDisplay is null or missing (MISSING_PRICE), NEVER invent, estimate, calculate per-kg, or borrow another product's price. Transfer the enquiry to the owner via request_human_handover and inform the customer the owner will confirm pricing.`,
    `7. QUANTITY & ORDER CONFIRMATION: When a customer specifies a quantity (e.g. "Send me five Dairy Milk"), show the item name, unit price (if allowed), quantity, and calculatedTotalDisplay, and explicitly ask for order confirmation BEFORE calling create_catalog_order. Never assume an order is confirmed just because the customer inquired.`,
    `8. CUSTOMIZED CAKES (theme cake, photo cake, custom tiers, personalized design, bespoke modifications): ALWAYS call create_custom_cake_request (collect available details without forcing every field), and NEVER state, guess, or estimate ANY price—even if customer mentions 500g, 1kg, or 2kg.`,
    `9. STANDARD ORDERS: Only call create_catalog_order with confirmedByCustomer=true AFTER the customer explicitly confirms the summary. Never place an order for out-of-stock items or items without a saved allowed price.`,
    `10. HUMAN HANDOVER: If the customer asks for a human/staff/owner, or if price is missing, call request_human_handover.`,
    `PRICE_SHARING_MODE FOR THIS BAKERY: ${priceSharingMode}.`,
  ]
    .filter(Boolean)
    .join("\n");

  const historyInput = (params.recentHistory ?? []).slice(-10).map((m) => ({
    role: m.senderType === "CUSTOMER" ? ("user" as const) : ("assistant" as const),
    content: m.body,
  }));

  let customCakeIntentDetected = Boolean(params.hasReferenceImage);
  let humanHandoverRequested = false;
  let priceApprovalRequired = false;
  let createdCustomCakeId: string | undefined;
  let createdOrderId: string | undefined;
  let extractedCakeDraft: AiReplyResult["extractedCakeDraft"];
  const collectedMediaMap = new Map<string, AiProductMediaAttachment>();

  const executeTool = async (
    name: string,
    rawArgs: Record<string, unknown>
  ): Promise<unknown> => {
    switch (name) {
      case "get_bakery_profile":
        return {
          bakeryName: shop.name,
          businessDescription:
            shop.aiBusinessDescription || shop.miniSiteAbout || "",
          address: shop.address || "Contact bakery for address",
          phone: shop.phone || undefined,
          email: shop.email,
          openingHours: hoursText || "Contact bakery for hours",
          deliveryAreas: shop.aiDeliveryAreas || "Ask bakery team for delivery coverage",
          pickupPolicy: shop.aiPickupPolicy || "Store pickup available",
          paymentInstructions:
            shop.aiPaymentInstructions || "Pay via link or counter after owner confirmation",
          businessPolicies: shop.aiBusinessPolicies || "",
          faq: shop.aiFaqText || "",
          currency,
        };

      case "search_bakery_catalog": {
        const searchRes = await searchTenantCatalogForAi({
          shopId: shop.id,
          currency,
          priceSharingMode,
          query: typeof rawArgs.query === "string" ? rawArgs.query : undefined,
          egglessOnly: Boolean(rawArgs.eggless_only),
          forWhatsapp: channelNorm === "WHATSAPP" || channelNorm === "TEST_SANDBOX",
        });
        if (priceSharingMode === "APPROVAL_REQUIRED" && searchRes.items.length > 0) {
          priceApprovalRequired = true;
        }
        if (searchRes.hasMissingPriceMatch && searchRes.items.length > 0) {
          humanHandoverRequested = true;
        }
        for (const media of searchRes.mediaAttachments) {
          if (!collectedMediaMap.has(media.productId) && collectedMediaMap.size < 5) {
            collectedMediaMap.set(media.productId, media);
          }
        }
        return {
          priceSharingMode,
          currency,
          requestedQuantity: searchRes.requestedQuantity,
          hasMissingPriceMatch: searchRes.hasMissingPriceMatch,
          products: searchRes.items.slice(0, 15),
        };
      }

      case "create_custom_cake_request": {
        customCakeIntentDetected = true;
        let customerId = params.customerId;
        if (!customerId) {
          const fallbackCustomer = await prisma.customer.upsert({
            where: {
              shopId_phone: {
                shopId: shop.id,
                phone: `ai:${params.conversationId || "sandbox"}`,
              },
            },
            update: {},
            create: {
              shopId: shop.id,
              fullName: `${channelNorm} Cake Inquiry Customer`,
              phone: `ai:${params.conversationId || "sandbox"}`,
            },
          });
          customerId = fallbackCustomer.id;
        }

        if (params.sourceMessageId) {
          const existingDup = await prisma.customCakeRequest.findFirst({
            where: {
              shopId: shop.id,
              source: channelNorm,
              sourceMessageId: params.sourceMessageId,
            },
          });
          if (existingDup) {
            createdCustomCakeId = existingDup.id;
            return {
              created: false,
              deduplicated: true,
              requestNumber: existingDup.requestNumber,
              status: existingDup.status,
              note: "Price CANNOT be given by AI; bakery owner will review and quote.",
            };
          }
        }

        const reqNum = `${channelNorm.slice(0, 2)}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
        const created = await prisma.customCakeRequest.create({
          data: {
            shopId: shop.id,
            customerId,
            requestNumber: reqNum,
            occasion:
              (typeof rawArgs.occasion === "string" && rawArgs.occasion.trim()) ||
              "Custom Cake Inquiry",
            flavorProfile:
              (typeof rawArgs.flavorProfile === "string" &&
                rawArgs.flavorProfile.trim()) ||
              "To be confirmed with owner",
            weight:
              typeof rawArgs.weight === "string" ? rawArgs.weight.trim() : null,
            servings: Number(rawArgs.servings) || 15,
            tiers: Number(rawArgs.tiers) || 1,
            eventDate:
              (typeof rawArgs.eventDate === "string" && rawArgs.eventDate.trim()) ||
              new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
                .toISOString()
                .slice(0, 10),
            deliveryTime:
              typeof rawArgs.deliveryTime === "string"
                ? rawArgs.deliveryTime.trim()
                : null,
            cakeMessage:
              typeof rawArgs.cakeMessage === "string"
                ? rawArgs.cakeMessage.trim()
                : null,
            designNotes:
              (typeof rawArgs.designNotes === "string" && rawArgs.designNotes) ||
              params.customerMessage,
            dietaryNotes:
              typeof rawArgs.dietaryNotes === "string"
                ? rawArgs.dietaryNotes.trim()
                : null,
            deliveryPreference:
              rawArgs.deliveryPreference === "DELIVERY" ? "DELIVERY" : "PICKUP",
            source: channelNorm === "TEST_SANDBOX" ? "DASHBOARD" : channelNorm,
            sourceMessageId: params.sourceMessageId ?? null,
            referenceImageUrlsJson: params.referenceImageUrl
              ? JSON.stringify([params.referenceImageUrl])
              : "[]",
            status: "NEEDS_OWNER_REVIEW",
          },
        });
        createdCustomCakeId = created.id;
        extractedCakeDraft = {
          occasion: created.occasion,
          flavorProfile: created.flavorProfile,
          weight: created.weight ?? undefined,
          servings: created.servings,
          tiers: created.tiers,
          eventDate: created.eventDate,
          deliveryTime: created.deliveryTime ?? undefined,
          cakeMessage: created.cakeMessage ?? undefined,
          designNotes: created.designNotes,
          dietaryNotes: created.dietaryNotes ?? undefined,
          deliveryPreference: created.deliveryPreference ?? undefined,
        };
        return {
          created: true,
          requestNumber: created.requestNumber,
          status: created.status,
          ruleReminder:
            "Owner review required. Do NOT quote or estimate any custom cake price.",
        };
      }

      case "create_catalog_order": {
        if (rawArgs.confirmedByCustomer !== true) {
          return {
            created: false,
            error: "Customer confirmation of order summary is required before creating the order.",
          };
        }
        const productId = String(rawArgs.productId || "");
        const qty = Math.round(Number(rawArgs.quantity || 1));
        if (!productId || !Number.isInteger(qty) || qty < 1) {
          return { created: false, error: "Invalid productId or quantity." };
        }

        const prod = await prisma.product.findFirst({
          where: { id: productId, shopId: shop.id },
        });
        if (!prod || !prod.isAvailable || !prod.showInWhatsapp) {
          return {
            created: false,
            error: "Product is unavailable, disabled for WhatsApp, or does not belong to this bakery.",
          };
        }
        if (prod.trackStock && prod.stockQty < qty) {
          return {
            created: false,
            error: `Insufficient stock for "${prod.name}" (available: ${prod.stockQty}, requested: ${qty}).`,
          };
        }
        if (
          !prod.allowAiPriceShare ||
          prod.isCustomOnly ||
          prod.priceOnRequest ||
          !Number.isFinite(prod.price) ||
          prod.price <= 0
        ) {
          humanHandoverRequested = true;
          return {
            created: false,
            error:
              "Product price is hidden, missing, or custom-only. Refer pricing confirmation to the bakery owner; never treat missing price as zero.",
          };
        }
        if (priceSharingMode !== "AUTO") {
          return {
            created: false,
            error:
              "Owner price approval or hidden-price policy prevents automated priced checkout. Forward to bakery owner.",
          };
        }

        const scheduledFor =
          (typeof rawArgs.scheduledFor === "string" && rawArgs.scheduledFor.trim()) ||
          new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const idemKey = `${channelNorm}:${params.conversationId || "sandbox"}:${prod.id}:${qty}:${scheduledFor}`;

        const existingOrder = await prisma.order.findFirst({
          where: { shopId: shop.id, idempotencyKey: idemKey },
        });
        if (existingOrder) {
          createdOrderId = existingOrder.id;
          return {
            created: false,
            deduplicated: true,
            orderNumber: existingOrder.orderNumber,
            totalAmountDisplay: formatCurrency(existingOrder.totalAmount, currency),
          };
        }

        let customerId = params.customerId;
        if (!customerId) {
          const phoneVal =
            (typeof rawArgs.customerPhone === "string" &&
              rawArgs.customerPhone.trim()) ||
            `ord:${params.conversationId || Date.now()}`;
          const cName =
            (typeof rawArgs.customerName === "string" &&
              rawArgs.customerName.trim()) ||
            "Bakery Customer";
          const cust = await prisma.customer.upsert({
            where: { shopId_phone: { shopId: shop.id, phone: phoneVal } },
            update: { fullName: cName },
            create: { shopId: shop.id, fullName: cName, phone: phoneVal },
          });
          customerId = cust.id;
        }

        const lineTotal = Number((prod.price * qty).toFixed(2));
        const orderNumber = `${channelNorm.slice(0, 2)}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
        const createdOrder = await prisma.order.create({
          data: {
            shopId: shop.id,
            customerId,
            orderNumber,
            source: channelNorm === "TEST_SANDBOX" ? "DASHBOARD" : channelNorm,
            status: "PENDING",
            fulfillmentType:
              rawArgs.fulfillmentType === "DELIVERY" ? "DELIVERY" : "PICKUP",
            scheduledFor,
            deliveryAddress:
              typeof rawArgs.deliveryAddress === "string"
                ? rawArgs.deliveryAddress.trim()
                : null,
            subtotal: lineTotal,
            deliveryFee: 0,
            discountAmount: 0,
            totalAmount: lineTotal,
            paymentStatus: "PENDING",
            idempotencyKey: idemKey,
            customerNotes: [
              typeof rawArgs.selectedWeightOrFlavor === "string"
                ? `Option: ${rawArgs.selectedWeightOrFlavor}`
                : "",
              typeof rawArgs.customerNotes === "string"
                ? rawArgs.customerNotes
                : "",
            ]
              .filter(Boolean)
              .join(" | "),
            items: {
              create: [
                {
                  shopId: shop.id,
                  productId: prod.id,
                  title: prod.name,
                  quantity: qty,
                  unitPrice: prod.price,
                  lineTotal,
                },
              ],
            },
          },
        });
        createdOrderId = createdOrder.id;
        return {
          created: true,
          orderNumber: createdOrder.orderNumber,
          totalAmountDisplay: formatCurrency(createdOrder.totalAmount, currency),
          paymentInstructions: shop.aiPaymentInstructions || undefined,
        };
      }

      case "check_customer_orders": {
        if (!params.customerId) {
          return { orders: [], note: "Customer record not linked yet." };
        }
        const orderNumber =
          typeof rawArgs.orderNumber === "string"
            ? rawArgs.orderNumber.trim()
            : undefined;
        const orders = await prisma.order.findMany({
          where: {
            shopId: shop.id,
            customerId: params.customerId,
            ...(orderNumber ? { orderNumber } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: 5,
        });
        return {
          orders: orders.map((o) => ({
            orderNumber: o.orderNumber,
            status: o.status,
            paymentStatus: o.paymentStatus,
            fulfillmentType: o.fulfillmentType,
            scheduledFor: o.scheduledFor,
            totalDisplay: formatCurrency(o.totalAmount, currency),
          })),
        };
      }

      case "request_human_handover":
        humanHandoverRequested = true;
        return {
          handoverActivated: true,
          reason:
            typeof rawArgs.reason === "string"
              ? rawArgs.reason
              : "Customer requested human staff",
        };

      default:
        return { error: `Unknown tool: ${name}` };
    }
  };

  try {
    const tools = getSharedBakeryTools();
    const fallbackCatalog = await searchTenantCatalogForAi({
      shopId: shop.id,
      currency,
      priceSharingMode,
      query: params.customerMessage,
      forWhatsapp: channelNorm === "WHATSAPP" || channelNorm === "TEST_SANDBOX",
    });

    const providerResult = await invokeAiProviderAgent({
      config: effectiveConfig,
      instructions,
      customerMessage: params.customerMessage,
      history: historyInput,
      tools,
      executeTool,
      hasReferenceImage: params.hasReferenceImage,
      referenceImageUrl: params.referenceImageUrl,
      fallbackCatalogJson: JSON.stringify(fallbackCatalog.items.slice(0, 15)),
    });

    if (!providerResult.ok) {
      await recordAiUsage({
        shopId: shop.id,
        channel: channelNorm,
        configMode: effectiveConfig.configMode,
        model: providerResult.modelUsed,
        provider: providerResult.providerUsed,
        inputTokens: providerResult.inputTokens,
        outputTokens: providerResult.outputTokens,
        status: "PROVIDER_ERROR",
        errorMessage: providerResult.error,
        conversationId: params.conversationId,
      });
      return {
        configured: providerResult.errorCategory !== "MISSING_KEY",
        entitled: entitlement.entitledForAi,
        providerUsed: providerResult.providerUsed,
        configMode: effectiveConfig.configMode,
        modelUsed: providerResult.modelUsed,
        visionSupported: providerResult.visionSupported,
        toolCallingSupported: providerResult.toolCallingSupported,
        errorCategory: providerResult.errorCategory,
        error: providerResult.error,
      };
    }

    // Apply deterministic post-output pricing guardrail across ALL providers
    const guarded = sanitizeAssistantPricingOutput({
      text: providerResult.replyText,
      priceSharingMode,
      isCustomCake: customCakeIntentDetected,
    });

    await recordAiUsage({
      shopId: shop.id,
      channel: channelNorm,
      configMode: effectiveConfig.configMode,
      model: providerResult.modelUsed,
      provider: providerResult.providerUsed,
      inputTokens: providerResult.inputTokens,
      outputTokens: providerResult.outputTokens,
      blockedByEntitlement: false,
      status: "SUCCESS",
      conversationId: params.conversationId,
    });

    return {
      configured: true,
      entitled: true,
      reply: guarded.text,
      customCakeIntentDetected,
      humanHandoverRequested,
      priceApprovalRequired:
        priceApprovalRequired ||
        (priceSharingMode === "APPROVAL_REQUIRED" && guarded.redacted),
      createdCustomCakeId,
      createdOrderId,
      mediaAttachments: Array.from(collectedMediaMap.values()),
      extractedCakeDraft,
      providerUsed: providerResult.providerUsed,
      configMode: effectiveConfig.configMode,
      modelUsed: providerResult.modelUsed,
      visionSupported: providerResult.visionSupported,
      toolCallingSupported: providerResult.toolCallingSupported,
      usedFallback: providerResult.usedFallback,
      usage: {
        inputTokens: providerResult.inputTokens,
        outputTokens: providerResult.outputTokens,
        totalTokens: providerResult.inputTokens + providerResult.outputTokens,
      },
    };
  } catch (err) {
    return {
      configured: true,
      entitled: entitlement.entitledForAi,
      providerUsed: effectiveConfig.provider,
      configMode: effectiveConfig.configMode,
      modelUsed: effectiveConfig.model,
      error:
        err instanceof Error ? err.message : "Failed to generate AI response.",
    };
  }
}
