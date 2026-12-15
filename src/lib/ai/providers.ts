import {
  GROQ_DEFAULT_MODEL,
  runGroqChatCompletionWithTools,
  stripLeakedModelTags,
} from "@/lib/ai/groqClient";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import type {
  AiConfigMode,
  AiModelCapabilityOption,
  AiProviderDescriptor,
  AiProviderId,
} from "@/types/database";
import type { Shop as PrismaShop } from "@prisma/client";

export interface BakeryAiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface EffectiveAiConfig {
  configMode: AiConfigMode;
  provider: AiProviderId;
  model: string;
  apiKey: string | null;
  customEndpoint?: string | null;
  platformEnabled: boolean;
  allowFallback: boolean;
  fallbackProvider?: AiProviderId | null;
  fallbackModel?: string | null;
  fallbackApiKey?: string | null;
  fallbackEndpoint?: string | null;
  sourceLabel: string;
}

export interface ProviderTestResult {
  ok: boolean;
  provider: AiProviderId;
  model: string;
  statusCategory:
    | "OK"
    | "INVALID_KEY"
    | "PROVIDER_OUTAGE"
    | "UNSUPPORTED_ENDPOINT"
    | "MISSING_KEY";
  latencyMs: number;
  supportsTools: boolean;
  supportsVision: boolean;
  replyPreview?: string;
  error?: string;
}

export interface UnifiedAiInvocationResult {
  ok: boolean;
  providerUsed: AiProviderId;
  modelUsed: string;
  replyText: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  usedFallback?: boolean;
  visionSupported: boolean;
  toolCallingSupported: boolean;
  errorCategory?: "INVALID_KEY" | "PROVIDER_OUTAGE" | "BAD_REQUEST" | "MISSING_KEY";
  error?: string;
}

export const AI_PROVIDER_CATALOG: AiProviderDescriptor[] = [
  {
    id: "openai",
    label: "OpenAI / ChatGPT API",
    vendor: "OpenAI",
    description:
      "Official OpenAI Responses API with multi-step function calling and image understanding.",
    defaultBaseUrl: "https://api.openai.com/v1",
    requiresCustomEndpoint: false,
    supportsToolCalling: true,
    supportsVision: true,
    capabilityNote: "Full tool calling & reference-image analysis supported.",
    models: [
      {
        id: "gpt-4.1-mini",
        label: "GPT-4.1 Mini (Recommended Balance)",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 0.4,
        outputRatePer1MUsd: 1.6,
      },
      {
        id: "gpt-4.1",
        label: "GPT-4.1 (High Reasoning)",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 2.0,
        outputRatePer1MUsd: 8.0,
      },
      {
        id: "gpt-4.1-nano",
        label: "GPT-4.1 Nano (Ultra Low Cost)",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 0.1,
        outputRatePer1MUsd: 0.4,
      },
      {
        id: "gpt-4o-mini",
        label: "GPT-4o Mini",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 0.15,
        outputRatePer1MUsd: 0.6,
      },
      {
        id: "gpt-4o",
        label: "GPT-4o",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 2.5,
        outputRatePer1MUsd: 10.0,
      },
    ],
  },
  {
    id: "gemini",
    label: "Google Gemini API",
    vendor: "Google AI Studio",
    description:
      "Google Gemini models using native generateContent, functionDeclarations, and multimodal cake image support.",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    requiresCustomEndpoint: false,
    supportsToolCalling: true,
    supportsVision: true,
    capabilityNote: "Supports tool calling & multimodal cake image inspection.",
    models: [
      {
        id: "gemini-2.5-flash",
        label: "Gemini 2.5 Flash (Fast & Cost-Effective)",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 0.15,
        outputRatePer1MUsd: 0.6,
      },
      {
        id: "gemini-2.5-pro",
        label: "Gemini 2.5 Pro",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 1.25,
        outputRatePer1MUsd: 10.0,
      },
      {
        id: "gemini-2.0-flash",
        label: "Gemini 2.0 Flash",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 0.1,
        outputRatePer1MUsd: 0.4,
      },
    ],
  },
  {
    id: "deepseek",
    label: "DeepSeek API",
    vendor: "DeepSeek",
    description:
      "Ultra-low-cost DeepSeek OpenAI-compatible API. Note: DeepSeek chat models handle text + tools, not vision image pixels.",
    defaultBaseUrl: "https://api.deepseek.com",
    requiresCustomEndpoint: false,
    supportsToolCalling: true,
    supportsVision: false,
    capabilityNote:
      "Text & tool calling supported (deepseek-chat). Image pixels NOT supported directly — reference cake images route via customer caption to owner review.",
    models: [
      {
        id: "deepseek-chat",
        label: "DeepSeek Chat (V3 — Tools Supported)",
        supportsTools: true,
        supportsVision: false,
        inputRatePer1MUsd: 0.27,
        outputRatePer1MUsd: 1.1,
        notes: "No direct image input; supports function calling.",
      },
      {
        id: "deepseek-reasoner",
        label: "DeepSeek Reasoner (R1 — Text Only)",
        supportsTools: false,
        supportsVision: false,
        inputRatePer1MUsd: 0.55,
        outputRatePer1MUsd: 2.19,
        notes: "Reasoning model; tool calling disabled in adapter.",
      },
    ],
  },
  {
    id: "claude",
    label: "Anthropic Claude API",
    vendor: "Anthropic",
    description:
      "Anthropic Messages API with native tool_use workflow, nuanced multilingual replies, and vision support.",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    requiresCustomEndpoint: false,
    supportsToolCalling: true,
    supportsVision: true,
    capabilityNote: "Full native Claude tool_use & multimodal support.",
    models: [
      {
        id: "claude-sonnet-4-20250514",
        label: "Claude Sonnet 4",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 3.0,
        outputRatePer1MUsd: 15.0,
      },
      {
        id: "claude-3-5-haiku-latest",
        label: "Claude 3.5 Haiku (Low Cost)",
        supportsTools: true,
        supportsVision: true,
        inputRatePer1MUsd: 0.8,
        outputRatePer1MUsd: 4.0,
      },
    ],
  },
  {
    id: "groq",
    label: "Groq Cloud API (Fast OSS / Llama / Qwen)",
    vendor: "Groq",
    description:
      "Ultra-fast Groq inference via official groq-sdk supporting OpenAI-style function/tool calling and Qwen 3.8 / GPT-OSS.",
    defaultBaseUrl: "https://api.groq.com",
    requiresCustomEndpoint: false,
    supportsToolCalling: true,
    supportsVision: false,
    capabilityNote:
      "Full tool_choice=\"auto\" function calling with follow-up completions & leaked <think>/<tool_call> tag stripping.",
    models: [
      {
        id: GROQ_DEFAULT_MODEL,
        label: "Qwen 3.8 27B (Groq Recommended)",
        supportsTools: true,
        supportsVision: false,
        inputRatePer1MUsd: 0.2,
        outputRatePer1MUsd: 0.6,
        notes: "Primary Groq bakery chatbot model (temperature 0.6, top_p 0.95, max 2048).",
      },
      {
        id: "openai/gpt-oss-20b",
        label: "OpenAI GPT-OSS 20B",
        supportsTools: true,
        supportsVision: false,
        inputRatePer1MUsd: 0.075,
        outputRatePer1MUsd: 0.3,
      },
      {
        id: "llama-3.3-70b-versatile",
        label: "Llama 3.3 70B Versatile",
        supportsTools: true,
        supportsVision: false,
        inputRatePer1MUsd: 0.59,
        outputRatePer1MUsd: 0.79,
      },
      {
        id: "llama-3.1-8b-instant",
        label: "Llama 3.1 8B Instant",
        supportsTools: true,
        supportsVision: false,
        inputRatePer1MUsd: 0.05,
        outputRatePer1MUsd: 0.08,
      },
    ],
  },
  {
    id: "custom_openai",
    label: "Custom OpenAI-Compatible API",
    vendor: "OpenRouter / Together / Groq / Proxy",
    description:
      "Connect any provider exposing an OpenAI-compatible /v1/chat/completions endpoint.",
    defaultBaseUrl: "https://api.openai.com/v1",
    requiresCustomEndpoint: true,
    supportsToolCalling: true,
    supportsVision: false,
    capabilityNote:
      "Tool calling attempted cleanly and degrades to grounded context if endpoint omits tools. Vision marked off by default.",
    models: [
      {
        id: "custom-model",
        label: "Custom Model ID (Specify Base URL & Model)",
        supportsTools: true,
        supportsVision: false,
        inputRatePer1MUsd: 0.3,
        outputRatePer1MUsd: 1.0,
      },
    ],
  },
  {
    id: "self_hosted",
    label: "Self-Hosted AI Endpoint",
    vendor: "Ollama / vLLM / LM Studio / LocalAI",
    description:
      "Run your own self-hosted LLM server with an OpenAI-compatible /v1/chat/completions endpoint.",
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    requiresCustomEndpoint: true,
    supportsToolCalling: true,
    supportsVision: false,
    capabilityNote:
      "Runs on your private host/GPU; supports function calling if your backend model supports OpenAI tools, or grounded prompt mode.",
    models: [
      {
        id: "llama3.1:8b",
        label: "Self-Hosted Model (e.g. llama3.1:8b / qwen2.5)",
        supportsTools: true,
        supportsVision: false,
        inputRatePer1MUsd: 0,
        outputRatePer1MUsd: 0,
      },
    ],
  },
];

export function isValidAiProvider(val?: string | null): val is AiProviderId {
  return Boolean(
    val &&
      [
        "openai",
        "gemini",
        "deepseek",
        "claude",
        "groq",
        "custom_openai",
        "self_hosted",
      ].includes(val)
  );
}

export function getProviderDescriptor(provider: AiProviderId): AiProviderDescriptor {
  return (
    AI_PROVIDER_CATALOG.find((p) => p.id === provider) ?? AI_PROVIDER_CATALOG[0]
  );
}

export function getModelCapabilities(
  provider: AiProviderId,
  model?: string | null
): AiModelCapabilityOption {
  const desc = getProviderDescriptor(provider);
  const found = model ? desc.models.find((m) => m.id === model) : undefined;
  if (found) return found;
  const fallback = desc.models[0];
  return {
    ...fallback,
    id: model?.trim() || fallback.id,
    label: model?.trim() || fallback.label,
  };
}

export function estimateProviderCost(params: {
  provider: AiProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
}): { estimatedCostUsd: number; estimatedCostInr: number } {
  const cap = getModelCapabilities(params.provider, params.model);
  const usd =
    (params.inputTokens * cap.inputRatePer1MUsd +
      params.outputTokens * cap.outputRatePer1MUsd) /
    1_000_000;
  const usdToInr = Number(process.env.USD_TO_INR_RATE || 85);
  return {
    estimatedCostUsd: Number(usd.toFixed(6)),
    estimatedCostInr: Number((usd * usdToInr).toFixed(4)),
  };
}

function getEnvApiKeyForProvider(provider: AiProviderId): string | null {
  switch (provider) {
    case "openai":
      return (
        process.env.OPENAI_API_KEY?.trim() ||
        (process.env.AI_PROVIDER === "openai" ? process.env.AI_API_KEY?.trim() : "") ||
        null
      );
    case "gemini":
      return (
        process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_AI_API_KEY?.trim() ||
        (process.env.AI_PROVIDER === "gemini" ? process.env.AI_API_KEY?.trim() : "") ||
        null
      );
    case "deepseek":
      return process.env.DEEPSEEK_API_KEY?.trim() || null;
    case "claude":
      return process.env.ANTHROPIC_API_KEY?.trim() || null;
    case "groq":
      return (
        process.env.GROQ_API_KEY?.trim() ||
        (process.env.AI_PROVIDER === "groq" ? process.env.AI_API_KEY?.trim() : "") ||
        null
      );
    case "custom_openai":
      return process.env.CUSTOM_AI_API_KEY?.trim() || process.env.AI_API_KEY?.trim() || null;
    case "self_hosted":
      return process.env.SELF_HOSTED_AI_API_KEY?.trim() || "local-no-key-required";
    default:
      return null;
  }
}

export function normalizeChatCompletionsEndpoint(
  baseUrl?: string | null,
  defaultBaseUrl?: string
): string {
  const raw = (baseUrl?.trim() || defaultBaseUrl || "").replace(/\/+$/, "");
  if (!raw) return "";
  if (raw.endsWith("/chat/completions")) return raw;
  return `${raw}/chat/completions`;
}

export function isValidHttpEndpoint(urlStr?: string | null): boolean {
  if (!urlStr?.trim()) return false;
  try {
    const parsed = new URL(urlStr.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export async function getOrInitPlatformAiConfig() {
  let row = await prisma.platformAiConfig.findUnique({
    where: { id: "default" },
  });
  if (!row) {
    const defaultProvider: AiProviderId = isValidAiProvider(process.env.AI_PROVIDER)
      ? process.env.AI_PROVIDER
      : process.env.GROQ_API_KEY?.trim()
        ? "groq"
        : "openai";
    const defaultModel =
      process.env.AI_MODEL?.trim() || getProviderDescriptor(defaultProvider).models[0].id;
    row = await prisma.platformAiConfig.create({
      data: {
        id: "default",
        provider: defaultProvider,
        model: defaultModel,
        enabled: true,
        allowFallback: false,
      },
    });
  }
  return row;
}

/**
 * Resolves the tenant's active AI configuration:
 * - Option B (BYOK): Strictly uses this bakery's encrypted BYOK key, provider, model & endpoint.
 * - Option A (PLATFORM_MANAGED): Uses Platform Admin's DB config (plus server .env fallback if unset).
 * Never silently switches providers unless `allowFallback` is explicitly enabled.
 */
export async function resolveEffectiveAiConfig(
  shop: Pick<
    PrismaShop,
    | "id"
    | "aiConfigMode"
    | "aiProvider"
    | "aiModel"
    | "aiApiKeyEnc"
    | "aiCustomEndpoint"
    | "aiAllowFallback"
    | "aiFallbackProvider"
    | "aiFallbackModel"
  >
): Promise<EffectiveAiConfig> {
  const platformCfg = await getOrInitPlatformAiConfig();
  const mode: AiConfigMode =
    shop.aiConfigMode === "BYOK" ? "BYOK" : "PLATFORM_MANAGED";

  if (mode === "BYOK") {
    const provider: AiProviderId = isValidAiProvider(shop.aiProvider)
      ? shop.aiProvider
      : "openai";
    const model =
      shop.aiModel?.trim() || getProviderDescriptor(provider).models[0].id;
    const decrypted = decryptSecret(shop.aiApiKeyEnc);
    const apiKey =
      decrypted ||
      (provider === "self_hosted" ? "self-hosted-optional-key" : null);

    const fbProvider = isValidAiProvider(shop.aiFallbackProvider)
      ? shop.aiFallbackProvider
      : null;

    return {
      configMode: "BYOK",
      provider,
      model,
      apiKey,
      customEndpoint: shop.aiCustomEndpoint,
      platformEnabled: true,
      allowFallback: Boolean(shop.aiAllowFallback && fbProvider),
      fallbackProvider: fbProvider,
      fallbackModel:
        shop.aiFallbackModel ||
        (fbProvider ? getProviderDescriptor(fbProvider).models[0].id : null),
      fallbackApiKey:
        shop.aiAllowFallback && fbProvider
          ? getEnvApiKeyForProvider(fbProvider)
          : null,
      fallbackEndpoint: null,
      sourceLabel: `Tenant BYOK (${getProviderDescriptor(provider).label})`,
    };
  }

  // Option A — Platform Managed AI
  const provider: AiProviderId = isValidAiProvider(platformCfg.provider)
    ? platformCfg.provider
    : "openai";
  const model =
    platformCfg.model?.trim() || getProviderDescriptor(provider).models[0].id;
  const decryptedPlatformKey = decryptSecret(platformCfg.apiKeyEnc);
  const apiKey = decryptedPlatformKey || getEnvApiKeyForProvider(provider);
  const fbProvider = isValidAiProvider(platformCfg.fallbackProvider)
    ? platformCfg.fallbackProvider
    : null;

  return {
    configMode: "PLATFORM_MANAGED",
    provider,
    model,
    apiKey,
    customEndpoint:
      platformCfg.customEndpoint ||
      (provider === "self_hosted"
        ? process.env.SELF_HOSTED_AI_ENDPOINT?.trim() || null
        : provider === "custom_openai"
          ? process.env.CUSTOM_AI_ENDPOINT?.trim() || null
          : null),
    platformEnabled: platformCfg.enabled,
    allowFallback: Boolean(platformCfg.allowFallback && fbProvider),
    fallbackProvider: fbProvider,
    fallbackModel:
      platformCfg.fallbackModel ||
      (fbProvider ? getProviderDescriptor(fbProvider).models[0].id : null),
    fallbackApiKey:
      platformCfg.allowFallback && fbProvider
        ? getEnvApiKeyForProvider(fbProvider)
        : null,
    fallbackEndpoint: null,
    sourceLabel: `Platform AI (${getProviderDescriptor(provider).label})`,
  };
}

function classifyHttpError(
  status: number
): "INVALID_KEY" | "PROVIDER_OUTAGE" | "BAD_REQUEST" {
  if (status === 401 || status === 403) return "INVALID_KEY";
  if (status >= 500 || status === 429 || status === 408) return "PROVIDER_OUTAGE";
  return "BAD_REQUEST";
}

async function runSingleProviderAttempt(params: {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  customEndpoint?: string | null;
  instructions: string;
  customerMessage: string;
  history: { role: "user" | "assistant"; content: string }[];
  tools: BakeryAiToolDefinition[];
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  hasReferenceImage?: boolean;
  referenceImageUrl?: string | null;
  fallbackCatalogJson?: string;
}): Promise<UnifiedAiInvocationResult> {
  const caps = getModelCapabilities(params.provider, params.model);
  const canUseTools = caps.supportsTools && params.tools.length > 0;
  const userMessageWithMediaNote =
    params.hasReferenceImage && !caps.supportsVision
      ? `${params.customerMessage}\n[System note: Customer attached a reference image (${params.referenceImageUrl || "attachment"}), and the active AI model (${params.model}) is text-only. Do NOT guess visual cake details or custom cake pricing — collect customer preferences and route for bakery owner review.]`
      : params.customerMessage;

  let totalIn = 0;
  let totalOut = 0;
  let replyText = "";

  try {
    if (params.provider === "openai" && !params.customEndpoint?.trim()) {
      const apiTools = canUseTools
        ? params.tools.map((t) => ({
            type: "function",
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          }))
        : undefined;

      const userContent: unknown =
        params.hasReferenceImage &&
        caps.supportsVision &&
        params.referenceImageUrl &&
        /^https?:\/\//i.test(params.referenceImageUrl)
          ? [
              { type: "input_text", text: userMessageWithMediaNote },
              { type: "input_image", image_url: params.referenceImageUrl },
            ]
          : userMessageWithMediaNote;

      let previousResponseId: string | undefined;
      let nextInput: unknown = [
        ...params.history,
        { role: "user", content: userContent },
      ];

      for (let step = 0; step < 5; step++) {
        const body: Record<string, unknown> = {
          model: params.model,
          instructions: params.instructions,
          input: nextInput,
          temperature: 0.2,
        };
        if (apiTools) body.tools = apiTools;
        if (previousResponseId) body.previous_response_id = previousResponseId;

        const res = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${params.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(20000),
        });

        const json = (await res.json().catch(() => ({}))) as {
          id?: string;
          output_text?: string;
          output?: {
            type?: string;
            call_id?: string;
            name?: string;
            arguments?: string;
            content?: { type?: string; text?: string }[];
          }[];
          usage?: { input_tokens?: number; output_tokens?: number };
          error?: { message?: string };
        };

        if (!res.ok) {
          return {
            ok: false,
            providerUsed: params.provider,
            modelUsed: params.model,
            replyText: "",
            inputTokens: totalIn,
            outputTokens: totalOut,
            ...estimateProviderCost({
              provider: params.provider,
              model: params.model,
              inputTokens: totalIn,
              outputTokens: totalOut,
            }),
            visionSupported: caps.supportsVision,
            toolCallingSupported: canUseTools,
            errorCategory: classifyHttpError(res.status),
            error:
              json.error?.message || `OpenAI API error (HTTP ${res.status})`,
          };
        }

        totalIn += json.usage?.input_tokens ?? 0;
        totalOut += json.usage?.output_tokens ?? 0;
        previousResponseId = json.id;

        const fnCalls = (json.output ?? []).filter(
          (i) => i.type === "function_call" && i.call_id && i.name
        );

        if (fnCalls.length === 0) {
          replyText =
            json.output_text?.trim() ||
            (json.output ?? [])
              .filter((o) => o.type === "message")
              .flatMap((o) => o.content ?? [])
              .map((c) => c.text ?? "")
              .join("\n")
              .trim();
          break;
        }

        const outputs: {
          type: "function_call_output";
          call_id: string;
          output: string;
        }[] = [];
        for (const c of fnCalls) {
          let args: Record<string, unknown> = {};
          try {
            args = c.arguments
              ? (JSON.parse(c.arguments) as Record<string, unknown>)
              : {};
          } catch {
            args = {};
          }
          const out = await params.executeTool(c.name!, args);
          outputs.push({
            type: "function_call_output",
            call_id: c.call_id!,
            output: JSON.stringify(out),
          });
        }
        nextInput = outputs;
      }
    } else if (params.provider === "claude") {
      const endpoint = params.customEndpoint?.trim()
        ? `${params.customEndpoint.replace(/\/+$/, "")}/messages`
        : "https://api.anthropic.com/v1/messages";
      const anthropicTools = canUseTools
        ? params.tools.map((t) => ({
            name: t.name,
            description: t.description,
            input_schema: t.parameters,
          }))
        : undefined;

      const userBlocks: unknown =
        params.hasReferenceImage &&
        caps.supportsVision &&
        params.referenceImageUrl &&
        /^https?:\/\//i.test(params.referenceImageUrl)
          ? [
              {
                type: "image",
                source: { type: "url", url: params.referenceImageUrl },
              },
              { type: "text", text: userMessageWithMediaNote },
            ]
          : userMessageWithMediaNote;

      const messages: Record<string, unknown>[] = [
        ...params.history.map((h) => ({ role: h.role, content: h.content })),
        { role: "user", content: userBlocks },
      ];

      for (let step = 0; step < 5; step++) {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "x-api-key": params.apiKey,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: params.model,
            max_tokens: 700,
            system: params.instructions,
            messages,
            ...(anthropicTools ? { tools: anthropicTools } : {}),
            temperature: 0.2,
          }),
          signal: AbortSignal.timeout(20000),
        });

        const json = (await res.json().catch(() => ({}))) as {
          content?: {
            type?: string;
            id?: string;
            name?: string;
            input?: Record<string, unknown>;
            text?: string;
          }[];
          usage?: { input_tokens?: number; output_tokens?: number };
          error?: { message?: string };
        };

        if (!res.ok) {
          return {
            ok: false,
            providerUsed: params.provider,
            modelUsed: params.model,
            replyText: "",
            inputTokens: totalIn,
            outputTokens: totalOut,
            ...estimateProviderCost({
              provider: params.provider,
              model: params.model,
              inputTokens: totalIn,
              outputTokens: totalOut,
            }),
            visionSupported: caps.supportsVision,
            toolCallingSupported: canUseTools,
            errorCategory: classifyHttpError(res.status),
            error:
              json.error?.message || `Anthropic API error (HTTP ${res.status})`,
          };
        }

        totalIn += json.usage?.input_tokens ?? 0;
        totalOut += json.usage?.output_tokens ?? 0;

        const blocks = json.content ?? [];
        const toolUses = blocks.filter(
          (b) => b.type === "tool_use" && b.id && b.name
        );

        if (toolUses.length === 0) {
          replyText = blocks
            .filter((b) => b.type === "text" && b.text)
            .map((b) => b.text!)
            .join("\n")
            .trim();
          break;
        }

        messages.push({ role: "assistant", content: blocks });
        const toolResults: Record<string, unknown>[] = [];
        for (const tu of toolUses) {
          const out = await params.executeTool(tu.name!, tu.input ?? {});
          toolResults.push({
            type: "tool_result",
            tool_use_id: tu.id!,
            content: JSON.stringify(out),
          });
        }
        messages.push({ role: "user", content: toolResults });
      }
    } else if (params.provider === "gemini") {
      const base = (
        params.customEndpoint?.trim() ||
        "https://generativelanguage.googleapis.com/v1beta"
      ).replace(/\/+$/, "");
      const url = `${base}/models/${encodeURIComponent(
        params.model
      )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

      const contents: Record<string, unknown>[] = [
        ...params.history.map((h) => ({
          role: h.role === "assistant" ? "model" : "user",
          parts: [{ text: h.content }],
        })),
        {
          role: "user",
          parts: [{ text: userMessageWithMediaNote }],
        },
      ];

      const geminiTools = canUseTools
        ? [
            {
              functionDeclarations: params.tools.map((t) => {
                const { additionalProperties: _omit, ...cleanParams } =
                  t.parameters as Record<string, unknown>;
                void _omit;
                return {
                  name: t.name,
                  description: t.description,
                  parameters: cleanParams,
                };
              }),
            },
          ]
        : undefined;

      for (let step = 0; step < 5; step++) {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.instructions }] },
            contents,
            ...(geminiTools ? { tools: geminiTools } : {}),
            generationConfig: { temperature: 0.2 },
          }),
          signal: AbortSignal.timeout(20000),
        });

        const json = (await res.json().catch(() => ({}))) as {
          candidates?: {
            content?: {
              parts?: {
                text?: string;
                functionCall?: {
                  name?: string;
                  args?: Record<string, unknown>;
                };
              }[];
            };
          }[];
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
          };
          error?: { message?: string };
        };

        if (!res.ok) {
          return {
            ok: false,
            providerUsed: params.provider,
            modelUsed: params.model,
            replyText: "",
            inputTokens: totalIn,
            outputTokens: totalOut,
            ...estimateProviderCost({
              provider: params.provider,
              model: params.model,
              inputTokens: totalIn,
              outputTokens: totalOut,
            }),
            visionSupported: caps.supportsVision,
            toolCallingSupported: canUseTools,
            errorCategory: classifyHttpError(res.status),
            error:
              json.error?.message || `Gemini API error (HTTP ${res.status})`,
          };
        }

        totalIn += json.usageMetadata?.promptTokenCount ?? 0;
        totalOut += json.usageMetadata?.candidatesTokenCount ?? 0;

        const parts = json.candidates?.[0]?.content?.parts ?? [];
        const fnCalls = parts.filter((p) => p.functionCall?.name);

        if (fnCalls.length === 0) {
          replyText = parts
            .filter((p) => p.text)
            .map((p) => p.text!)
            .join("\n")
            .trim();
          break;
        }

        contents.push({ role: "model", parts });
        const fnResponses: Record<string, unknown>[] = [];
        for (const call of fnCalls) {
          const out = await params.executeTool(
            call.functionCall!.name!,
            call.functionCall!.args ?? {}
          );
          fnResponses.push({
            functionResponse: {
              name: call.functionCall!.name!,
              response: { result: out },
            },
          });
        }
        contents.push({ role: "user", parts: fnResponses });
      }
    } else if (params.provider === "groq") {
      const groqRes = await runGroqChatCompletionWithTools({
        apiKey: params.apiKey,
        baseURL: params.customEndpoint,
        model: params.model,
        instructions: canUseTools
          ? params.instructions
          : `${params.instructions}\n\nGROUNDED BAKERY CATALOG CONTEXT:\n${params.fallbackCatalogJson || "[]"}`,
        customerMessage: userMessageWithMediaNote,
        history: params.history,
        tools: canUseTools ? params.tools : [],
        executeTool: params.executeTool,
      });

      totalIn += groqRes.inputTokens;
      totalOut += groqRes.outputTokens;
      if (!groqRes.ok) {
        return {
          ok: false,
          providerUsed: params.provider,
          modelUsed: groqRes.modelUsed,
          replyText: "",
          inputTokens: totalIn,
          outputTokens: totalOut,
          ...estimateProviderCost({
            provider: params.provider,
            model: groqRes.modelUsed,
            inputTokens: totalIn,
            outputTokens: totalOut,
          }),
          visionSupported: caps.supportsVision,
          toolCallingSupported: canUseTools,
          errorCategory: groqRes.errorCategory || "PROVIDER_OUTAGE",
          error: groqRes.error || "Groq API request failed",
        };
      }
      replyText = groqRes.replyText;
    } else {
      // DeepSeek / Custom OpenAI-Compatible / Self-Hosted OpenAI Chat Completions Adapter
      const desc = getProviderDescriptor(params.provider);
      const endpoint = normalizeChatCompletionsEndpoint(
        params.customEndpoint,
        desc.defaultBaseUrl
      );
      if (!isValidHttpEndpoint(endpoint)) {
        return {
          ok: false,
          providerUsed: params.provider,
          modelUsed: params.model,
          replyText: "",
          inputTokens: 0,
          outputTokens: 0,
          estimatedCostUsd: 0,
          estimatedCostInr: 0,
          visionSupported: caps.supportsVision,
          toolCallingSupported: canUseTools,
          errorCategory: "BAD_REQUEST",
          error: `Valid HTTP/HTTPS endpoint URL is required for ${desc.label}.`,
        };
      }

      const systemContent = canUseTools
        ? params.instructions
        : `${params.instructions}\n\nGROUNDED BAKERY CATALOG CONTEXT:\n${params.fallbackCatalogJson || "[]"}`;

      const messages: Record<string, unknown>[] = [
        { role: "system", content: systemContent },
        ...params.history.map((h) => ({ role: h.role, content: h.content })),
        { role: "user", content: userMessageWithMediaNote },
      ];

      const openAiTools = canUseTools
        ? params.tools.map((t) => ({
            type: "function",
            function: {
              name: t.name,
              description: t.description,
              parameters: t.parameters,
            },
          }))
        : undefined;

      for (let step = 0; step < 5; step++) {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${params.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: params.model,
            messages,
            ...(openAiTools ? { tools: openAiTools } : {}),
            temperature: 0.2,
          }),
          signal: AbortSignal.timeout(20000),
        });

        const json = (await res.json().catch(() => ({}))) as {
          choices?: {
            message?: {
              content?: string | null;
              tool_calls?: {
                id?: string;
                function?: { name?: string; arguments?: string };
              }[];
            };
          }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          error?: { message?: string };
        };

        if (!res.ok) {
          return {
            ok: false,
            providerUsed: params.provider,
            modelUsed: params.model,
            replyText: "",
            inputTokens: totalIn,
            outputTokens: totalOut,
            ...estimateProviderCost({
              provider: params.provider,
              model: params.model,
              inputTokens: totalIn,
              outputTokens: totalOut,
            }),
            visionSupported: caps.supportsVision,
            toolCallingSupported: canUseTools,
            errorCategory: classifyHttpError(res.status),
            error:
              json.error?.message ||
              `${desc.label} API error (HTTP ${res.status})`,
          };
        }

        totalIn += json.usage?.prompt_tokens ?? 0;
        totalOut += json.usage?.completion_tokens ?? 0;

        const choiceMsg = json.choices?.[0]?.message;
        const toolCalls = choiceMsg?.tool_calls ?? [];
        if (toolCalls.length === 0) {
          replyText = (choiceMsg?.content || "").trim();
          break;
        }

        messages.push({
          role: "assistant",
          content: choiceMsg?.content ?? "",
          tool_calls: toolCalls,
        });

        for (const tc of toolCalls) {
          let args: Record<string, unknown> = {};
          try {
            args = tc.function?.arguments
              ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
              : {};
          } catch {
            args = {};
          }
          const out = await params.executeTool(tc.function?.name || "", args);
          messages.push({
            role: "tool",
            tool_call_id: tc.id || `call_${Date.now()}`,
            content: JSON.stringify(out),
          });
        }
      }
    }

    const cleanReply = stripLeakedModelTags(replyText);
    const cost = estimateProviderCost({
      provider: params.provider,
      model: params.model,
      inputTokens: totalIn,
      outputTokens: totalOut,
    });

    return {
      ok: true,
      providerUsed: params.provider,
      modelUsed: params.model,
      replyText:
        cleanReply ||
        "Thank you for contacting our bakery! Our team will assist you shortly.",
      inputTokens: totalIn,
      outputTokens: totalOut,
      estimatedCostUsd: cost.estimatedCostUsd,
      estimatedCostInr: cost.estimatedCostInr,
      visionSupported: caps.supportsVision,
      toolCallingSupported: canUseTools,
    };
  } catch (err) {
    return {
      ok: false,
      providerUsed: params.provider,
      modelUsed: params.model,
      replyText: "",
      inputTokens: totalIn,
      outputTokens: totalOut,
      ...estimateProviderCost({
        provider: params.provider,
        model: params.model,
        inputTokens: totalIn,
        outputTokens: totalOut,
      }),
      visionSupported: caps.supportsVision,
      toolCallingSupported: canUseTools,
      errorCategory: "PROVIDER_OUTAGE",
      error:
        err instanceof Error
          ? `${params.provider} request failed: ${err.message}`
          : `${params.provider} provider unreachable.`,
    };
  }
}

/**
 * Shared provider execution wrapper.
 * Strictly honors `allowFallback === false` (default) so another AI provider is NEVER charged unexpectedly.
 */
export async function invokeAiProviderAgent(params: {
  config: EffectiveAiConfig;
  instructions: string;
  customerMessage: string;
  history: { role: "user" | "assistant"; content: string }[];
  tools: BakeryAiToolDefinition[];
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  hasReferenceImage?: boolean;
  referenceImageUrl?: string | null;
  fallbackCatalogJson?: string;
}): Promise<UnifiedAiInvocationResult> {
  if (!params.config.apiKey) {
    return {
      ok: false,
      providerUsed: params.config.provider,
      modelUsed: params.config.model,
      replyText: "",
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      visionSupported: getModelCapabilities(
        params.config.provider,
        params.config.model
      ).supportsVision,
      toolCallingSupported: getModelCapabilities(
        params.config.provider,
        params.config.model
      ).supportsTools,
      errorCategory: "MISSING_KEY",
      error: `No API key is configured for ${getProviderDescriptor(params.config.provider).label}.`,
    };
  }

  const primaryRes = await runSingleProviderAttempt({
    provider: params.config.provider,
    model: params.config.model,
    apiKey: params.config.apiKey,
    customEndpoint: params.config.customEndpoint,
    instructions: params.instructions,
    customerMessage: params.customerMessage,
    history: params.history,
    tools: params.tools,
    executeTool: params.executeTool,
    hasReferenceImage: params.hasReferenceImage,
    referenceImageUrl: params.referenceImageUrl,
    fallbackCatalogJson: params.fallbackCatalogJson,
  });

  if (primaryRes.ok) {
    return primaryRes;
  }

  // Only invoke fallback if explicitly opted-in AND valid fallback provider + key exist
  if (
    params.config.allowFallback &&
    params.config.fallbackProvider &&
    params.config.fallbackModel &&
    params.config.fallbackApiKey
  ) {
    const fbRes = await runSingleProviderAttempt({
      provider: params.config.fallbackProvider,
      model: params.config.fallbackModel,
      apiKey: params.config.fallbackApiKey,
      customEndpoint: params.config.fallbackEndpoint,
      instructions: params.instructions,
      customerMessage: params.customerMessage,
      history: params.history,
      tools: params.tools,
      executeTool: params.executeTool,
      hasReferenceImage: params.hasReferenceImage,
      referenceImageUrl: params.referenceImageUrl,
      fallbackCatalogJson: params.fallbackCatalogJson,
    });
    if (fbRes.ok) {
      return { ...fbRes, usedFallback: true };
    }
  }

  return primaryRes;
}

/**
 * Live connection & key validation test against the chosen AI provider adapter.
 * Never fabricates a successful test result when keys or endpoints fail.
 */
export async function testAiProviderConnection(params: {
  provider: AiProviderId;
  model: string;
  apiKey?: string | null;
  customEndpoint?: string | null;
}): Promise<ProviderTestResult> {
  const start = Date.now();
  const caps = getModelCapabilities(params.provider, params.model);
  const effectiveKey =
    params.apiKey?.trim() || getEnvApiKeyForProvider(params.provider);

  if (!effectiveKey && params.provider !== "self_hosted") {
    return {
      ok: false,
      provider: params.provider,
      model: caps.id,
      statusCategory: "MISSING_KEY",
      latencyMs: Date.now() - start,
      supportsTools: caps.supportsTools,
      supportsVision: caps.supportsVision,
      error: `API key is missing for ${getProviderDescriptor(params.provider).label}.`,
    };
  }

  if (
    (params.provider === "custom_openai" || params.provider === "self_hosted") &&
    !isValidHttpEndpoint(params.customEndpoint)
  ) {
    return {
      ok: false,
      provider: params.provider,
      model: caps.id,
      statusCategory: "UNSUPPORTED_ENDPOINT",
      latencyMs: Date.now() - start,
      supportsTools: caps.supportsTools,
      supportsVision: caps.supportsVision,
      error: "A valid http:// or https:// base endpoint URL is required.",
    };
  }

  const probe = await runSingleProviderAttempt({
    provider: params.provider,
    model: caps.id,
    apiKey: effectiveKey || "local",
    customEndpoint: params.customEndpoint,
    instructions:
      "You are verifying connectivity for an artisan bakery assistant. Reply strictly with OK.",
    customerMessage: "Connection health check. Reply with OK.",
    history: [],
    tools: [],
    executeTool: async () => ({}),
  });

  const latencyMs = Date.now() - start;
  if (probe.ok) {
    return {
      ok: true,
      provider: params.provider,
      model: caps.id,
      statusCategory: "OK",
      latencyMs,
      supportsTools: caps.supportsTools,
      supportsVision: caps.supportsVision,
      replyPreview: probe.replyText.slice(0, 120),
    };
  }

  return {
    ok: false,
    provider: params.provider,
    model: caps.id,
    statusCategory:
      probe.errorCategory === "INVALID_KEY"
        ? "INVALID_KEY"
        : probe.errorCategory === "PROVIDER_OUTAGE"
          ? "PROVIDER_OUTAGE"
          : "UNSUPPORTED_ENDPOINT",
    latencyMs,
    supportsTools: caps.supportsTools,
    supportsVision: caps.supportsVision,
    error: probe.error || "Connection test failed.",
  };
}
