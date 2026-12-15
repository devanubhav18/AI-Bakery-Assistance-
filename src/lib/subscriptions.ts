import { DEFAULT_CURRENCY, formatCurrency, normalizeCurrencyCode } from "@/lib/currency";

export interface SubscriptionPlanConfig {
  id: "STARTER" | "PRO_SAAS" | "ENTERPRISE";
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  aiAutomationIncluded: boolean;
  byokAllowed: boolean;
  manualInboxIncluded: boolean;
  includedMonthlyTokens: number;
  includedMonthlyMessages: number;
  allowedAiProviders: (
    | "openai"
    | "gemini"
    | "deepseek"
    | "claude"
    | "groq"
    | "custom_openai"
    | "self_hosted"
  )[];
  allowedChannels: ("WHATSAPP" | "INSTAGRAM")[];
  maxStaffUsers: number;
  /** Optional configurable prices by ISO currency code for international expansion */
  pricesByCurrency: Record<string, number>;
  features: string[];
  highlighted?: boolean;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanConfig[] = [
  {
    id: "STARTER",
    name: "Starter Bakery",
    tagline: "For boutique home bakers & single-counter cake studios",
    monthlyPriceInr: 999,
    aiAutomationIncluded: false,
    byokAllowed: false,
    manualInboxIncluded: true,
    includedMonthlyTokens: 0,
    includedMonthlyMessages: 0,
    allowedAiProviders: [],
    allowedChannels: ["WHATSAPP", "INSTAGRAM"],
    maxStaffUsers: 2,
    pricesByCurrency: { INR: 999, USD: 15, EUR: 14, GBP: 12 },
    features: [
      "Up to 100 catalog products & 2 staff accounts",
      "1 POS billing counter + GST invoices",
      "Published Mini Bakery Website",
      "Manual WhatsApp & Instagram inbox access (No AI auto-replies)",
    ],
  },
  {
    id: "PRO_SAAS",
    name: "Pro Bakery Suite",
    tagline: "Full AI automation & omnichannel sales for growing bakeries",
    monthlyPriceInr: 2499,
    aiAutomationIncluded: true,
    byokAllowed: true,
    manualInboxIncluded: true,
    includedMonthlyTokens: 1000000,
    includedMonthlyMessages: 2500,
    allowedAiProviders: [
      "openai",
      "gemini",
      "deepseek",
      "claude",
      "groq",
      "custom_openai",
      "self_hosted",
    ],
    allowedChannels: ["WHATSAPP", "INSTAGRAM"],
    maxStaffUsers: 10,
    pricesByCurrency: { INR: 2499, USD: 35, EUR: 32, GBP: 28 },
    highlighted: true,
    features: [
      "2,500 AI messages & 1M tokens/mo · Platform AI or BYOK unlocked",
      "All 7 AI engines (Groq, OpenAI, Gemini, DeepSeek, Claude, Custom, Self-Hosted)",
      "Official WhatsApp Cloud / Coexistence QR + Instagram DM automation",
      "Strict catalog price-sharing & owner custom-cake locks (10 staff)",
    ],
  },
  {
    id: "ENTERPRISE",
    name: "Multi-Outlet Chain",
    tagline: "For multi-branch bakeries & central kitchens",
    monthlyPriceInr: 5999,
    aiAutomationIncluded: true,
    byokAllowed: true,
    manualInboxIncluded: true,
    includedMonthlyTokens: 5000000,
    includedMonthlyMessages: 15000,
    allowedAiProviders: [
      "openai",
      "gemini",
      "deepseek",
      "claude",
      "groq",
      "custom_openai",
      "self_hosted",
    ],
    allowedChannels: ["WHATSAPP", "INSTAGRAM"],
    maxStaffUsers: 100,
    pricesByCurrency: { INR: 5999, USD: 79, EUR: 72, GBP: 62 },
    features: [
      "15,000 AI messages & 5M tokens/mo across multi-outlet shops",
      "All 7 AI engines, BYOK + self-hosted endpoints + unlimited staff",
      "Owner pricing governance, cost telemetry & security audit logs",
      "Priority WhatsApp Coexistence & Meta App Review onboarding",
    ],
  },
];

export function getSubscriptionPlan(tier?: string | null): SubscriptionPlanConfig {
  const normalized = (tier || "PRO_SAAS").replace("_PREVIEW", "").toUpperCase();
  return (
    SUBSCRIPTION_PLANS.find((p) => p.id === normalized) ?? SUBSCRIPTION_PLANS[1]
  );
}

export function getPlanAmountForCurrency(
  plan: SubscriptionPlanConfig,
  currency: string = DEFAULT_CURRENCY
): number {
  const code = normalizeCurrencyCode(currency);
  return plan.pricesByCurrency[code] ?? plan.monthlyPriceInr;
}

export function formatPlanPrice(
  plan: SubscriptionPlanConfig,
  currency: string = DEFAULT_CURRENCY
): string {
  const code = normalizeCurrencyCode(currency);
  const displayCode =
    plan.pricesByCurrency[code] !== undefined ? code : DEFAULT_CURRENCY;
  const amount = getPlanAmountForCurrency(plan, displayCode);
  return formatCurrency(amount, displayCode);
}
