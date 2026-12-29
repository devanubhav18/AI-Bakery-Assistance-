/**
 * Multi-tenant SaaS Domain Types
 * Mirrors `prisma/schema.prisma` for Phase 1 frontend modeling & type safety.
 * Every tenant-scoped entity includes `shopId` to guarantee strict bakery data isolation.
 */

export type UserRole = "OWNER" | "MANAGER" | "STAFF";

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "IN_BAKING"
  | "READY_FOR_PICKUP"
  | "OUT_FOR_DELIVERY"
  | "COMPLETED"
  | "CANCELLED";

export type FulfillmentType = "PICKUP" | "DELIVERY";

export type CustomCakeStatus =
  | "NEW"
  | "NEEDS_OWNER_REVIEW"
  | "QUOTED"
  | "APPROVED_BY_CUSTOMER"
  | "IN_PRODUCTION"
  | "COMPLETED"
  | "DECLINED";

export type QuotationStatus =
  | "DRAFT_OWNER_ONLY"
  | "OWNER_APPROVED"
  | "SENT_TO_CUSTOMER"
  | "CUSTOMER_ACCEPTED"
  | "CUSTOMER_DECLINED"
  | "EXPIRED";

export type PaymentStatus =
  | "PENDING"
  | "PAID"
  | "PARTIALLY_PAID"
  | "FAILED"
  | "REFUNDED";

export type PaymentMethod =
  | "CARD"
  | "BANK_TRANSFER"
  | "CASH_ON_PICKUP"
  | "PAYMENT_LINK";

export type ConversationStatus =
  | "OPEN"
  | "WAITING_FOR_OWNER"
  | "RESOLVED"
  | "ARCHIVED";

export type MessageDirection = "INBOUND" | "OUTBOUND";

export type MessageSenderType =
  | "CUSTOMER"
  | "OWNER"
  | "STAFF"
  | "AI_ASSISTANT"
  | "SYSTEM";

export type MiniSiteTheme =
  | "VELVET_ROSE"
  | "WARM_ARTISAN"
  | "MIDNIGHT_GOLD"
  | "SAGE_PATISSERIE";

export type WebsitePlatform = "WOOCOMMERCE" | "SHOPIFY" | "CUSTOM_API";

export type WebsiteLayout =
  | "CLASSIC_GRID"
  | "EDITORIAL_SHOWCASE"
  | "BOUTIQUE_CARDS";

export type CustomAuthMethod =
  | "NONE"
  | "BEARER_TOKEN"
  | "API_KEY_HEADER"
  | "BASIC_AUTH";

export interface WebsiteProductFieldMap {
  idKey?: string;
  nameKey?: string;
  priceKey?: string;
  categoryKey?: string;
  availableKey?: string;
  descriptionKey?: string;
  imageUrlKey?: string;
}

export interface WebsiteOrderFieldMap {
  idKey?: string;
  orderNumberKey?: string;
  customerNameKey?: string;
  customerPhoneKey?: string;
  customerEmailKey?: string;
  totalKey?: string;
  statusKey?: string;
  itemsKey?: string;
}

export type OrderSource =
  | "DASHBOARD"
  | "POS"
  | "MINI_WEBSITE"
  | "WOOCOMMERCE"
  | "SHOPIFY"
  | "CUSTOM_WEBSITE"
  | "WHATSAPP"
  | "INSTAGRAM"
  | "MANUAL";

export type GstTaxType = "CGST_SGST" | "IGST" | "NONE";
export type DiscountKind = "FIXED" | "PERCENT" | "COUPON";

export type MembershipStatus =
  | "PENDING_PAYMENT"
  | "TRIALING"
  | "ACTIVE"
  | "PAST_DUE_GRACE"
  | "EXPIRED"
  | "CANCELLED"
  | "SUSPENDED";

export type AiPriceSharingMode = "AUTO" | "HIDDEN" | "APPROVAL_REQUIRED";

export type AiProviderId =
  | "openai"
  | "gemini"
  | "deepseek"
  | "claude"
  | "groq"
  | "custom_openai"
  | "self_hosted";

export type AiConfigMode = "PLATFORM_MANAGED" | "BYOK";

export type WhatsAppMessagingMode = "CLOUD_API" | "MANUAL_APP";

export type WhatsAppOnboardingMode = "CLOUD_API" | "COEXISTENCE_QR";

export type WhatsAppConnectionStatus =
  | "NOT_CONNECTED"
  | "PENDING_VERIFICATION"
  | "CONNECTED"
  | "COEXISTENCE_ACTIVE"
  | "TOKEN_EXPIRED"
  | "PERMISSION_MISSING"
  | "ERROR";

export type InstagramOAuthProvider = "INSTAGRAM_LOGIN" | "FACEBOOK_LOGIN";

export type InstagramConnectionStatus =
  | "NOT_CONNECTED"
  | "CONNECTED"
  | "TOKEN_EXPIRED"
  | "PERMISSION_MISSING"
  | "ERROR";

export type InstagramConversationStatus =
  | "OPEN"
  | "INQUIRY"
  | "ORDER_PENDING"
  | "WAITING_FOR_OWNER"
  | "RESOLVED"
  | "ARCHIVED";

export type InstagramReplyMode = "MANUAL_APPROVAL" | "AUTO_REPLY";

export type InstagramMediaType =
  | "TEXT"
  | "IMAGE"
  | "VIDEO"
  | "AUDIO"
  | "STORY_MENTION"
  | "OTHER";

export type InstagramDeliveryStatus =
  | "RECEIVED"
  | "SENT"
  | "DELIVERED"
  | "READ"
  | "FAILED";

export type InstagramCommentStatus =
  | "OPEN"
  | "REPLIED"
  | "PRIVATE_REPLIED"
  | "IGNORED";

export type InstagramCategoryTag =
  | "GENERAL"
  | "ORDER_INQUIRY"
  | "CUSTOM_CAKE"
  | "SUPPORT"
  | "VIP";

export interface Shop {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone?: string;
  country?: string;
  currency: string;
  timezone: string;
  address?: string;
  planTier: string;
  isActive: boolean;
  strictOwnerPricing: boolean;
  membershipStatus: MembershipStatus;
  membershipPaidAt?: string;
  membershipExpiresAt?: string;
  membershipGraceEndsAt?: string;
  membershipCancelledAt?: string;
  activePlanId?: string;
  activePlanCode?: string;
  lockedPriceInr?: number;
  lockedDurationDays?: number;
  autoRenewEnabled?: boolean;
  renewalMandateStatus?: string;
  pendingPlanCode?: string;
  scheduledChangeAt?: string;
  trialUsed?: boolean;
  trialStartedAt?: string;
  trialExpiresAt?: string;
  trialRevoked?: boolean;
  aiEntitlementActive: boolean;
  aiAutomationEnabled: boolean;
  aiConfigMode: AiConfigMode;
  aiProvider: AiProviderId;
  aiModel: string;
  hasAiApiKey?: boolean;
  aiApiKeyMask?: string;
  aiCustomEndpoint?: string;
  aiAllowFallback?: boolean;
  aiFallbackProvider?: AiProviderId;
  aiFallbackModel?: string;
  aiLastTestedAt?: string;
  aiLastTestStatus?: string;
  aiLastTestError?: string;
  aiMonthlyBudgetInr?: number;
  aiBudgetAlertPercent?: number;
  aiPauseOnBudgetLimit?: boolean;
  aiReplyMode: InstagramReplyMode;
  aiPriceSharingMode: AiPriceSharingMode;
  aiSupportedLanguages: string;
  aiGreetingMessage?: string;
  aiBusinessDescription?: string;
  aiFaqText?: string;
  aiDeliveryAreas?: string;
  aiPickupPolicy?: string;
  aiPaymentInstructions?: string;
  aiBusinessPolicies?: string;
  whatsappMessagingMode?: WhatsAppMessagingMode;
  waDisableMarketingMessages?: boolean;
  waDisableUnnecessaryTemplates?: boolean;
  waSupportWindowOnly?: boolean;
  waFreeServiceQuotaMonthly?: number;
  waMonthlyBudgetInr?: number;
  waBudgetAlertPercent?: number;
  waPauseOnBudgetLimit?: boolean;
  websiteUrl?: string;
  websiteWidgetEnabled: boolean;
  publicIntakeEnabled: boolean;
  miniSiteEnabled?: boolean;
  miniSiteHeadline?: string;
  miniSiteAbout?: string;
  miniSiteHeroImageUrl?: string;
  miniSiteTheme?: MiniSiteTheme;
  miniSitePrimaryColor?: string;
  miniSiteAccentColor?: string;
  miniSiteShowPrices?: boolean;
  miniSiteAllowOrders?: boolean;
  openingHours?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  websiteLayout?: WebsiteLayout;
  footerText?: string;
  storefrontViews?: number;
  whatsappPhoneNumber?: string;
  whatsappPhoneNumId?: string;
  whatsappConnected: boolean;
  instagramHandle?: string;
  instagramAccountId?: string;
  instagramConnected: boolean;
  instagramEnabled?: boolean;
  instagramAiEnabled?: boolean;
  instagramReplyMode?: InstagramReplyMode;
  instagramGreeting?: string;
  instagramBusinessHours?: string;
  instagramHumanTakeoverDefault?: boolean;
  instagramNotifyOnDm?: boolean;
  instagramNotifyOnComment?: boolean;
  instagramNotifyOnCustomCake?: boolean;
  logoUrl?: string;
  billingEmail?: string;
  taxId?: string;
  invoicePrefix: string;
  defaultGstRate: number;
  gstEnabled?: boolean;
  gstInclusivePricing?: boolean;
  defaultTaxType?: "CGST_SGST" | "IGST";
  nextInvoiceSeq?: number;
  staffMaxDiscountPct?: number;
  invoiceFooterNote?: string;
  posPrintMode?: PosPrintMode;
  autoPrintKitchenTicket?: boolean;
  autoPrintPackingSlip?: boolean;
  printTemplates?: PrintTemplatesSettings;
}

export interface User {
  id: string;
  shopId: string;
  fullName: string;
  email: string;
  role: UserRole;
  isPlatformAdmin?: boolean;
  isActive: boolean;
}

export interface Customer {
  id: string;
  shopId: string;
  fullName: string;
  phone: string;
  whatsappId?: string;
  instagramId?: string;
  instagramHandle?: string;
  email?: string;
  notes?: string;
  totalOrders: number;
  lifetimeSpend: number;
  lastOrderDate?: string;
}

export interface Category {
  id: string;
  shopId: string;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  productCount?: number;
}

export interface ProductImage {
  id: string;
  shopId: string;
  productId: string;
  url: string;
  altText?: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface ProductVariant {
  id: string;
  shopId: string;
  productId: string;
  name: string;
  packSize?: string;
  unit?: string;
  sku?: string;
  barcode?: string;
  mrp?: number;
  price: number;
  trackStock: boolean;
  stockQty: number;
  lowStockThreshold: number;
  isDefault: boolean;
  isAvailable: boolean;
  sortOrder: number;
}

export interface UniversalProductVariantPreset {
  name: string;
  packSize?: string;
  unit?: string;
  sku?: string;
  barcode?: string;
  mrp?: number;
  imageUrl?: string;
}

export interface UniversalCategoryView {
  id: string;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  productCount?: number;
}

export type UniversalImageStatus = "VERIFIED" | "IMAGE_PENDING";

export interface UniversalProductView {
  id: string;
  name: string;
  brand?: string;
  description?: string;
  categoryName: string;
  imageUrl?: string;
  imageStatus: UniversalImageStatus;
  imageSource?: string;
  imageLicense?: string;
  imageAttribution?: string;
  imageSourceUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  barcode?: string;
  sku?: string;
  packSize?: string;
  unit: string;
  mrp?: number;
  aliases?: string;
  variants: UniversalProductVariantPreset[];
  providerSource: string;
  externalRefId?: string;
  isActive: boolean;
  adoptedInShop?: boolean;
  shopProductId?: string;
}

export interface Product {
  id: string;
  shopId: string;
  categoryId: string;
  masterProductId?: string;
  name: string;
  slug: string;
  brand?: string;
  sku?: string;
  barcode?: string;
  packSize?: string;
  mrp?: number;
  aliases?: string;
  description?: string;
  /** Controlled exclusively by bakery owner/staff */
  price: number;
  priceOnRequest?: boolean;
  unit: string;
  flavors?: string;
  weights?: string;
  isEggless?: boolean;
  ingredients?: string;
  isAvailable: boolean;
  isCustomOnly: boolean;
  showInPos?: boolean;
  showInWhatsapp?: boolean;
  allowAiImageShare?: boolean;
  allowAiPriceShare?: boolean;
  leadTimeHours: number;
  trackStock?: boolean;
  stockQty?: number;
  lowStockThreshold?: number;
  costPrice?: number;
  itemGstRate?: number;
  externalSource?: WebsitePlatform;
  externalProductId?: string;
  images?: ProductImage[];
  variants?: ProductVariant[];
}

export interface OrderItem {
  id: string;
  shopId: string;
  orderId: string;
  productId?: string;
  title: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  customNotes?: string;
}

export interface Order {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  orderNumber: string;
  source?: OrderSource;
  externalOrderId?: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  scheduledFor: string;
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  totalAmount: number;
  customerNotes?: string;
  deliveryAddress?: string;
  paymentStatus: PaymentStatus;
  items: OrderItem[];
  createdAt: string;
}

export interface Quotation {
  id: string;
  shopId: string;
  customCakeRequestId: string;
  /** Must be set by a Shop OWNER before quotation can be sent */
  approvedByUserId?: string;
  quotedPrice: number;
  depositRequired: number;
  ownerNotes?: string;
  status: QuotationStatus;
  ownerApprovedAt?: string;
  sentToCustomerAt?: string;
  validUntil?: string;
}

export interface CustomCakeRequest {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  requestNumber: string;
  occasion: string;
  flavorProfile: string;
  fillingAndFrosting?: string;
  servings: number;
  weight?: string;
  tiers: number;
  eventDate: string;
  deliveryTime?: string;
  cakeMessage?: string;
  designNotes: string;
  source?: string;
  dietaryNotes?: string;
  referenceImageUrls?: string[];
  status: CustomCakeStatus;
  quotation?: Quotation;
  createdAt: string;
}

export interface IntegrationStatusView {
  database: { configured: boolean; provider: string };
  auth: { configured: boolean };
  whatsapp: {
    configured: boolean;
    embeddedSignupConfigured?: boolean;
    coexistenceConfigured?: boolean;
    missingVars: string[];
  };
  ai: {
    configured: boolean;
    provider: string;
    model: string;
    missingVars: string[];
  };
  payments: {
    configured: boolean;
    provider: string;
    missingVars: string[];
  };
  instagram?: {
    instagramLoginConfigured: boolean;
    facebookLoginConfigured: boolean;
    webhookVerifyConfigured: boolean;
    missingVars: string[];
  };
  shopifyOAuth?: {
    configured: boolean;
    missingVars: string[];
  };
}

export interface Payment {
  id: string;
  shopId: string;
  orderId: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  paidAt?: string;
}

export type InvoiceStatus =
  | "DRAFT"
  | "ISSUED"
  | "PARTIALLY_PAID"
  | "PAID"
  | "CANCELLED"
  | "REFUNDED"
  | "VOID";
export type InvoiceType =
  | "POS_BILL"
  | "ORDER_INVOICE"
  | "SUBSCRIPTION_INVOICE";
export type PosPaymentMethod =
  | "CASH"
  | "UPI"
  | "CARD"
  | "BANK_TRANSFER"
  | "OTHER"
  | "SPLIT"
  | "PAYMENT_LINK";

export interface BillingCounter {
  id: string;
  shopId: string;
  name: string;
  registerCode: string;
  printerName?: string;
  paperWidthMm: number;
  autoPrintReceipt: boolean;
  isActive: boolean;
}

export interface InvoicePaymentEntry {
  id: string;
  shopId: string;
  invoiceId: string;
  method: string;
  amount: number;
  reference?: string;
  status: string;
  collectedByName?: string;
  paidAt: string;
}

export interface InvoiceItem {
  id: string;
  shopId: string;
  invoiceId: string;
  productId?: string;
  variantId?: string;
  variantName?: string;
  title: string;
  description?: string;
  weight?: string;
  notes?: string;
  isCustomCake?: boolean;
  quantity: number;
  unitPrice: number;
  catalogPrice?: number;
  unitCostSnapshot?: number;
  discountAmount?: number;
  gstRate?: number;
  taxAmount?: number;
  lineTotal: number;
}

export interface Invoice {
  id: string;
  shopId: string;
  orderId?: string;
  counterId?: string;
  counterName?: string;
  customerId?: string;
  cashierUserId?: string;
  cashierName?: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  orderSource?: OrderSource;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  title: string;
  subtotal: number;
  discountType?: DiscountKind;
  discountValue?: number;
  discountAmount: number;
  couponCode?: string;
  taxType?: GstTaxType;
  taxInclusive?: boolean;
  gstRate: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount?: number;
  balanceDue?: number;
  currency: string;
  paymentMethod: PosPaymentMethod;
  paymentReference?: string;
  status: InvoiceStatus;
  refundReason?: string;
  creditNoteNumber?: string;
  refundedAt?: string;
  dueDate?: string;
  paidAt?: string;
  notes?: string;
  items: InvoiceItem[];
  payments?: InvoicePaymentEntry[];
  createdAt: string;
}

export interface CouponOfferView {
  id: string;
  shopId: string;
  code: string;
  description?: string;
  discountType: "PERCENT" | "FIXED";
  discountValue: number;
  maxDiscountInr?: number;
  minOrderInr: number;
  isActive: boolean;
}

export interface StockMovementView {
  id: string;
  shopId: string;
  productId: string;
  variantId?: string;
  productName?: string;
  invoiceId?: string;
  changeQty: number;
  reason: string;
  balanceAfter: number;
  actorName?: string;
  note?: string;
  createdAt: string;
}

export interface PosAuditLogView {
  id: string;
  invoiceId?: string;
  actorName?: string;
  actorRole: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface WhatsAppMessage {
  id: string;
  shopId: string;
  conversationId: string;
  direction: MessageDirection;
  senderType: MessageSenderType;
  body: string;
  mediaUrl?: string;
  mediaType?: InstagramMediaType;
  deliveryStatus?: InstagramDeliveryStatus;
  deliveryError?: string;
  sentAt: string;
}

export interface AiProductMediaAttachment {
  productId: string;
  name: string;
  imageUrl: string;
  caption: string;
  priceDisplay?: string | null;
}

export interface WhatsAppConversation {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  assignedUserId?: string;
  assignedUserName?: string;
  waThreadId: string;
  status: ConversationStatus;
  aiPaused: boolean;
  pendingAiDraft?: string;
  pendingAiDraftAt?: string;
  pendingAiMedia?: AiProductMediaAttachment[];
  lastInboundAt?: string;
  unreadCount: number;
  lastMessageAt: string;
  messages: WhatsAppMessage[];
}

export interface WhatsAppConnectionView {
  id: string;
  shopId: string;
  onboardingMode: WhatsAppOnboardingMode;
  businessId?: string;
  wabaId?: string;
  phoneNumberId?: string;
  displayPhoneNumber?: string;
  verifiedName?: string;
  coexistenceEligible: boolean;
  coexistenceActive: boolean;
  hasAccessToken: boolean;
  tokenExpiresAt?: string;
  grantedScopes: string[];
  connectionStatus: WhatsAppConnectionStatus;
  webhookSubscribed: boolean;
  lastSyncAt?: string;
  lastError?: string;
  lastErrorCode?: string;
}

export interface MembershipEntitlementView {
  planId: string;
  planCode?: string;
  planName: string;
  membershipStatus: MembershipStatus;
  planEligibleForAi: boolean;
  manualInboxAllowed: boolean;
  entitledForAi: boolean;
  canTriggerAutoReply: boolean;
  inGracePeriod: boolean;
  isTrialing?: boolean;
  trialEligible?: boolean;
  trialDaysRemaining?: number;
  trialHoursRemaining?: number;
  lockedPriceInr?: number;
  features?: SaasPlanFeatures;
  limits?: SaasPlanLimits;
  restrictedReasons?: string[];
  reason?: string;
  paidAt?: string;
  expiresAt?: string;
  graceEndsAt?: string;
  cancelledAt?: string;
  testModeAllowed: boolean;
}

export interface MembershipTransactionView {
  id: string;
  shopId: string;
  planTier: string;
  planId?: string;
  planCode?: string;
  planNameSnapshot?: string;
  durationDays?: number;
  agreedUnitPrice?: number;
  discountAmount?: number;
  upgradeCreditInr?: number;
  taxAmount?: number;
  amount: number;
  currency: string;
  status: string;
  gateway?: string;
  paymentMethod: string;
  providerReference?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  couponCode?: string;
  invoiceNumber?: string;
  refundAmount?: number;
  refundReference?: string;
  refundReason?: string;
  refundedAt?: string;
  failureReason?: string;
  isRenewal?: boolean;
  notes?: string;
  periodStart?: string;
  periodEnd?: string;
  createdAt: string;
}

export interface AiUsageSummaryView {
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  blockedByEntitlementCount: number;
  blockedByBudgetCount?: number;
  blockedByRateLimitCount?: number;
  providerErrorCount?: number;
  byChannel: { channel: string; requests: number; tokens: number; costInr: number }[];
  byProvider?: { provider: string; requests: number; tokens: number; costInr: number }[];
}

export interface AiModelCapabilityOption {
  id: string;
  label: string;
  supportsTools: boolean;
  supportsVision: boolean;
  inputRatePer1MUsd: number;
  outputRatePer1MUsd: number;
  notes?: string;
}

export interface AiProviderDescriptor {
  id: AiProviderId;
  label: string;
  vendor: string;
  description: string;
  defaultBaseUrl: string;
  requiresCustomEndpoint: boolean;
  supportsToolCalling: boolean;
  supportsVision: boolean;
  capabilityNote: string;
  models: AiModelCapabilityOption[];
}

export interface PlatformAiConfigView {
  provider: AiProviderId;
  model: string;
  hasApiKey: boolean;
  apiKeyMask?: string;
  customEndpoint?: string;
  enabled: boolean;
  allowFallback: boolean;
  fallbackProvider?: AiProviderId;
  fallbackModel?: string;
  lastTestedAt?: string;
  lastTestStatus?: string;
  lastTestError?: string;
}

export interface WhatsAppCostSummaryView {
  messagingMode: WhatsAppMessagingMode;
  coexistenceActive: boolean;
  monthlyMessagesSent: number;
  freeServiceQuotaMonthly: number;
  freeServiceUsedCount: number;
  additionalServiceCount: number;
  utilityTemplateCount: number;
  marketingTemplateCount: number;
  blockedByPolicyCount: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  monthlyBudgetInr: number;
  budgetAlertPercent: number;
  budgetPercentUsed: number;
  budgetAlertTriggered: boolean;
  budgetLimitReached: boolean;
}

export interface DailyUsagePoint {
  date: string;
  aiRequests: number;
  tokens: number;
  aiCostInr: number;
  failedRequests: number;
  whatsappMessages: number;
  whatsappCostInr: number;
  instagramMessages: number;
}

export interface InstagramUsageSummaryView {
  connected: boolean;
  monthlyInboundDms: number;
  monthlyOutboundDms: number;
  monthlyAiReplies: number;
  notes: string;
}

export interface SecurityAuditLogView {
  id: string;
  actorRole: string;
  action: string;
  summary: string;
  status: string;
  createdAt: string;
}

export interface CostBreakdownView {
  isEstimateOnly: boolean;
  disclaimer: string;
  aiProviderCost: {
    monthlyInr: number;
    monthlyUsd: number;
    monthlyTokensUsed: number;
    monthlyMessagesUsed: number;
    includedMonthlyTokens: number;
    includedMonthlyMessages: number;
    monthlyBudgetInr: number;
    budgetAlertPercent: number;
    budgetPercentUsed: number;
    budgetAlertTriggered: boolean;
    budgetLimitReached: boolean;
    paidToLabel: string;
    configMode: AiConfigMode;
    activeProvider: AiProviderId;
    activeModel: string;
  };
  whatsappMessagingCost: WhatsAppCostSummaryView;
  instagramUsage: InstagramUsageSummaryView;
  saasInfrastructureCost: {
    planId: string;
    planName: string;
    monthlyPlanFeeInr: number;
    estimatedHostingInfraInr: number;
    notes: string;
  };
  dailyUsage: DailyUsagePoint[];
}

export interface WebsiteIntegrationView {
  id: string;
  shopId: string;
  platform: WebsitePlatform;
  siteUrl: string;
  customProductsPath: string;
  customOrdersPath: string;
  customAuthMethod: CustomAuthMethod;
  customAuthHeader: string;
  productsListKey: string;
  ordersListKey: string;
  productMapping?: WebsiteProductFieldMap;
  orderMapping?: WebsiteOrderFieldMap;
  apiVersion: string;
  hasConsumerKey: boolean;
  hasConsumerSecret: boolean;
  hasAccessToken: boolean;
  credentialPreview?: string;
  webhookSecret?: string;
  syncProducts: boolean;
  syncOrders: boolean;
  connectionVerified: boolean;
  lastSyncStatus: "NOT_TESTED" | "CONNECTED" | "ERROR";
  lastSyncAt?: string;
  lastSyncError?: string;
  lastSyncedProductsCount: number;
  lastSyncedOrdersCount: number;
}

export interface InstagramConnectionView {
  id: string;
  shopId: string;
  oauthProvider: InstagramOAuthProvider;
  instagramUserId?: string;
  instagramUsername?: string;
  accountType?: string;
  profilePicUrl?: string;
  facebookPageId?: string;
  facebookPageName?: string;
  hasAccessToken: boolean;
  tokenExpiresAt?: string;
  grantedScopes: string[];
  connectionStatus: InstagramConnectionStatus;
  lastSyncAt?: string;
  lastError?: string;
  lastErrorCode?: string;
}

export interface InstagramMessage {
  id: string;
  shopId: string;
  conversationId: string;
  igMessageId?: string;
  direction: MessageDirection;
  senderType: "CUSTOMER" | "OWNER" | "STAFF" | "AI_ASSISTANT";
  body: string;
  mediaUrl?: string;
  mediaType: InstagramMediaType;
  deliveryStatus: InstagramDeliveryStatus;
  deliveryError?: string;
  sentAt: string;
}

export interface InstagramConversation {
  id: string;
  shopId: string;
  customerId?: string;
  customerName?: string;
  convertedOrderId?: string;
  assignedUserId?: string;
  assignedUserName?: string;
  igThreadId: string;
  participantIgId: string;
  participantUsername?: string;
  participantName?: string;
  participantProfilePic?: string;
  status: InstagramConversationStatus;
  categoryTag: InstagramCategoryTag;
  aiPaused: boolean;
  pendingAiDraft?: string;
  pendingAiDraftAt?: string;
  internalNotes?: string;
  unreadCount: number;
  lastInboundAt?: string;
  lastMessageAt: string;
  messages: InstagramMessage[];
}

export interface InstagramComment {
  id: string;
  shopId: string;
  igCommentId: string;
  igMediaId?: string;
  mediaCaption?: string;
  mediaPermalink?: string;
  commenterIgId?: string;
  commenterUsername?: string;
  text: string;
  timestamp: string;
  status: InstagramCommentStatus;
  publicReplyText?: string;
  publicRepliedAt?: string;
  privateReplyText?: string;
  privateRepliedAt?: string;
  privateReplySent: boolean;
}

export interface TeamMemberOption {
  id: string;
  fullName: string;
  role: UserRole;
}

export type PosPrintMode = "AUTO_PRINT" | "ASK_BEFORE_PRINT" | "MANUAL_ONLY";

export type PrinterRoleType =
  | "COUNTER"
  | "KITCHEN"
  | "PACKING"
  | "OFFICE"
  | "GENERAL";

export type PrinterConnectionType =
  | "USB"
  | "LAN_ETHERNET"
  | "WIFI"
  | "BLUETOOTH"
  | "OS_SYSTEM"
  | "BROWSER";

export type PrinterPaperSize = "58MM" | "80MM" | "A4";

export type PrinterDeviceStatus =
  | "UNVERIFIED"
  | "READY"
  | "OFFLINE"
  | "ERROR"
  | "BRIDGE_REQUIRED";

export type PrintDocumentType =
  | "INVOICE_RECEIPT"
  | "KITCHEN_TICKET"
  | "PACKING_SLIP"
  | "TEST_PAGE";

export type PrintJobStatus =
  | "PENDING"
  | "QUEUED_FOR_BRIDGE"
  | "PRINTING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface PrintTemplateOption {
  showLogo: boolean;
  showContact: boolean;
  showTaxId: boolean;
  showGstBreakdown: boolean;
  showDiscount: boolean;
  showPaymentMethod: boolean;
  showPricesOnKitchenTicket: boolean;
  showPaymentsOnKitchenTicket: boolean;
  showPricesOnPackingSlip: boolean;
  headerNote?: string;
  footerMessage?: string;
  copies: number;
}

export type PrintTemplatesSettings = {
  RECEIPT_58MM: PrintTemplateOption;
  RECEIPT_80MM: PrintTemplateOption;
  INVOICE_A4: PrintTemplateOption;
  KITCHEN_TICKET: PrintTemplateOption;
  PACKING_SLIP: PrintTemplateOption;
};

export interface PrinterProfileView {
  id: string;
  shopId: string;
  name: string;
  printerRole: PrinterRoleType;
  connectionType: PrinterConnectionType;
  paperSize: PrinterPaperSize;
  ipAddress?: string;
  port?: number;
  deviceIdentifier?: string;
  vendorId?: string;
  productId?: string;
  driverOrAppNote?: string;
  requiresBridge: boolean;
  isDefault: boolean;
  isActive: boolean;
  status: PrinterDeviceStatus;
  copies: number;
  lastTestedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrinterRoutingRuleView {
  id: string;
  shopId: string;
  printerId: string;
  printerName?: string;
  documentType: Exclude<PrintDocumentType, "TEST_PAGE">;
  orderSource: "ALL" | "POS" | "WEBSITE" | "WHATSAPP" | "INSTAGRAM";
  categoryId?: string;
  categoryName?: string;
  priority: number;
  copies: number;
  isActive: boolean;
  createdAt: string;
}

export interface PrinterBridgeDeviceView {
  id: string;
  shopId: string;
  name: string;
  tokenPrefix: string;
  hostPlatform?: string;
  reportedPrinters: { name: string; connection?: string; status?: string }[];
  status: "PAIRED" | "ONLINE" | "OFFLINE";
  lastSeenAt?: string;
  createdAt: string;
}

export interface PrintJobView {
  id: string;
  shopId: string;
  printerId?: string;
  printerName: string;
  invoiceId?: string;
  orderId?: string;
  documentType: PrintDocumentType;
  paperSize: PrinterPaperSize;
  connectionType: PrinterConnectionType;
  title: string;
  status: PrintJobStatus;
  attempts: number;
  maxAttempts: number;
  isReprint: boolean;
  dedupeKey?: string;
  errorMessage?: string;
  printableHtml?: string;
  escPosBase64?: string;
  createdByName?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaasPlanFeatures {
  dashboardAccess: boolean;
  websiteBuilder: boolean;
  customWebsiteIntegration: boolean;
  productCatalog: boolean;
  orderManagement: boolean;
  posBilling: boolean;
  invoiceGeneration: boolean;
  printerIntegration: boolean;
  whatsappIntegration: boolean;
  instagramIntegration: boolean;
  aiAssistant: boolean;
  aiProviderSelection: boolean;
  byokAllowed: boolean;
  staffAccounts: boolean;
  customerManagement: boolean;
  inventoryManagement: boolean;
  salesReports: boolean;
  advancedAnalytics: boolean;
  customBranding: boolean;
  prioritySupport: boolean;
}

export interface SaasPlanLimits {
  maxProducts: number; // -1 = unlimited
  maxMonthlyAiMessages: number;
  maxMonthlyAiTokens: number;
  maxWhatsAppAccounts: number;
  maxInstagramAccounts: number;
  maxStaffUsers: number;
  maxMonthlyOrders: number;
  maxStorageMb: number;
}

export type SaasBillingCycle =
  | "TRIAL"
  | "MONTHLY"
  | "QUARTERLY"
  | "HALF_YEARLY"
  | "YEARLY"
  | "LIFETIME"
  | "CUSTOM";

export interface SaasPlanView {
  id: string;
  code: string;
  tierKey: "STARTER" | "PRO_SAAS" | "ENTERPRISE";
  name: string;
  tagline?: string;
  description?: string;
  billingCycle: SaasBillingCycle;
  durationDays: number;
  priceInr: number | null;
  promoPriceInr: number | null;
  effectivePriceInr: number | null;
  discountPercent: number | null;
  savingsVsMonthlyInr?: number | null;
  savingsVsMonthlyPercent?: number | null;
  effectiveFrom: string;
  isEnabled: boolean;
  isPopular: boolean;
  isArchived: boolean;
  isTrialEligible: boolean;
  isLifetime: boolean;
  lifetimeScopeNote?: string;
  renewalPolicy: string;
  sortOrder: number;
  features: SaasPlanFeatures;
  limits: SaasPlanLimits;
}

export interface SaasPlanPriceHistoryView {
  id: string;
  planId: string;
  planCode: string;
  previousPriceInr: number | null;
  newPriceInr: number | null;
  previousPromoInr: number | null;
  newPromoInr: number | null;
  effectiveAt: string;
  changedByName?: string;
  reason?: string;
  createdAt: string;
}

export interface SaasCouponView {
  id: string;
  code: string;
  description?: string;
  discountType: "PERCENT" | "FIXED";
  discountValue: number;
  maxDiscountInr?: number;
  minPurchaseInr: number;
  eligiblePlanCsv?: string;
  firstPurchaseOnly: boolean;
  referralTag?: string;
  maxUses?: number;
  perBakeryLimit: number;
  usedCount: number;
  startsAt?: string;
  expiresAt?: string;
  isActive: boolean;
  createdAt: string;
}

export interface SaasPlatformPolicyView {
  companyName: string;
  companyAddress: string;
  companyGstin?: string;
  companyEmail: string;
  activePaymentGateway: "RAZORPAY" | "STRIPE";
  gstRatePercent: number;
  graceDays: number;
  graceAllowNewOrders: boolean;
  gracePauseAi: boolean;
  gracePauseChannels: boolean;
  graceAllowPos: boolean;
  graceAllowExport: boolean;
  prorationPolicy: "CREDIT_PRORATION" | "IMMEDIATE_FULL" | "END_OF_CYCLE";
  trialReminderHoursCsv: string;
  pricingPageTitle: string;
  pricingPageSubtitle: string;
}

export interface SaasNotificationTemplateView {
  id: string;
  eventKey: string;
  title: string;
  body: string;
  sendEmail: boolean;
  sendInApp: boolean;
  sendWa: boolean;
}

export interface SaasNotificationLogView {
  id: string;
  shopId: string;
  eventKey: string;
  title: string;
  message: string;
  channel: string;
  isRead: boolean;
  createdAt: string;
}

export interface SaasSubscriptionAuditView {
  id: string;
  shopId: string;
  actorName?: string;
  action: string;
  reason?: string;
  previousValue?: string;
  newValue?: string;
  createdAt: string;
}

export interface SaasAdminSubscriptionRow {
  shopId: string;
  shopName: string;
  slug: string;
  email: string;
  activePlanCode?: string;
  planTier: string;
  membershipStatus: MembershipStatus;
  lockedPriceInr?: number;
  membershipPaidAt?: string;
  membershipExpiresAt?: string;
  trialUsed: boolean;
  trialExpiresAt?: string;
  autoRenewEnabled: boolean;
  isActive: boolean;
  productsCount: number;
  staffCount: number;
  monthlyOrdersCount: number;
}
