/**
 * Server-side environment & integration status helper.
 *
 * SECURITY RULE:
 * - Never import this module into Client Components ("use client").
 * - Never expose secrets via NEXT_PUBLIC_* environment variables.
 */

export interface IntegrationStatus {
  database: {
    configured: boolean;
    provider: string;
  };
  auth: {
    configured: boolean;
  };
  whatsapp: {
    configured: boolean;
    embeddedSignupConfigured: boolean;
    coexistenceConfigured: boolean;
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
    razorpayConfigured?: boolean;
    razorpayMissingVars?: string[];
  };
  instagram: {
    instagramLoginConfigured: boolean;
    facebookLoginConfigured: boolean;
    webhookVerifyConfigured: boolean;
    missingVars: string[];
  };
  shopifyOAuth: {
    configured: boolean;
    missingVars: string[];
  };
}

export function getIntegrationStatus(): IntegrationStatus {
  const whatsappMissing: string[] = [];
  if (!process.env.WHATSAPP_ACCESS_TOKEN)
    whatsappMissing.push("WHATSAPP_ACCESS_TOKEN");
  if (!process.env.WHATSAPP_PHONE_NUMBER_ID)
    whatsappMissing.push("WHATSAPP_PHONE_NUMBER_ID");
  if (!process.env.WHATSAPP_VERIFY_TOKEN)
    whatsappMissing.push("WHATSAPP_VERIFY_TOKEN");

  const aiMissing: string[] = [];
  if (!process.env.AI_API_KEY) aiMissing.push("AI_API_KEY");

  const paymentMissing: string[] = [];
  if (!process.env.PAYMENT_SECRET_KEY) paymentMissing.push("PAYMENT_SECRET_KEY");
  if (!process.env.PAYMENT_WEBHOOK_SECRET)
    paymentMissing.push("PAYMENT_WEBHOOK_SECRET");

  const rzMissing: string[] = [];
  if (!process.env.RAZORPAY_KEY_ID?.trim()) rzMissing.push("RAZORPAY_KEY_ID");
  if (!process.env.RAZORPAY_KEY_SECRET?.trim()) rzMissing.push("RAZORPAY_KEY_SECRET");

  const igLoginConfigured = Boolean(
    process.env.META_INSTAGRAM_APP_ID && process.env.META_INSTAGRAM_APP_SECRET
  );
  const fbLoginConfigured = Boolean(
    process.env.META_APP_ID && process.env.META_APP_SECRET
  );
  const igWebhookVerifyConfigured = Boolean(
    process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN
  );
  const igMissing: string[] = [];
  if (!igLoginConfigured && !fbLoginConfigured) {
    igMissing.push("META_INSTAGRAM_APP_ID", "META_INSTAGRAM_APP_SECRET");
  }
  if (!igWebhookVerifyConfigured) {
    igMissing.push("INSTAGRAM_WEBHOOK_VERIFY_TOKEN");
  }

  return {
    database: {
      configured: Boolean(process.env.DATABASE_URL),
      provider: process.env.DATABASE_URL?.startsWith("postgresql")
        ? "PostgreSQL (Prisma)"
        : "SQLite Persistent DB (Prisma)",
    },
    auth: {
      configured: Boolean(
        process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16
      ),
    },
    whatsapp: {
      configured: whatsappMissing.length === 0,
      embeddedSignupConfigured: Boolean(
        process.env.META_APP_ID?.trim() &&
          process.env.META_APP_SECRET?.trim() &&
          process.env.META_WHATSAPP_CONFIG_ID?.trim()
      ),
      coexistenceConfigured: Boolean(
        process.env.META_APP_ID?.trim() &&
          process.env.META_APP_SECRET?.trim() &&
          (process.env.META_WHATSAPP_COEXISTENCE_CONFIG_ID?.trim() ||
            process.env.META_WHATSAPP_CONFIG_ID?.trim())
      ),
      missingVars: whatsappMissing,
    },
    ai: {
      configured: Boolean(
        process.env.GROQ_API_KEY?.trim() ||
          process.env.OPENAI_API_KEY?.trim() ||
          process.env.GEMINI_API_KEY?.trim() ||
          process.env.GOOGLE_AI_API_KEY?.trim() ||
          process.env.DEEPSEEK_API_KEY?.trim() ||
          process.env.ANTHROPIC_API_KEY?.trim() ||
          process.env.CUSTOM_AI_API_KEY?.trim() ||
          process.env.SELF_HOSTED_AI_ENDPOINT?.trim() ||
          process.env.AI_API_KEY?.trim()
      ),
      provider: process.env.GROQ_API_KEY?.trim()
        ? "groq"
        : process.env.OPENAI_API_KEY?.trim()
          ? "openai"
          : process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim()
            ? "gemini"
            : process.env.DEEPSEEK_API_KEY?.trim()
              ? "deepseek"
              : process.env.ANTHROPIC_API_KEY?.trim()
                ? "claude"
                : process.env.AI_PROVIDER || "groq",
      model: process.env.AI_MODEL || "qwen/qwen3.8-27b",
      missingVars:
        process.env.GROQ_API_KEY?.trim() ||
        process.env.OPENAI_API_KEY?.trim() ||
        process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_AI_API_KEY?.trim() ||
        process.env.DEEPSEEK_API_KEY?.trim() ||
        process.env.ANTHROPIC_API_KEY?.trim() ||
        process.env.CUSTOM_AI_API_KEY?.trim() ||
        process.env.SELF_HOSTED_AI_ENDPOINT?.trim() ||
        process.env.AI_API_KEY?.trim()
          ? []
          : [
              "GROQ_API_KEY (or OPENAI_API_KEY / GEMINI_API_KEY / DEEPSEEK_API_KEY / ANTHROPIC_API_KEY / AI Provider UI)",
            ],
    },
    payments: {
      configured: paymentMissing.length === 0 || rzMissing.length === 0,
      provider:
        rzMissing.length === 0
          ? "Razorpay"
          : paymentMissing.length === 0
            ? process.env.PAYMENT_PROVIDER || "stripe"
            : "razorpay",
      missingVars: rzMissing.length === 0 ? [] : rzMissing,
      razorpayConfigured: rzMissing.length === 0,
      razorpayMissingVars: rzMissing,
    },
    instagram: {
      instagramLoginConfigured: igLoginConfigured,
      facebookLoginConfigured: fbLoginConfigured,
      webhookVerifyConfigured: igWebhookVerifyConfigured,
      missingVars: igMissing,
    },
    shopifyOAuth: {
      configured: Boolean(
        process.env.SHOPIFY_CLIENT_ID?.trim() &&
          process.env.SHOPIFY_CLIENT_SECRET?.trim()
      ),
      missingVars: [
        ...(!process.env.SHOPIFY_CLIENT_ID?.trim()
          ? ["SHOPIFY_CLIENT_ID"]
          : []),
        ...(!process.env.SHOPIFY_CLIENT_SECRET?.trim()
          ? ["SHOPIFY_CLIENT_SECRET"]
          : []),
      ],
    },
  };
}
