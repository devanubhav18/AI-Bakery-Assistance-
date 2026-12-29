import { formatTimeIN } from "@/lib/currency";
import { decryptSecret, maskSecretTail } from "@/lib/crypto";
import type {
  BillingCounter as PrismaBillingCounter,
  Category as PrismaCategory,
  CouponOffer as PrismaCouponOffer,
  CustomCakeRequest as PrismaCustomCake,
  Customer as PrismaCustomer,
  InstagramComment as PrismaIgComment,
  InstagramConnection as PrismaIgConnection,
  InstagramConversation as PrismaIgConv,
  InstagramMessage as PrismaIgMsg,
  Invoice as PrismaInvoice,
  InvoiceItem as PrismaInvoiceItem,
  InvoicePayment as PrismaInvoicePayment,
  Order as PrismaOrder,
  OrderItem as PrismaOrderItem,
  Payment as PrismaPayment,
  PosAuditLog as PrismaPosAuditLog,
  PrintJob as PrismaPrintJob,
  PrinterBridgeDevice as PrismaPrinterBridge,
  PrinterProfile as PrismaPrinterProfile,
  PrinterRoutingRule as PrismaPrinterRoute,
  Product as PrismaProduct,
  ProductImage as PrismaProductImage,
  ProductVariant as PrismaProductVariant,
  Quotation as PrismaQuotation,
  SaasCoupon as PrismaSaasCoupon,
  SaasNotificationLog as PrismaSaasNotifLog,
  SaasNotificationTemplate as PrismaSaasNotifTmpl,
  SaasPlan as PrismaSaasPlan,
  SaasPlanPriceHistory as PrismaSaasPlanPriceHist,
  SaasPlatformPolicy as PrismaSaasPolicy,
  SaasSubscriptionAudit as PrismaSaasSubAudit,
  Shop as PrismaShop,
  StockMovement as PrismaStockMovement,
  UniversalCategory as PrismaUniversalCategory,
  UniversalProduct as PrismaUniversalProduct,
  WebsiteIntegration as PrismaWebsiteIntegration,
  WhatsAppConnection as PrismaWaConnection,
  WhatsAppConversation as PrismaConv,
  WhatsAppMessage as PrismaMsg,
  MembershipTransaction as PrismaMembershipTx,
  PlatformAiConfig as PrismaPlatformAiConfig,
  SecurityAuditLog as PrismaSecurityAuditLog,
} from "@prisma/client";
import type {
  AiConfigMode,
  AiProviderId,
  BillingCounter,
  Category,
  ConversationStatus,
  CouponOfferView,
  CustomAuthMethod,
  CustomCakeRequest,
  CustomCakeStatus,
  Customer,
  DiscountKind,
  FulfillmentType,
  GstTaxType,
  InstagramCategoryTag,
  InstagramComment,
  InstagramCommentStatus,
  InstagramConnectionStatus,
  InstagramConnectionView,
  InstagramConversation,
  InstagramConversationStatus,
  InstagramDeliveryStatus,
  InstagramMediaType,
  InstagramOAuthProvider,
  InstagramReplyMode,
  Invoice,
  InvoiceStatus,
  InvoiceType,
  MessageDirection,
  MessageSenderType,
  MiniSiteTheme,
  Order,
  OrderSource,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  PosPaymentMethod,
  PosPrintMode,
  PlatformAiConfigView,
  PosAuditLogView,
  PrintDocumentType,
  PrintJobStatus,
  PrintJobView,
  PrintTemplatesSettings,
  PrinterBridgeDeviceView,
  PrinterConnectionType,
  PrinterDeviceStatus,
  PrinterPaperSize,
  PrinterProfileView,
  PrinterRoleType,
  PrinterRoutingRuleView,
  Product,
  ProductVariant,
  QuotationStatus,
  SaasBillingCycle,
  SaasCouponView,
  SaasNotificationLogView,
  SaasNotificationTemplateView,
  SaasPlanFeatures,
  SaasPlanLimits,
  SaasPlanPriceHistoryView,
  SaasPlanView,
  SaasPlatformPolicyView,
  SaasSubscriptionAuditView,
  SecurityAuditLogView,
  Shop,
  StockMovementView,
  UniversalCategoryView,
  UniversalProductVariantPreset,
  UniversalProductView,
  WebsiteIntegrationView,
  WebsiteLayout,
  WebsiteOrderFieldMap,
  WebsitePlatform,
  WebsiteProductFieldMap,
  WhatsAppConnectionStatus,
  WhatsAppConnectionView,
  WhatsAppConversation,
  WhatsAppMessagingMode,
  WhatsAppOnboardingMode,
  MembershipTransactionView,
} from "@/types/database";

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseJsonSafe<T>(raw?: string | null): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

export function serializeShop(s: PrismaShop): Shop {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    email: s.email,
    phone: s.phone ?? undefined,
    country: s.country || "India",
    currency: s.currency || "INR",
    timezone: s.timezone || "Asia/Kolkata",
    address: s.address ?? undefined,
    planTier: s.planTier,
    isActive: s.isActive,
    strictOwnerPricing: s.strictOwnerPricing,
    membershipStatus:
      (s.membershipStatus as Shop["membershipStatus"]) || "PENDING_PAYMENT",
    membershipPaidAt: s.membershipPaidAt?.toISOString(),
    membershipExpiresAt: s.membershipExpiresAt?.toISOString(),
    membershipGraceEndsAt: s.membershipGraceEndsAt?.toISOString(),
    membershipCancelledAt: s.membershipCancelledAt?.toISOString(),
    activePlanId: s.activePlanId ?? undefined,
    activePlanCode: s.activePlanCode ?? undefined,
    lockedPriceInr: s.lockedPriceInr ?? undefined,
    lockedDurationDays: s.lockedDurationDays ?? undefined,
    autoRenewEnabled: s.autoRenewEnabled,
    renewalMandateStatus: s.renewalMandateStatus || "NONE",
    pendingPlanCode: s.pendingPlanCode ?? undefined,
    scheduledChangeAt: s.scheduledChangeAt?.toISOString(),
    trialUsed: s.trialUsed,
    trialStartedAt: s.trialStartedAt?.toISOString(),
    trialExpiresAt: s.trialExpiresAt?.toISOString(),
    trialRevoked: s.trialRevoked,
    aiEntitlementActive: s.aiEntitlementActive,
    aiAutomationEnabled: s.aiAutomationEnabled,
    aiConfigMode: (s.aiConfigMode as AiConfigMode) || "PLATFORM_MANAGED",
    aiProvider: (s.aiProvider as AiProviderId) || "openai",
    aiModel: s.aiModel || "gpt-4.1-mini",
    hasAiApiKey: Boolean(s.aiApiKeyEnc),
    aiApiKeyMask: s.aiApiKeyMask ?? undefined,
    aiCustomEndpoint: s.aiCustomEndpoint ?? undefined,
    aiAllowFallback: s.aiAllowFallback,
    aiFallbackProvider: (s.aiFallbackProvider as AiProviderId) || undefined,
    aiFallbackModel: s.aiFallbackModel ?? undefined,
    aiLastTestedAt: s.aiLastTestedAt?.toISOString(),
    aiLastTestStatus: s.aiLastTestStatus ?? undefined,
    aiLastTestError: s.aiLastTestError ?? undefined,
    aiMonthlyBudgetInr: s.aiMonthlyBudgetInr,
    aiBudgetAlertPercent: s.aiBudgetAlertPercent,
    aiPauseOnBudgetLimit: s.aiPauseOnBudgetLimit,
    aiReplyMode:
      (s.aiReplyMode as InstagramReplyMode) || "MANUAL_APPROVAL",
    aiPriceSharingMode:
      (s.aiPriceSharingMode as Shop["aiPriceSharingMode"]) || "HIDDEN",
    aiSupportedLanguages:
      s.aiSupportedLanguages || "English, Hindi, Hinglish",
    aiGreetingMessage: s.aiGreetingMessage ?? undefined,
    aiBusinessDescription: s.aiBusinessDescription ?? undefined,
    aiFaqText: s.aiFaqText ?? undefined,
    aiDeliveryAreas: s.aiDeliveryAreas ?? undefined,
    aiPickupPolicy: s.aiPickupPolicy ?? undefined,
    aiPaymentInstructions: s.aiPaymentInstructions ?? undefined,
    aiBusinessPolicies: s.aiBusinessPolicies ?? undefined,
    whatsappMessagingMode:
      (s.whatsappMessagingMode as WhatsAppMessagingMode) || "CLOUD_API",
    waDisableMarketingMessages: s.waDisableMarketingMessages,
    waDisableUnnecessaryTemplates: s.waDisableUnnecessaryTemplates,
    waSupportWindowOnly: s.waSupportWindowOnly,
    waFreeServiceQuotaMonthly: s.waFreeServiceQuotaMonthly,
    waMonthlyBudgetInr: s.waMonthlyBudgetInr,
    waBudgetAlertPercent: s.waBudgetAlertPercent,
    waPauseOnBudgetLimit: s.waPauseOnBudgetLimit,
    websiteUrl: s.websiteUrl ?? undefined,
    websiteWidgetEnabled: s.websiteWidgetEnabled,
    publicIntakeEnabled: s.publicIntakeEnabled,
    miniSiteEnabled: s.miniSiteEnabled,
    miniSiteHeadline: s.miniSiteHeadline ?? undefined,
    miniSiteAbout: s.miniSiteAbout ?? undefined,
    miniSiteHeroImageUrl: s.miniSiteHeroImageUrl ?? undefined,
    miniSiteTheme: s.miniSiteTheme as MiniSiteTheme,
    miniSitePrimaryColor: s.miniSitePrimaryColor,
    miniSiteAccentColor: s.miniSiteAccentColor,
    miniSiteShowPrices: s.miniSiteShowPrices,
    miniSiteAllowOrders: s.miniSiteAllowOrders,
    openingHours: s.openingHours ?? undefined,
    facebookUrl: s.facebookUrl ?? undefined,
    youtubeUrl: s.youtubeUrl ?? undefined,
    websiteLayout: (s.websiteLayout as WebsiteLayout) || "CLASSIC_GRID",
    footerText: s.footerText ?? undefined,
    storefrontViews: s.storefrontViews,
    whatsappPhoneNumber: s.whatsappPhoneNumber ?? undefined,
    whatsappPhoneNumId: s.whatsappPhoneNumId ?? undefined,
    whatsappConnected: s.whatsappConnected,
    instagramHandle: s.instagramHandle ?? undefined,
    instagramAccountId: s.instagramAccountId ?? undefined,
    instagramConnected: s.instagramConnected,
    instagramEnabled: s.instagramEnabled,
    instagramAiEnabled: s.instagramAiEnabled,
    instagramReplyMode:
      (s.instagramReplyMode as InstagramReplyMode) || "MANUAL_APPROVAL",
    instagramGreeting: s.instagramGreeting ?? undefined,
    instagramBusinessHours: s.instagramBusinessHours ?? undefined,
    instagramHumanTakeoverDefault: s.instagramHumanTakeoverDefault,
    instagramNotifyOnDm: s.instagramNotifyOnDm,
    instagramNotifyOnComment: s.instagramNotifyOnComment,
    instagramNotifyOnCustomCake: s.instagramNotifyOnCustomCake,
    logoUrl: s.logoUrl ?? undefined,
    billingEmail: s.billingEmail ?? undefined,
    taxId: s.taxId ?? undefined,
    invoicePrefix: s.invoicePrefix,
    defaultGstRate: s.defaultGstRate,
    gstEnabled: s.gstEnabled,
    gstInclusivePricing: s.gstInclusivePricing,
    defaultTaxType:
      (s.defaultTaxType as "CGST_SGST" | "IGST") || "CGST_SGST",
    nextInvoiceSeq: s.nextInvoiceSeq,
    staffMaxDiscountPct: s.staffMaxDiscountPct,
    invoiceFooterNote: s.invoiceFooterNote ?? undefined,
    posPrintMode: (s.posPrintMode as PosPrintMode) || "ASK_BEFORE_PRINT",
    autoPrintKitchenTicket: s.autoPrintKitchenTicket,
    autoPrintPackingSlip: s.autoPrintPackingSlip,
    printTemplates: parsePrintTemplatesJson(s.printTemplatesJson),
  };
}

export function serializeBillingCounter(
  c: PrismaBillingCounter
): BillingCounter {
  return {
    id: c.id,
    shopId: c.shopId,
    name: c.name,
    registerCode: c.registerCode,
    printerName: c.printerName ?? undefined,
    paperWidthMm: c.paperWidthMm,
    autoPrintReceipt: c.autoPrintReceipt,
    isActive: c.isActive,
  };
}

export function serializeInvoice(
  inv: PrismaInvoice & {
    counter?: PrismaBillingCounter | null;
    items?: PrismaInvoiceItem[];
    payments?: PrismaInvoicePayment[];
  }
): Invoice {
  return {
    id: inv.id,
    shopId: inv.shopId,
    orderId: inv.orderId ?? undefined,
    counterId: inv.counterId ?? undefined,
    counterName: inv.counter?.name ?? undefined,
    customerId: inv.customerId ?? undefined,
    cashierUserId: inv.cashierUserId ?? undefined,
    cashierName: inv.cashierName ?? undefined,
    invoiceNumber: inv.invoiceNumber,
    invoiceType: inv.invoiceType as InvoiceType,
    orderSource: (inv.orderSource as OrderSource) || "POS",
    customerName: inv.customerName ?? undefined,
    customerPhone: inv.customerPhone ?? undefined,
    customerEmail: inv.customerEmail ?? undefined,
    title: inv.title,
    subtotal: inv.subtotal,
    discountType: (inv.discountType as DiscountKind) || "FIXED",
    discountValue: inv.discountValue,
    discountAmount: inv.discountAmount,
    couponCode: inv.couponCode ?? undefined,
    taxType: (inv.taxType as GstTaxType) || "CGST_SGST",
    taxInclusive: inv.taxInclusive,
    gstRate: inv.gstRate,
    cgstAmount: inv.cgstAmount,
    sgstAmount: inv.sgstAmount,
    igstAmount: inv.igstAmount,
    taxAmount: inv.taxAmount,
    totalAmount: inv.totalAmount,
    paidAmount: inv.paidAmount,
    balanceDue: inv.balanceDue,
    currency: inv.currency,
    paymentMethod: inv.paymentMethod as PosPaymentMethod,
    paymentReference: inv.paymentReference ?? undefined,
    status: inv.status as InvoiceStatus,
    refundReason: inv.refundReason ?? undefined,
    creditNoteNumber: inv.creditNoteNumber ?? undefined,
    refundedAt: inv.refundedAt?.toISOString(),
    dueDate: inv.dueDate ?? undefined,
    paidAt: inv.paidAt?.toISOString(),
    notes: inv.notes ?? undefined,
    items: (inv.items ?? []).map((item) => ({
      id: item.id,
      shopId: item.shopId,
      invoiceId: item.invoiceId,
      productId: item.productId ?? undefined,
      variantId: item.variantId ?? undefined,
      variantName: item.variantName ?? undefined,
      title: item.title,
      description: item.description ?? undefined,
      weight: item.weight ?? undefined,
      notes: item.notes ?? undefined,
      isCustomCake: item.isCustomCake,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      catalogPrice: item.catalogPrice ?? undefined,
      unitCostSnapshot: item.unitCostSnapshot ?? undefined,
      discountAmount: item.discountAmount,
      gstRate: item.gstRate,
      taxAmount: item.taxAmount,
      lineTotal: item.lineTotal,
    })),
    payments: (inv.payments ?? []).map((pay) => ({
      id: pay.id,
      shopId: pay.shopId,
      invoiceId: pay.invoiceId,
      method: pay.method,
      amount: pay.amount,
      reference: pay.reference ?? undefined,
      status: pay.status,
      collectedByName: pay.collectedByName ?? undefined,
      paidAt: pay.paidAt.toISOString(),
    })),
    createdAt: inv.createdAt.toISOString(),
  };
}

export function serializeCategory(
  c: PrismaCategory & { _count?: { products: number } }
): Category {
  return {
    id: c.id,
    shopId: c.shopId,
    name: c.name,
    slug: c.slug,
    description: c.description ?? undefined,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
    productCount: c._count?.products,
  };
}

export function serializeProductVariant(
  v: PrismaProductVariant
): ProductVariant {
  return {
    id: v.id,
    shopId: v.shopId,
    productId: v.productId,
    name: v.name,
    packSize: v.packSize ?? undefined,
    unit: v.unit ?? undefined,
    sku: v.sku ?? undefined,
    barcode: v.barcode ?? undefined,
    mrp: v.mrp ?? undefined,
    price: v.price,
    trackStock: v.trackStock,
    stockQty: v.stockQty,
    lowStockThreshold: v.lowStockThreshold,
    isDefault: v.isDefault,
    isAvailable: v.isAvailable,
    sortOrder: v.sortOrder,
  };
}

export function serializeUniversalCategory(
  c: PrismaUniversalCategory,
  productCount?: number
): UniversalCategoryView {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description ?? undefined,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
    productCount,
  };
}

export function serializeUniversalProduct(
  u: PrismaUniversalProduct,
  shopProductId?: string
): UniversalProductView {
  let variants: UniversalProductVariantPreset[] = [];
  if (u.variantsJson) {
    try {
      const parsed = JSON.parse(u.variantsJson);
      if (Array.isArray(parsed)) variants = parsed;
    } catch {
      variants = [];
    }
  }
  return {
    id: u.id,
    name: u.name,
    brand: u.brand ?? undefined,
    description: u.description ?? undefined,
    categoryName: u.categoryName,
    imageUrl: u.imageUrl ?? undefined,
    imageStatus:
      u.imageStatus === "VERIFIED" ? "VERIFIED" : "IMAGE_PENDING",
    imageSource: u.imageSource ?? undefined,
    imageLicense: u.imageLicense ?? undefined,
    imageAttribution: u.imageAttribution ?? undefined,
    imageSourceUrl: u.imageSourceUrl ?? undefined,
    imageWidth: u.imageWidth ?? undefined,
    imageHeight: u.imageHeight ?? undefined,
    barcode: u.barcode ?? undefined,
    sku: u.sku ?? undefined,
    packSize: u.packSize ?? undefined,
    unit: u.unit,
    mrp: u.mrp ?? undefined,
    aliases: u.aliases ?? undefined,
    variants,
    providerSource: u.providerSource,
    externalRefId: u.externalRefId ?? undefined,
    isActive: u.isActive,
    adoptedInShop: Boolean(shopProductId),
    shopProductId,
  };
}

export function serializeProduct(
  p: PrismaProduct & {
    images?: PrismaProductImage[];
    variants?: PrismaProductVariant[];
  }
): Product {
  return {
    id: p.id,
    shopId: p.shopId,
    categoryId: p.categoryId,
    masterProductId: p.masterProductId ?? undefined,
    name: p.name,
    slug: p.slug,
    brand: p.brand ?? undefined,
    sku: p.sku ?? undefined,
    barcode: p.barcode ?? undefined,
    packSize: p.packSize ?? undefined,
    mrp: p.mrp ?? undefined,
    aliases: p.aliases ?? undefined,
    description: p.description ?? undefined,
    price: p.price,
    priceOnRequest: p.priceOnRequest,
    unit: p.unit,
    flavors: p.flavors ?? undefined,
    weights: p.weights ?? undefined,
    isEggless: p.isEggless,
    ingredients: p.ingredients ?? undefined,
    isAvailable: p.isAvailable,
    isCustomOnly: p.isCustomOnly,
    showInPos: p.showInPos,
    showInWhatsapp: p.showInWhatsapp,
    allowAiImageShare: p.allowAiImageShare,
    allowAiPriceShare: p.allowAiPriceShare,
    leadTimeHours: p.leadTimeHours,
    trackStock: p.trackStock,
    stockQty: p.stockQty,
    lowStockThreshold: p.lowStockThreshold,
    costPrice: p.costPrice ?? undefined,
    itemGstRate: p.itemGstRate ?? undefined,
    externalSource: (p.externalSource as WebsitePlatform) ?? undefined,
    externalProductId: p.externalProductId ?? undefined,
    images: p.images?.map((img) => ({
      id: img.id,
      shopId: img.shopId,
      productId: img.productId,
      url: img.url,
      altText: img.altText ?? undefined,
      isPrimary: img.isPrimary,
      sortOrder: img.sortOrder,
    })),
    variants: p.variants?.map(serializeProductVariant),
  };
}

export function serializeCustomer(c: PrismaCustomer): Customer {
  return {
    id: c.id,
    shopId: c.shopId,
    fullName: c.fullName,
    phone: c.phone,
    whatsappId: c.whatsappId ?? undefined,
    instagramId: c.instagramId ?? undefined,
    instagramHandle: c.instagramHandle ?? undefined,
    email: c.email ?? undefined,
    notes: c.notes ?? undefined,
    totalOrders: c.totalOrders,
    lifetimeSpend: c.lifetimeSpend,
    lastOrderDate: c.lastOrderDate ?? undefined,
  };
}

export function serializeOrder(
  o: PrismaOrder & {
    customer?: PrismaCustomer | null;
    items?: PrismaOrderItem[];
    payments?: PrismaPayment[];
  }
): Order & { payments?: Payment[] } {
  return {
    id: o.id,
    shopId: o.shopId,
    customerId: o.customerId,
    customerName: o.customer?.fullName ?? "Customer",
    orderNumber: o.orderNumber,
    source: (o.source as OrderSource) ?? "DASHBOARD",
    externalOrderId: o.externalOrderId ?? undefined,
    status: o.status as OrderStatus,
    fulfillmentType: o.fulfillmentType as FulfillmentType,
    scheduledFor: o.scheduledFor,
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    discountAmount: o.discountAmount,
    totalAmount: o.totalAmount,
    customerNotes: o.customerNotes ?? undefined,
    deliveryAddress: o.deliveryAddress ?? undefined,
    paymentStatus: o.paymentStatus as PaymentStatus,
    items: (o.items ?? []).map((i) => ({
      id: i.id,
      shopId: i.shopId,
      orderId: i.orderId,
      productId: i.productId ?? undefined,
      title: i.title,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
      customNotes: i.customNotes ?? undefined,
    })),
    createdAt: o.createdAt.toISOString(),
    payments: o.payments?.map((p) => ({
      id: p.id,
      shopId: p.shopId,
      orderId: p.orderId,
      amount: p.amount,
      currency: p.currency,
      method: p.method as PaymentMethod,
      status: p.status as PaymentStatus,
      paidAt: p.paidAt?.toISOString(),
    })),
  };
}

export function serializeCustomCake(
  req: PrismaCustomCake & {
    customer?: PrismaCustomer | null;
    quotations?: PrismaQuotation[];
  }
): CustomCakeRequest & { referenceImageUrls: string[] } {
  let referenceImageUrls: string[] = [];
  try {
    const parsed = JSON.parse(req.referenceImageUrlsJson || "[]");
    if (Array.isArray(parsed)) {
      referenceImageUrls = parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    referenceImageUrls = [];
  }

  const latestQuote = req.quotations?.[0];
  return {
    id: req.id,
    shopId: req.shopId,
    customerId: req.customerId,
    customerName: req.customer?.fullName ?? "Customer",
    customerPhone: req.customer?.phone ?? "",
    requestNumber: req.requestNumber,
    occasion: req.occasion,
    flavorProfile: req.flavorProfile,
    fillingAndFrosting: req.fillingAndFrosting ?? undefined,
    servings: req.servings,
    weight: req.weight ?? undefined,
    tiers: req.tiers,
    eventDate: req.eventDate,
    deliveryTime: req.deliveryTime ?? undefined,
    cakeMessage: req.cakeMessage ?? undefined,
    designNotes: req.designNotes,
    source: req.source || "DASHBOARD",
    dietaryNotes: req.dietaryNotes ?? undefined,
    status: req.status as CustomCakeStatus,
    referenceImageUrls,
    quotation: latestQuote
      ? {
          id: latestQuote.id,
          shopId: latestQuote.shopId,
          customCakeRequestId: latestQuote.customCakeRequestId,
          approvedByUserId: latestQuote.approvedByUserId ?? undefined,
          quotedPrice: latestQuote.quotedPrice,
          depositRequired: latestQuote.depositRequired,
          ownerNotes: latestQuote.ownerNotes ?? undefined,
          status: latestQuote.status as QuotationStatus,
          ownerApprovedAt: latestQuote.ownerApprovedAt?.toISOString(),
          sentToCustomerAt: latestQuote.sentToCustomerAt?.toISOString(),
          validUntil: latestQuote.validUntil ?? undefined,
        }
      : undefined,
    createdAt: req.createdAt.toISOString(),
  };
}

export function serializeConversation(
  conv: PrismaConv & {
    customer?: PrismaCustomer | null;
    assignedUser?: { id: string; fullName: string } | null;
    messages?: PrismaMsg[];
  }
): WhatsAppConversation {
  return {
    id: conv.id,
    shopId: conv.shopId,
    customerId: conv.customerId,
    customerName: conv.customer?.fullName ?? "Customer",
    customerPhone: conv.customer?.phone ?? "",
    assignedUserId: conv.assignedUserId ?? undefined,
    assignedUserName: conv.assignedUser?.fullName ?? undefined,
    waThreadId: conv.waThreadId,
    status: conv.status as ConversationStatus,
    aiPaused: conv.aiPaused,
    pendingAiDraft: conv.pendingAiDraft ?? undefined,
    pendingAiDraftAt: conv.pendingAiDraftAt?.toISOString(),
    pendingAiMedia: parseJsonSafe(conv.pendingAiMediaJson),
    lastInboundAt: conv.lastInboundAt?.toISOString(),
    unreadCount: conv.unreadCount,
    lastMessageAt: conv.lastMessageAt.toISOString(),
    messages: (conv.messages ?? []).map((m) => ({
      id: m.id,
      shopId: m.shopId,
      conversationId: m.conversationId,
      direction: m.direction as MessageDirection,
      senderType: m.senderType as MessageSenderType,
      body: m.body,
      mediaUrl: m.mediaUrl ?? undefined,
      mediaType: (m.mediaType as InstagramMediaType) || "TEXT",
      deliveryStatus: (m.deliveryStatus as InstagramDeliveryStatus) || "SENT",
      deliveryError: m.deliveryError ?? undefined,
      sentAt: formatTimeIN(m.sentAt),
    })),
  };
}

export function serializeWebsiteIntegration(
  w: PrismaWebsiteIntegration
): WebsiteIntegrationView {
  const tokenPlain = decryptSecret(w.accessTokenEnc);
  const keyPlain = decryptSecret(w.consumerKeyEnc);
  return {
    id: w.id,
    shopId: w.shopId,
    platform: w.platform as WebsitePlatform,
    siteUrl: w.siteUrl,
    customProductsPath: w.customProductsPath || "/products",
    customOrdersPath: w.customOrdersPath || "/orders",
    customAuthMethod:
      (w.customAuthMethod as CustomAuthMethod) || "BEARER_TOKEN",
    customAuthHeader: w.customAuthHeader || "Authorization",
    productsListKey: w.productsListKey || "products",
    ordersListKey: w.ordersListKey || "orders",
    productMapping: parseJsonSafe<WebsiteProductFieldMap>(w.productMappingJson),
    orderMapping: parseJsonSafe<WebsiteOrderFieldMap>(w.orderMappingJson),
    apiVersion: w.apiVersion || "2025-01",
    hasConsumerKey: Boolean(w.consumerKeyEnc),
    hasConsumerSecret: Boolean(w.consumerSecretEnc),
    hasAccessToken: Boolean(w.accessTokenEnc),
    credentialPreview: maskSecretTail(tokenPlain ?? keyPlain),
    webhookSecret: w.webhookSecret ?? undefined,
    syncProducts: w.syncProducts,
    syncOrders: w.syncOrders,
    connectionVerified: w.connectionVerified,
    lastSyncStatus: w.lastSyncStatus as WebsiteIntegrationView["lastSyncStatus"],
    lastSyncAt: w.lastSyncAt?.toISOString(),
    lastSyncError: w.lastSyncError ?? undefined,
    lastSyncedProductsCount: w.lastSyncedProductsCount,
    lastSyncedOrdersCount: w.lastSyncedOrdersCount,
  };
}

export function serializeInstagramConnection(
  c: PrismaIgConnection
): InstagramConnectionView {
  return {
    id: c.id,
    shopId: c.shopId,
    oauthProvider: c.oauthProvider as InstagramOAuthProvider,
    instagramUserId: c.instagramUserId ?? undefined,
    instagramUsername: c.instagramUsername ?? undefined,
    accountType: c.accountType ?? undefined,
    profilePicUrl: c.profilePicUrl ?? undefined,
    facebookPageId: c.facebookPageId ?? undefined,
    facebookPageName: c.facebookPageName ?? undefined,
    hasAccessToken: Boolean(c.accessTokenEnc),
    tokenExpiresAt: c.tokenExpiresAt?.toISOString(),
    grantedScopes: (c.grantedScopes || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    connectionStatus: c.connectionStatus as InstagramConnectionStatus,
    lastSyncAt: c.lastSyncAt?.toISOString(),
    lastError: c.lastError ?? undefined,
    lastErrorCode: c.lastErrorCode ?? undefined,
  };
}

export function serializeInstagramConversation(
  conv: PrismaIgConv & {
    customer?: PrismaCustomer | null;
    assignedUser?: { id: string; fullName: string } | null;
    messages?: PrismaIgMsg[];
  }
): InstagramConversation {
  return {
    id: conv.id,
    shopId: conv.shopId,
    customerId: conv.customerId ?? undefined,
    customerName: conv.customer?.fullName ?? conv.participantName ?? undefined,
    convertedOrderId: conv.convertedOrderId ?? undefined,
    assignedUserId: conv.assignedUserId ?? undefined,
    assignedUserName: conv.assignedUser?.fullName ?? undefined,
    igThreadId: conv.igThreadId,
    participantIgId: conv.participantIgId,
    participantUsername: conv.participantUsername ?? undefined,
    participantName: conv.participantName ?? undefined,
    participantProfilePic: conv.participantProfilePic ?? undefined,
    status: conv.status as InstagramConversationStatus,
    categoryTag: conv.categoryTag as InstagramCategoryTag,
    aiPaused: conv.aiPaused,
    pendingAiDraft: conv.pendingAiDraft ?? undefined,
    pendingAiDraftAt: conv.pendingAiDraftAt?.toISOString(),
    internalNotes: conv.internalNotes ?? undefined,
    unreadCount: conv.unreadCount,
    lastInboundAt: conv.lastInboundAt?.toISOString(),
    lastMessageAt: conv.lastMessageAt.toISOString(),
    messages: (conv.messages ?? []).map((m) => ({
      id: m.id,
      shopId: m.shopId,
      conversationId: m.conversationId,
      igMessageId: m.igMessageId ?? undefined,
      direction: m.direction as MessageDirection,
      senderType: m.senderType as
        | "CUSTOMER"
        | "OWNER"
        | "STAFF"
        | "AI_ASSISTANT",
      body: m.body,
      mediaUrl: m.mediaUrl ?? undefined,
      mediaType: (m.mediaType as InstagramMediaType) || "TEXT",
      deliveryStatus: (m.deliveryStatus as InstagramDeliveryStatus) || "SENT",
      deliveryError: m.deliveryError ?? undefined,
      sentAt: m.sentAt.toISOString(),
    })),
  };
}

export function serializeInstagramComment(c: PrismaIgComment): InstagramComment {
  return {
    id: c.id,
    shopId: c.shopId,
    igCommentId: c.igCommentId,
    igMediaId: c.igMediaId ?? undefined,
    mediaCaption: c.mediaCaption ?? undefined,
    mediaPermalink: c.mediaPermalink ?? undefined,
    commenterIgId: c.commenterIgId ?? undefined,
    commenterUsername: c.commenterUsername ?? undefined,
    text: c.text,
    timestamp: c.timestamp.toISOString(),
    status: c.status as InstagramCommentStatus,
    publicReplyText: c.publicReplyText ?? undefined,
    publicRepliedAt: c.publicRepliedAt?.toISOString(),
    privateReplyText: c.privateReplyText ?? undefined,
    privateRepliedAt: c.privateRepliedAt?.toISOString(),
    privateReplySent: c.privateReplySent,
  };
}

export function serializeWhatsAppConnection(
  c: PrismaWaConnection
): WhatsAppConnectionView {
  return {
    id: c.id,
    shopId: c.shopId,
    onboardingMode:
      (c.onboardingMode as WhatsAppOnboardingMode) || "CLOUD_API",
    businessId: c.businessId ?? undefined,
    wabaId: c.wabaId ?? undefined,
    phoneNumberId: c.phoneNumberId ?? undefined,
    displayPhoneNumber: c.displayPhoneNumber ?? undefined,
    verifiedName: c.verifiedName ?? undefined,
    coexistenceEligible: c.coexistenceEligible,
    coexistenceActive: c.coexistenceActive,
    hasAccessToken: Boolean(c.accessTokenEnc),
    tokenExpiresAt: c.tokenExpiresAt?.toISOString(),
    grantedScopes: (c.grantedScopes || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    connectionStatus: c.connectionStatus as WhatsAppConnectionStatus,
    webhookSubscribed: c.webhookSubscribed,
    lastSyncAt: c.lastSyncAt?.toISOString(),
    lastError: c.lastError ?? undefined,
    lastErrorCode: c.lastErrorCode ?? undefined,
  };
}

export function serializeMembershipTransaction(
  t: PrismaMembershipTx
): MembershipTransactionView {
  return {
    id: t.id,
    shopId: t.shopId,
    planTier: t.planTier,
    planId: t.planId ?? undefined,
    planCode: t.planCode ?? undefined,
    planNameSnapshot: t.planNameSnapshot ?? undefined,
    durationDays: t.durationDays ?? undefined,
    agreedUnitPrice: t.agreedUnitPrice ?? undefined,
    discountAmount: t.discountAmount ?? 0,
    upgradeCreditInr: t.upgradeCreditInr ?? 0,
    taxAmount: t.taxAmount ?? 0,
    amount: t.amount,
    currency: t.currency,
    status: t.status,
    gateway: t.gateway ?? undefined,
    paymentMethod: t.paymentMethod,
    providerReference: t.providerReference ?? undefined,
    gatewayOrderId: t.gatewayOrderId ?? undefined,
    gatewayPaymentId: t.gatewayPaymentId ?? undefined,
    couponCode: t.couponCode ?? undefined,
    invoiceNumber: t.invoiceNumber ?? undefined,
    refundAmount: t.refundAmount ?? 0,
    refundReference: t.refundReference ?? undefined,
    refundReason: t.refundReason ?? undefined,
    refundedAt: t.refundedAt?.toISOString(),
    failureReason: t.failureReason ?? undefined,
    isRenewal: t.isRenewal ?? false,
    notes: t.notes ?? undefined,
    periodStart: t.periodStart?.toISOString(),
    periodEnd: t.periodEnd?.toISOString(),
    createdAt: t.createdAt.toISOString(),
  };
}

export function serializePlatformAiConfig(
  c: PrismaPlatformAiConfig
): PlatformAiConfigView {
  return {
    provider: (c.provider as AiProviderId) || "openai",
    model: c.model || "gpt-4.1-mini",
    hasApiKey: Boolean(c.apiKeyEnc),
    apiKeyMask: c.apiKeyMask ?? undefined,
    customEndpoint: c.customEndpoint ?? undefined,
    enabled: c.enabled,
    allowFallback: c.allowFallback,
    fallbackProvider: (c.fallbackProvider as AiProviderId) || undefined,
    fallbackModel: c.fallbackModel ?? undefined,
    lastTestedAt: c.lastTestedAt?.toISOString(),
    lastTestStatus: c.lastTestStatus ?? undefined,
    lastTestError: c.lastTestError ?? undefined,
  };
}

export function serializeSecurityAuditLog(
  a: PrismaSecurityAuditLog
): SecurityAuditLogView {
  return {
    id: a.id,
    actorRole: a.actorRole,
    action: a.action,
    summary: a.summary,
    status: a.status,
    createdAt: a.createdAt.toISOString(),
  };
}

export function serializeCouponOffer(o: PrismaCouponOffer): CouponOfferView {
  return {
    id: o.id,
    shopId: o.shopId,
    code: o.code,
    description: o.description ?? undefined,
    discountType: o.discountType as "PERCENT" | "FIXED",
    discountValue: o.discountValue,
    maxDiscountInr: o.maxDiscountInr ?? undefined,
    minOrderInr: o.minOrderInr,
    isActive: o.isActive,
  };
}

export function serializeStockMovement(
  m: PrismaStockMovement & { product?: { name: string } | null }
): StockMovementView {
  return {
    id: m.id,
    shopId: m.shopId,
    productId: m.productId,
    variantId: m.variantId ?? undefined,
    productName: m.product?.name ?? undefined,
    invoiceId: m.invoiceId ?? undefined,
    changeQty: m.changeQty,
    reason: m.reason,
    balanceAfter: m.balanceAfter,
    actorName: m.actorName ?? undefined,
    note: m.note ?? undefined,
    createdAt: m.createdAt.toISOString(),
  };
}

export function serializePosAuditLog(l: PrismaPosAuditLog): PosAuditLogView {
  return {
    id: l.id,
    invoiceId: l.invoiceId ?? undefined,
    actorName: l.actorName ?? undefined,
    actorRole: l.actorRole,
    action: l.action,
    summary: l.summary,
    createdAt: l.createdAt.toISOString(),
  };
}

export const DEFAULT_PRINT_TEMPLATES: PrintTemplatesSettings = {
  RECEIPT_58MM: {
    showLogo: true,
    showContact: true,
    showTaxId: true,
    showGstBreakdown: true,
    showDiscount: true,
    showPaymentMethod: true,
    showPricesOnKitchenTicket: false,
    showPaymentsOnKitchenTicket: false,
    showPricesOnPackingSlip: false,
    copies: 1,
  },
  RECEIPT_80MM: {
    showLogo: true,
    showContact: true,
    showTaxId: true,
    showGstBreakdown: true,
    showDiscount: true,
    showPaymentMethod: true,
    showPricesOnKitchenTicket: false,
    showPaymentsOnKitchenTicket: false,
    showPricesOnPackingSlip: false,
    copies: 1,
  },
  INVOICE_A4: {
    showLogo: true,
    showContact: true,
    showTaxId: true,
    showGstBreakdown: true,
    showDiscount: true,
    showPaymentMethod: true,
    showPricesOnKitchenTicket: false,
    showPaymentsOnKitchenTicket: false,
    showPricesOnPackingSlip: false,
    copies: 1,
  },
  KITCHEN_TICKET: {
    showLogo: false,
    showContact: false,
    showTaxId: false,
    showGstBreakdown: false,
    showDiscount: false,
    showPaymentMethod: false,
    showPricesOnKitchenTicket: false,
    showPaymentsOnKitchenTicket: false,
    showPricesOnPackingSlip: false,
    footerMessage: "Check customization notes & pickup time carefully.",
    copies: 1,
  },
  PACKING_SLIP: {
    showLogo: true,
    showContact: true,
    showTaxId: false,
    showGstBreakdown: false,
    showDiscount: false,
    showPaymentMethod: false,
    showPricesOnKitchenTicket: false,
    showPaymentsOnKitchenTicket: false,
    showPricesOnPackingSlip: false,
    footerMessage: "Verify box seal, napkins, knife & cake topper before dispatch.",
    copies: 1,
  },
};

export function parsePrintTemplatesJson(
  raw?: string | null
): PrintTemplatesSettings {
  if (!raw) return DEFAULT_PRINT_TEMPLATES;
  try {
    const parsed = JSON.parse(raw) as Partial<PrintTemplatesSettings>;
    return {
      RECEIPT_58MM: {
        ...DEFAULT_PRINT_TEMPLATES.RECEIPT_58MM,
        ...(parsed.RECEIPT_58MM || {}),
      },
      RECEIPT_80MM: {
        ...DEFAULT_PRINT_TEMPLATES.RECEIPT_80MM,
        ...(parsed.RECEIPT_80MM || {}),
      },
      INVOICE_A4: {
        ...DEFAULT_PRINT_TEMPLATES.INVOICE_A4,
        ...(parsed.INVOICE_A4 || {}),
      },
      KITCHEN_TICKET: {
        ...DEFAULT_PRINT_TEMPLATES.KITCHEN_TICKET,
        ...(parsed.KITCHEN_TICKET || {}),
      },
      PACKING_SLIP: {
        ...DEFAULT_PRINT_TEMPLATES.PACKING_SLIP,
        ...(parsed.PACKING_SLIP || {}),
      },
    };
  } catch {
    return DEFAULT_PRINT_TEMPLATES;
  }
}

export function serializePrinterProfile(
  p: PrismaPrinterProfile
): PrinterProfileView {
  return {
    id: p.id,
    shopId: p.shopId,
    name: p.name,
    printerRole: (p.printerRole as PrinterRoleType) || "COUNTER",
    connectionType: (p.connectionType as PrinterConnectionType) || "BROWSER",
    paperSize: (p.paperSize as PrinterPaperSize) || "80MM",
    ipAddress: p.ipAddress ?? undefined,
    port: p.port ?? undefined,
    deviceIdentifier: p.deviceIdentifier ?? undefined,
    vendorId: p.vendorId ?? undefined,
    productId: p.productId ?? undefined,
    driverOrAppNote: p.driverOrAppNote ?? undefined,
    requiresBridge: p.requiresBridge,
    isDefault: p.isDefault,
    isActive: p.isActive,
    status: (p.status as PrinterDeviceStatus) || "UNVERIFIED",
    copies: p.copies,
    lastTestedAt: p.lastTestedAt?.toISOString(),
    lastError: p.lastError ?? undefined,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function serializePrinterRoutingRule(
  r: PrismaPrinterRoute & { printer?: { name: string } | null }
): PrinterRoutingRuleView {
  return {
    id: r.id,
    shopId: r.shopId,
    printerId: r.printerId,
    printerName: r.printer?.name ?? undefined,
    documentType:
      (r.documentType as Exclude<PrintDocumentType, "TEST_PAGE">) ||
      "INVOICE_RECEIPT",
    orderSource:
      (r.orderSource as PrinterRoutingRuleView["orderSource"]) || "ALL",
    categoryId: r.categoryId ?? undefined,
    priority: r.priority,
    copies: r.copies,
    isActive: r.isActive,
    createdAt: r.createdAt.toISOString(),
  };
}

export function serializePrinterBridgeDevice(
  b: PrismaPrinterBridge
): PrinterBridgeDeviceView {
  let reportedPrinters: PrinterBridgeDeviceView["reportedPrinters"] = [];
  if (b.reportedPrintersJson) {
    try {
      const arr = JSON.parse(b.reportedPrintersJson);
      if (Array.isArray(arr)) reportedPrinters = arr;
    } catch {
      reportedPrinters = [];
    }
  }
  return {
    id: b.id,
    shopId: b.shopId,
    name: b.name,
    tokenPrefix: b.tokenPrefix,
    hostPlatform: b.hostPlatform ?? undefined,
    reportedPrinters,
    status: (b.status as PrinterBridgeDeviceView["status"]) || "PAIRED",
    lastSeenAt: b.lastSeenAt?.toISOString(),
    createdAt: b.createdAt.toISOString(),
  };
}

export function serializePrintJob(j: PrismaPrintJob): PrintJobView {
  return {
    id: j.id,
    shopId: j.shopId,
    printerId: j.printerId ?? undefined,
    printerName: j.printerName,
    invoiceId: j.invoiceId ?? undefined,
    orderId: j.orderId ?? undefined,
    documentType: (j.documentType as PrintDocumentType) || "INVOICE_RECEIPT",
    paperSize: (j.paperSize as PrinterPaperSize) || "80MM",
    connectionType: (j.connectionType as PrinterConnectionType) || "BROWSER",
    title: j.title,
    status: (j.status as PrintJobStatus) || "PENDING",
    attempts: j.attempts,
    maxAttempts: j.maxAttempts,
    isReprint: j.isReprint,
    dedupeKey: j.dedupeKey ?? undefined,
    errorMessage: j.errorMessage ?? undefined,
    printableHtml: j.printableHtml ?? undefined,
    escPosBase64: j.escPosBase64 ?? undefined,
    createdByName: j.createdByName ?? undefined,
    completedAt: j.completedAt?.toISOString(),
    createdAt: j.createdAt.toISOString(),
    updatedAt: j.updatedAt.toISOString(),
  };
}

export const DEFAULT_SAAS_FEATURES: SaasPlanFeatures = {
  dashboardAccess: true,
  websiteBuilder: true,
  customWebsiteIntegration: true,
  productCatalog: true,
  orderManagement: true,
  posBilling: true,
  invoiceGeneration: true,
  printerIntegration: true,
  whatsappIntegration: true,
  instagramIntegration: true,
  aiAssistant: true,
  aiProviderSelection: true,
  byokAllowed: true,
  staffAccounts: true,
  customerManagement: true,
  inventoryManagement: true,
  salesReports: true,
  advancedAnalytics: true,
  customBranding: true,
  prioritySupport: false,
};

export const DEFAULT_SAAS_LIMITS: SaasPlanLimits = {
  maxProducts: 250,
  maxMonthlyAiMessages: 2500,
  maxMonthlyAiTokens: 1000000,
  maxWhatsAppAccounts: 1,
  maxInstagramAccounts: 1,
  maxStaffUsers: 10,
  maxMonthlyOrders: 1500,
  maxStorageMb: 1024,
};

export function parseSaasFeaturesJson(raw?: string | null): SaasPlanFeatures {
  if (!raw) return DEFAULT_SAAS_FEATURES;
  try {
    return { ...DEFAULT_SAAS_FEATURES, ...(JSON.parse(raw) as Partial<SaasPlanFeatures>) };
  } catch {
    return DEFAULT_SAAS_FEATURES;
  }
}

export function parseSaasLimitsJson(raw?: string | null): SaasPlanLimits {
  if (!raw) return DEFAULT_SAAS_LIMITS;
  try {
    return { ...DEFAULT_SAAS_LIMITS, ...(JSON.parse(raw) as Partial<SaasPlanLimits>) };
  } catch {
    return DEFAULT_SAAS_LIMITS;
  }
}

export function computeEffectivePlanPrice(
  priceInr: number | null | undefined,
  promoPriceInr?: number | null,
  discountPercent?: number | null
): number | null {
  if (priceInr === null || priceInr === undefined || !Number.isFinite(priceInr)) {
    return null;
  }
  if (
    promoPriceInr !== null &&
    promoPriceInr !== undefined &&
    Number.isFinite(promoPriceInr) &&
    promoPriceInr >= 0 &&
    promoPriceInr <= priceInr
  ) {
    return Math.round(promoPriceInr * 100) / 100;
  }
  if (
    discountPercent !== null &&
    discountPercent !== undefined &&
    Number.isFinite(discountPercent) &&
    discountPercent > 0 &&
    discountPercent <= 100
  ) {
    return Math.round(priceInr * (1 - discountPercent / 100) * 100) / 100;
  }
  return Math.round(priceInr * 100) / 100;
}

export function serializeSaasPlan(
  p: PrismaSaasPlan,
  monthlyEffectivePrice?: number | null
): SaasPlanView {
  const effectivePriceInr = computeEffectivePlanPrice(
    p.priceInr,
    p.promoPriceInr,
    p.discountPercent
  );
  let savingsVsMonthlyInr: number | null = null;
  let savingsVsMonthlyPercent: number | null = null;

  // Compute savings ONLY when both monthly baseline and current plan have valid configured > 0 prices
  if (
    monthlyEffectivePrice !== null &&
    monthlyEffectivePrice !== undefined &&
    monthlyEffectivePrice > 0 &&
    effectivePriceInr !== null &&
    effectivePriceInr > 0 &&
    p.durationDays > 30 &&
    !p.isLifetime
  ) {
    const monthsEquiv = p.durationDays / 30;
    const baselineTotal = monthlyEffectivePrice * monthsEquiv;
    const diff = Math.round((baselineTotal - effectivePriceInr) * 100) / 100;
    if (diff > 0) {
      savingsVsMonthlyInr = diff;
      savingsVsMonthlyPercent = Math.round((diff / baselineTotal) * 100);
    }
  }

  return {
    id: p.id,
    code: p.code,
    tierKey:
      p.tierKey === "STARTER" || p.tierKey === "ENTERPRISE"
        ? p.tierKey
        : "PRO_SAAS",
    name: p.name,
    tagline: p.tagline ?? undefined,
    description: p.description ?? undefined,
    billingCycle: (p.billingCycle as SaasBillingCycle) || "MONTHLY",
    durationDays: p.durationDays,
    priceInr: p.priceInr ?? null,
    promoPriceInr: p.promoPriceInr ?? null,
    effectivePriceInr,
    discountPercent: p.discountPercent ?? null,
    savingsVsMonthlyInr,
    savingsVsMonthlyPercent,
    effectiveFrom: p.effectiveFrom.toISOString(),
    isEnabled: p.isEnabled,
    isPopular: p.isPopular,
    isArchived: p.isArchived,
    isTrialEligible: p.isTrialEligible,
    isLifetime: p.isLifetime,
    lifetimeScopeNote: p.lifetimeScopeNote ?? undefined,
    renewalPolicy: p.renewalPolicy,
    sortOrder: p.sortOrder,
    features: parseSaasFeaturesJson(p.featuresJson),
    limits: parseSaasLimitsJson(p.limitsJson),
  };
}

export function serializeSaasPlanPriceHistory(
  h: PrismaSaasPlanPriceHist
): SaasPlanPriceHistoryView {
  return {
    id: h.id,
    planId: h.planId,
    planCode: h.planCode,
    previousPriceInr: h.previousPriceInr ?? null,
    newPriceInr: h.newPriceInr ?? null,
    previousPromoInr: h.previousPromoInr ?? null,
    newPromoInr: h.newPromoInr ?? null,
    effectiveAt: h.effectiveAt.toISOString(),
    changedByName: h.changedByName ?? undefined,
    reason: h.reason ?? undefined,
    createdAt: h.createdAt.toISOString(),
  };
}

export function serializeSaasCoupon(c: PrismaSaasCoupon): SaasCouponView {
  return {
    id: c.id,
    code: c.code,
    description: c.description ?? undefined,
    discountType: c.discountType === "FIXED" ? "FIXED" : "PERCENT",
    discountValue: c.discountValue,
    maxDiscountInr: c.maxDiscountInr ?? undefined,
    minPurchaseInr: c.minPurchaseInr,
    eligiblePlanCsv: c.eligiblePlanCsv ?? undefined,
    firstPurchaseOnly: c.firstPurchaseOnly,
    referralTag: c.referralTag ?? undefined,
    maxUses: c.maxUses ?? undefined,
    perBakeryLimit: c.perBakeryLimit,
    usedCount: c.usedCount,
    startsAt: c.startsAt?.toISOString(),
    expiresAt: c.expiresAt?.toISOString(),
    isActive: c.isActive,
    createdAt: c.createdAt.toISOString(),
  };
}

export function serializeSaasPlatformPolicy(
  p: PrismaSaasPolicy
): SaasPlatformPolicyView {
  return {
    companyName: p.companyName,
    companyAddress: p.companyAddress,
    companyGstin: p.companyGstin ?? undefined,
    companyEmail: p.companyEmail,
    activePaymentGateway:
      p.activePaymentGateway === "STRIPE" ? "STRIPE" : "RAZORPAY",
    gstRatePercent: p.gstRatePercent,
    graceDays: p.graceDays,
    graceAllowNewOrders: p.graceAllowNewOrders,
    gracePauseAi: p.gracePauseAi,
    gracePauseChannels: p.gracePauseChannels,
    graceAllowPos: p.graceAllowPos,
    graceAllowExport: p.graceAllowExport,
    prorationPolicy:
      p.prorationPolicy === "IMMEDIATE_FULL" ||
      p.prorationPolicy === "END_OF_CYCLE"
        ? p.prorationPolicy
        : "CREDIT_PRORATION",
    trialReminderHoursCsv: p.trialReminderHoursCsv,
    pricingPageTitle: p.pricingPageTitle,
    pricingPageSubtitle: p.pricingPageSubtitle,
  };
}

export function serializeSaasNotificationTemplate(
  t: PrismaSaasNotifTmpl
): SaasNotificationTemplateView {
  return {
    id: t.id,
    eventKey: t.eventKey,
    title: t.title,
    body: t.body,
    sendEmail: t.sendEmail,
    sendInApp: t.sendInApp,
    sendWa: t.sendWa,
  };
}

export function serializeSaasNotificationLog(
  n: PrismaSaasNotifLog
): SaasNotificationLogView {
  return {
    id: n.id,
    shopId: n.shopId,
    eventKey: n.eventKey,
    title: n.title,
    message: n.message,
    channel: n.channel,
    isRead: n.isRead,
    createdAt: n.createdAt.toISOString(),
  };
}

export function serializeSaasSubscriptionAudit(
  a: PrismaSaasSubAudit
): SaasSubscriptionAuditView {
  return {
    id: a.id,
    shopId: a.shopId,
    actorName: a.actorName ?? undefined,
    action: a.action,
    reason: a.reason ?? undefined,
    previousValue: a.previousValue ?? undefined,
    newValue: a.newValue ?? undefined,
    createdAt: a.createdAt.toISOString(),
  };
}
