import { requireApiSession } from "@/lib/auth";
import { checkBackendAiEntitlement } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { serializeShop } from "@/lib/serializers";

export async function PATCH(request: Request) {
  const auth = await requireApiSession(["OWNER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const shopId = auth.session.activeShopId;
  const body = (await request.json()) as {
    name?: string;
    email?: string;
    phone?: string;
    country?: string;
    currency?: string;
    timezone?: string;
    address?: string;
    planTier?: string;
    strictOwnerPricing?: boolean;
    websiteUrl?: string;
    websiteWidgetEnabled?: boolean;
    publicIntakeEnabled?: boolean;
    whatsappPhoneNumber?: string;
    whatsappPhoneNumId?: string;
    whatsappConnected?: boolean;
    instagramHandle?: string;
    instagramAccountId?: string;
    instagramConnected?: boolean;
    instagramEnabled?: boolean;
    instagramAiEnabled?: boolean;
    instagramReplyMode?: "MANUAL_APPROVAL" | "AUTO_REPLY";
    instagramGreeting?: string;
    instagramBusinessHours?: string;
    instagramHumanTakeoverDefault?: boolean;
    instagramNotifyOnDm?: boolean;
    instagramNotifyOnComment?: boolean;
    instagramNotifyOnCustomCake?: boolean;
    aiAutomationEnabled?: boolean;
    aiConfigMode?: "PLATFORM_MANAGED" | "BYOK";
    aiProvider?: string;
    aiModel?: string;
    aiCustomEndpoint?: string;
    aiMonthlyBudgetInr?: number;
    aiBudgetAlertPercent?: number;
    aiPauseOnBudgetLimit?: boolean;
    aiReplyMode?: "AUTO_REPLY" | "MANUAL_APPROVAL";
    aiPriceSharingMode?: "AUTO" | "HIDDEN" | "APPROVAL_REQUIRED";
    aiSupportedLanguages?: string;
    aiGreetingMessage?: string;
    aiBusinessDescription?: string;
    aiFaqText?: string;
    aiDeliveryAreas?: string;
    aiPickupPolicy?: string;
    aiPaymentInstructions?: string;
    aiBusinessPolicies?: string;
    whatsappMessagingMode?: "CLOUD_API" | "MANUAL_APP";
    waDisableMarketingMessages?: boolean;
    waDisableUnnecessaryTemplates?: boolean;
    waSupportWindowOnly?: boolean;
    waFreeServiceQuotaMonthly?: number;
    waMonthlyBudgetInr?: number;
    waBudgetAlertPercent?: number;
    waPauseOnBudgetLimit?: boolean;
    billingEmail?: string;
    taxId?: string;
    invoicePrefix?: string;
    logoUrl?: string;
    defaultGstRate?: number;
    gstEnabled?: boolean;
    gstInclusivePricing?: boolean;
    defaultTaxType?: "CGST_SGST" | "IGST";
    staffMaxDiscountPct?: number;
    invoiceFooterNote?: string;
    posPrintMode?: "AUTO_PRINT" | "ASK_BEFORE_PRINT" | "MANUAL_ONLY";
    autoPrintKitchenTicket?: boolean;
    autoPrintPackingSlip?: boolean;
    printTemplates?: unknown;
  };

  const existing = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!existing) {
    return Response.json({ error: "Shop not found." }, { status: 404 });
  }

  // Strict Backend Membership Guard:
  // Never allow activating paid AI automation from frontend PATCH alone.
  if (body.aiAutomationEnabled === true) {
    const entitlement = await checkBackendAiEntitlement(shopId);
    if (!entitlement.entitledForAi) {
      return Response.json(
        {
          error:
            entitlement.reason ||
            "Active Pro or Enterprise membership is required before enabling AI automation.",
        },
        { status: 403 }
      );
    }
  }

  if (
    body.planTier !== undefined &&
    body.planTier !== existing.planTier &&
    body.planTier !== "STARTER"
  ) {
    return Response.json(
      {
        error:
          "Upgrading to a paid AI membership plan requires checkout via /api/membership/checkout.",
      },
      { status: 402 }
    );
  }

  const nextName = body.name !== undefined ? body.name.trim() : existing.name;
  const nextEmail =
    body.email !== undefined ? body.email.trim() : existing.email;

  if (!nextName || !nextEmail) {
    return Response.json(
      { error: "Bakery name and email are required." },
      { status: 400 }
    );
  }

  const nextWaNumId =
    body.whatsappPhoneNumId !== undefined
      ? body.whatsappPhoneNumId.trim() || null
      : existing.whatsappPhoneNumId;
  const nextIgAccountId =
    body.instagramAccountId !== undefined
      ? body.instagramAccountId.trim() || null
      : existing.instagramAccountId;

  // Prevent another tenant from claiming an already-bound WhatsApp/Instagram ID
  if (nextWaNumId) {
    const conflict = await prisma.shop.findFirst({
      where: { whatsappPhoneNumId: nextWaNumId, id: { not: shopId } },
    });
    if (conflict) {
      return Response.json(
        {
          error:
            "That WhatsApp Phone Number ID is already connected to another bakery tenant.",
        },
        { status: 409 }
      );
    }
  }

  if (nextIgAccountId) {
    const conflict = await prisma.shop.findFirst({
      where: { instagramAccountId: nextIgAccountId, id: { not: shopId } },
    });
    if (conflict) {
      return Response.json(
        {
          error:
            "That Instagram Account ID is already connected to another bakery tenant.",
        },
        { status: 409 }
      );
    }
  }

  const updated = await prisma.shop.update({
    where: { id: shopId },
    data: {
      name: nextName,
      email: nextEmail,
      phone:
        body.phone !== undefined ? body.phone.trim() || null : existing.phone,
      country:
        body.country !== undefined
          ? body.country.trim() || "India"
          : existing.country,
      currency:
        body.currency !== undefined
          ? body.currency.trim() || "INR"
          : existing.currency,
      timezone:
        body.timezone !== undefined
          ? body.timezone.trim() || "Asia/Kolkata"
          : existing.timezone,
      planTier:
        body.planTier === "STARTER" ? "STARTER" : existing.planTier,
      ...(body.planTier === "STARTER" && existing.planTier !== "STARTER"
        ? { aiEntitlementActive: false, aiAutomationEnabled: false }
        : {}),
      address:
        body.address !== undefined
          ? body.address.trim() || null
          : existing.address,
      strictOwnerPricing:
        body.strictOwnerPricing ?? existing.strictOwnerPricing,
      websiteUrl:
        body.websiteUrl !== undefined
          ? body.websiteUrl.trim() || null
          : existing.websiteUrl,
      websiteWidgetEnabled:
        body.websiteWidgetEnabled ?? existing.websiteWidgetEnabled,
      publicIntakeEnabled:
        body.publicIntakeEnabled ?? existing.publicIntakeEnabled,
      whatsappPhoneNumber:
        body.whatsappPhoneNumber !== undefined
          ? body.whatsappPhoneNumber.trim() || null
          : existing.whatsappPhoneNumber,
      whatsappPhoneNumId: nextWaNumId,
      whatsappConnected:
        body.whatsappConnected ?? Boolean(nextWaNumId || existing.whatsappConnected),
      instagramHandle:
        body.instagramHandle !== undefined
          ? body.instagramHandle.trim() || null
          : existing.instagramHandle,
      instagramAccountId: nextIgAccountId,
      instagramConnected:
        body.instagramConnected === false ? false : existing.instagramConnected,
      instagramEnabled:
        typeof body.instagramEnabled === "boolean"
          ? body.instagramEnabled
          : existing.instagramEnabled,
      instagramAiEnabled:
        typeof body.instagramAiEnabled === "boolean"
          ? body.instagramAiEnabled
          : existing.instagramAiEnabled,
      instagramReplyMode:
        body.instagramReplyMode === "AUTO_REPLY" ||
        body.instagramReplyMode === "MANUAL_APPROVAL"
          ? body.instagramReplyMode
          : existing.instagramReplyMode,
      instagramGreeting:
        body.instagramGreeting !== undefined
          ? body.instagramGreeting.trim() || null
          : existing.instagramGreeting,
      instagramBusinessHours:
        body.instagramBusinessHours !== undefined
          ? body.instagramBusinessHours.trim() || null
          : existing.instagramBusinessHours,
      instagramHumanTakeoverDefault:
        typeof body.instagramHumanTakeoverDefault === "boolean"
          ? body.instagramHumanTakeoverDefault
          : existing.instagramHumanTakeoverDefault,
      instagramNotifyOnDm:
        typeof body.instagramNotifyOnDm === "boolean"
          ? body.instagramNotifyOnDm
          : existing.instagramNotifyOnDm,
      instagramNotifyOnComment:
        typeof body.instagramNotifyOnComment === "boolean"
          ? body.instagramNotifyOnComment
          : existing.instagramNotifyOnComment,
      instagramNotifyOnCustomCake:
        typeof body.instagramNotifyOnCustomCake === "boolean"
          ? body.instagramNotifyOnCustomCake
          : existing.instagramNotifyOnCustomCake,
      aiAutomationEnabled:
        typeof body.aiAutomationEnabled === "boolean"
          ? body.aiAutomationEnabled
          : existing.aiAutomationEnabled,
      aiConfigMode:
        body.aiConfigMode === "BYOK" || body.aiConfigMode === "PLATFORM_MANAGED"
          ? body.aiConfigMode
          : existing.aiConfigMode,
      aiProvider:
        body.aiProvider !== undefined &&
        ["openai", "gemini", "deepseek", "claude", "groq", "custom_openai", "self_hosted"].includes(
          body.aiProvider
        )
          ? body.aiProvider
          : existing.aiProvider,
      aiModel:
        body.aiModel !== undefined
          ? body.aiModel.trim() || "gpt-4.1-mini"
          : existing.aiModel,
      aiCustomEndpoint:
        body.aiCustomEndpoint !== undefined
          ? body.aiCustomEndpoint.trim() || null
          : existing.aiCustomEndpoint,
      aiMonthlyBudgetInr:
        body.aiMonthlyBudgetInr !== undefined &&
        Number.isFinite(Number(body.aiMonthlyBudgetInr)) &&
        Number(body.aiMonthlyBudgetInr) >= 0
          ? Number(body.aiMonthlyBudgetInr)
          : existing.aiMonthlyBudgetInr,
      aiBudgetAlertPercent:
        body.aiBudgetAlertPercent !== undefined &&
        Number.isFinite(Number(body.aiBudgetAlertPercent))
          ? Math.max(10, Math.min(100, Math.round(Number(body.aiBudgetAlertPercent))))
          : existing.aiBudgetAlertPercent,
      aiPauseOnBudgetLimit:
        typeof body.aiPauseOnBudgetLimit === "boolean"
          ? body.aiPauseOnBudgetLimit
          : existing.aiPauseOnBudgetLimit,
      aiReplyMode:
        body.aiReplyMode === "AUTO_REPLY" ||
        body.aiReplyMode === "MANUAL_APPROVAL"
          ? body.aiReplyMode
          : existing.aiReplyMode,
      aiPriceSharingMode:
        body.aiPriceSharingMode === "AUTO" ||
        body.aiPriceSharingMode === "HIDDEN" ||
        body.aiPriceSharingMode === "APPROVAL_REQUIRED"
          ? body.aiPriceSharingMode
          : existing.aiPriceSharingMode,
      aiSupportedLanguages:
        body.aiSupportedLanguages !== undefined
          ? body.aiSupportedLanguages.trim() || "English, Hindi, Hinglish"
          : existing.aiSupportedLanguages,
      aiGreetingMessage:
        body.aiGreetingMessage !== undefined
          ? body.aiGreetingMessage.trim() || null
          : existing.aiGreetingMessage,
      aiBusinessDescription:
        body.aiBusinessDescription !== undefined
          ? body.aiBusinessDescription.trim() || null
          : existing.aiBusinessDescription,
      aiFaqText:
        body.aiFaqText !== undefined
          ? body.aiFaqText.trim() || null
          : existing.aiFaqText,
      aiDeliveryAreas:
        body.aiDeliveryAreas !== undefined
          ? body.aiDeliveryAreas.trim() || null
          : existing.aiDeliveryAreas,
      aiPickupPolicy:
        body.aiPickupPolicy !== undefined
          ? body.aiPickupPolicy.trim() || null
          : existing.aiPickupPolicy,
      aiPaymentInstructions:
        body.aiPaymentInstructions !== undefined
          ? body.aiPaymentInstructions.trim() || null
          : existing.aiPaymentInstructions,
      aiBusinessPolicies:
        body.aiBusinessPolicies !== undefined
          ? body.aiBusinessPolicies.trim() || null
          : existing.aiBusinessPolicies,
      whatsappMessagingMode:
        body.whatsappMessagingMode === "CLOUD_API" ||
        body.whatsappMessagingMode === "MANUAL_APP"
          ? body.whatsappMessagingMode
          : existing.whatsappMessagingMode,
      waDisableMarketingMessages:
        typeof body.waDisableMarketingMessages === "boolean"
          ? body.waDisableMarketingMessages
          : existing.waDisableMarketingMessages,
      waDisableUnnecessaryTemplates:
        typeof body.waDisableUnnecessaryTemplates === "boolean"
          ? body.waDisableUnnecessaryTemplates
          : existing.waDisableUnnecessaryTemplates,
      waSupportWindowOnly:
        typeof body.waSupportWindowOnly === "boolean"
          ? body.waSupportWindowOnly
          : existing.waSupportWindowOnly,
      waFreeServiceQuotaMonthly:
        body.waFreeServiceQuotaMonthly !== undefined &&
        Number.isFinite(Number(body.waFreeServiceQuotaMonthly)) &&
        Number(body.waFreeServiceQuotaMonthly) >= 0
          ? Math.round(Number(body.waFreeServiceQuotaMonthly))
          : existing.waFreeServiceQuotaMonthly,
      waMonthlyBudgetInr:
        body.waMonthlyBudgetInr !== undefined &&
        Number.isFinite(Number(body.waMonthlyBudgetInr)) &&
        Number(body.waMonthlyBudgetInr) >= 0
          ? Number(body.waMonthlyBudgetInr)
          : existing.waMonthlyBudgetInr,
      waBudgetAlertPercent:
        body.waBudgetAlertPercent !== undefined &&
        Number.isFinite(Number(body.waBudgetAlertPercent))
          ? Math.max(10, Math.min(100, Math.round(Number(body.waBudgetAlertPercent))))
          : existing.waBudgetAlertPercent,
      waPauseOnBudgetLimit:
        typeof body.waPauseOnBudgetLimit === "boolean"
          ? body.waPauseOnBudgetLimit
          : existing.waPauseOnBudgetLimit,
      billingEmail:
        body.billingEmail !== undefined
          ? body.billingEmail.trim() || null
          : existing.billingEmail,
      taxId:
        body.taxId !== undefined ? body.taxId.trim() || null : existing.taxId,
      invoicePrefix:
        body.invoicePrefix !== undefined
          ? body.invoicePrefix.trim() || "INV"
          : existing.invoicePrefix,
      logoUrl:
        body.logoUrl !== undefined
          ? body.logoUrl.trim() || null
          : existing.logoUrl,
      defaultGstRate:
        body.defaultGstRate !== undefined &&
        Number.isFinite(Number(body.defaultGstRate)) &&
        Number(body.defaultGstRate) >= 0
          ? Number(body.defaultGstRate)
          : existing.defaultGstRate,
      gstEnabled:
        typeof body.gstEnabled === "boolean"
          ? body.gstEnabled
          : existing.gstEnabled,
      gstInclusivePricing:
        typeof body.gstInclusivePricing === "boolean"
          ? body.gstInclusivePricing
          : existing.gstInclusivePricing,
      defaultTaxType:
        body.defaultTaxType === "IGST" || body.defaultTaxType === "CGST_SGST"
          ? body.defaultTaxType
          : existing.defaultTaxType,
      staffMaxDiscountPct:
        body.staffMaxDiscountPct !== undefined &&
        Number.isFinite(Number(body.staffMaxDiscountPct))
          ? Math.max(0, Math.min(100, Number(body.staffMaxDiscountPct)))
          : existing.staffMaxDiscountPct,
      invoiceFooterNote:
        body.invoiceFooterNote !== undefined
          ? body.invoiceFooterNote.trim() || null
          : existing.invoiceFooterNote,
      posPrintMode:
        body.posPrintMode === "AUTO_PRINT" ||
        body.posPrintMode === "ASK_BEFORE_PRINT" ||
        body.posPrintMode === "MANUAL_ONLY"
          ? body.posPrintMode
          : existing.posPrintMode,
      autoPrintKitchenTicket:
        typeof body.autoPrintKitchenTicket === "boolean"
          ? body.autoPrintKitchenTicket
          : existing.autoPrintKitchenTicket,
      autoPrintPackingSlip:
        typeof body.autoPrintPackingSlip === "boolean"
          ? body.autoPrintPackingSlip
          : existing.autoPrintPackingSlip,
      printTemplatesJson:
        body.printTemplates !== undefined
          ? JSON.stringify(body.printTemplates)
          : existing.printTemplatesJson,
    },
  });

  return Response.json({ shop: serializeShop(updated) });
}
