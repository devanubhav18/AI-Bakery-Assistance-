import Groq, { APIError } from "groq-sdk";
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "groq-sdk/resources/chat/completions";

export const GROQ_DEFAULT_MODEL = "qwen/qwen3.8-27b";
export const GROQ_DEFAULT_TEMPERATURE = 0.6;
export const GROQ_DEFAULT_TOP_P = 0.95;
export const GROQ_DEFAULT_MAX_COMPLETION_TOKENS = 2048;

export interface GroqToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface GroqCompletionOptions {
  apiKey: string;
  baseURL?: string | null;
  model?: string;
  instructions: string;
  customerMessage: string;
  history: { role: "user" | "assistant"; content: string }[];
  tools: GroqToolDefinition[];
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  maxToolRounds?: number;
  /** Optional custom completion executor for deterministic unit testing. */
  createCompletion?: (
    body: ChatCompletionCreateParamsNonStreaming,
    opts?: { signal?: AbortSignal; timeout?: number }
  ) => Promise<ChatCompletion>;
}

export interface GroqInvocationResult {
  ok: boolean;
  modelUsed: string;
  replyText: string;
  inputTokens: number;
  outputTokens: number;
  toolCallsExecuted: number;
  errorCategory?: "INVALID_KEY" | "PROVIDER_OUTAGE" | "BAD_REQUEST";
  error?: string;
}

/**
 * Removes any leaked reasoning (`<think>...</think>`) or raw `<tool_call>...</tool_call>`
 * blocks (including unclosed trailing blocks) from final user-facing chatbot text.
 */
export function stripLeakedModelTags(rawText: string): string {
  if (!rawText) return "";
  return rawText
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
    .replace(/<think\b[^>]*>[\s\S]*$/gi, "")
    .replace(/<tool_call\b[^>]*>[\s\S]*?<\/tool_call>/gi, "")
    .replace(/<tool_call\b[^>]*>[\s\S]*$/gi, "")
    .replace(/<\|tool_call\|>[\s\S]*?(?:<\|\/tool_call\|>|$)/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function classifyGroqError(err: unknown): {
  retryable: boolean;
  category: "INVALID_KEY" | "PROVIDER_OUTAGE" | "BAD_REQUEST";
  message: string;
} {
  if (err instanceof APIError) {
    const status = err.status;
    if (status === 401 || status === 403) {
      return {
        retryable: false,
        category: "INVALID_KEY",
        message: err.message || `Groq authentication failed (HTTP ${status})`,
      };
    }
    if (status === 408 || status === 429 || (typeof status === "number" && status >= 500)) {
      return {
        retryable: true,
        category: "PROVIDER_OUTAGE",
        message: err.message || `Groq temporary error (HTTP ${status})`,
      };
    }
    if (typeof status === "number" && status >= 400 && status < 500) {
      const errCode = (err.error as { error?: { code?: string }; code?: string } | undefined)
        ?.error?.code || (err.error as { code?: string } | undefined)?.code;
      const isToolUseFailed =
        errCode === "tool_use_failed" ||
        /tool_use_failed|failed to call a function/i.test(err.message || "");
      return {
        retryable: isToolUseFailed,
        category: isToolUseFailed ? "PROVIDER_OUTAGE" : "BAD_REQUEST",
        message: err.message || `Groq request rejected (HTTP ${status})`,
      };
    }
    return {
      retryable: true,
      category: "PROVIDER_OUTAGE",
      message: err.message || "Groq network or timeout error",
    };
  }

  const anyErr = err as { status?: number; name?: string; message?: string; code?: string };
  const status = typeof anyErr?.status === "number" ? anyErr.status : undefined;
  if (status === 401 || status === 403) {
    return {
      retryable: false,
      category: "INVALID_KEY",
      message: anyErr.message || `Groq authentication failed (HTTP ${status})`,
    };
  }
  if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return {
      retryable: false,
      category: "BAD_REQUEST",
      message: anyErr.message || `Groq request error (HTTP ${status})`,
    };
  }

  const msg = anyErr?.message || "Groq request failed";
  return {
    retryable: true,
    category: "PROVIDER_OUTAGE",
    message: msg,
  };
}

function parseRetryDelayHintMs(err: unknown): number | null {
  if (err instanceof APIError && err.headers) {
    const hdr = err.headers.get("retry-after");
    if (hdr) {
      const sec = Number(hdr);
      if (Number.isFinite(sec) && sec > 0) {
        return Math.min(6000, Math.ceil(sec * 1000) + 150);
      }
    }
  }
  const msg = err instanceof Error ? err.message : "";
  const mMs = msg.match(/try again in\s+(\d+(?:\.\d+)?)\s*ms/i);
  if (mMs) {
    return Math.min(6000, Math.ceil(Number(mMs[1])) + 150);
  }
  const mSec = msg.match(/try again in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (mSec) {
    return Math.min(6000, Math.ceil(Number(mSec[1]) * 1000) + 150);
  }
  return null;
}

/**
 * Executes an async Groq SDK request with an explicit per-attempt timeout and
 * bounded exponential backoff retries on transient/timeout/429/5xx failures.
 */
export async function executeGroqWithTimeoutRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  opts?: {
    timeoutMs?: number;
    maxRetries?: number;
    retryDelayMs?: number;
  }
): Promise<T> {
  const timeoutMs = Math.max(50, opts?.timeoutMs ?? 25_000);
  const maxRetries = Math.max(0, opts?.maxRetries ?? 2);
  const baseDelayMs = Math.max(10, opts?.retryDelayMs ?? 500);

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(`Groq request timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      });

      const result = await Promise.race([
        operation(controller.signal),
        timeoutPromise,
      ]);
      if (timer) clearTimeout(timer);
      return result;
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastError = err;
      const info = classifyGroqError(err);
      if (!info.retryable || attempt >= maxRetries) {
        throw err;
      }
      const hintedMs = parseRetryDelayHintMs(err);
      const backoff = Math.max(baseDelayMs * 2 ** attempt, hintedMs ?? 0);
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
  throw lastError;
}

/**
 * Runs a Groq Chat Completion using `groq-sdk` with:
 * - model: `qwen/qwen3.8-27b` (default)
 * - temperature: 0.6, top_p: 0.95, max_completion_tokens: 2048
 * - OpenAI-style function/tool calling (`tool_choice: "auto"`) + automatic follow-up completions
 * - Timeout & retry protection + leaked `<think>` / `<tool_call>` tag stripping
 */
export async function runGroqChatCompletionWithTools(
  params: GroqCompletionOptions
): Promise<GroqInvocationResult> {
  const model = params.model?.trim() || GROQ_DEFAULT_MODEL;
  const timeoutMs = params.timeoutMs ?? 25_000;
  const maxRetries = params.maxRetries ?? 2;
  const retryDelayMs = params.retryDelayMs ?? 400;
  const maxToolRounds = Math.max(1, params.maxToolRounds ?? 5);

  const normalizedBaseUrl = params.baseURL
    ?.trim()
    .replace(/\/openai\/v1\/?$/i, "")
    .replace(/\/+$/, "");

  const client = params.createCompletion
    ? null
    : new Groq({
        apiKey: params.apiKey,
        ...(normalizedBaseUrl ? { baseURL: normalizedBaseUrl } : {}),
        timeout: timeoutMs,
        maxRetries: 0,
      });

  const invokeCompletion = async (
    body: ChatCompletionCreateParamsNonStreaming
  ): Promise<ChatCompletion> => {
    return executeGroqWithTimeoutRetry(
      (signal) => {
        if (params.createCompletion) {
          return params.createCompletion(body, { signal, timeout: timeoutMs });
        }
        return client!.chat.completions.create(body, {
          signal,
          timeout: timeoutMs,
        });
      },
      { timeoutMs, maxRetries, retryDelayMs }
    );
  };

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: params.instructions },
    ...params.history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: params.customerMessage },
  ];

  const groqTools: ChatCompletionTool[] | undefined =
    params.tools.length > 0
      ? params.tools.map((t) => ({
          type: "function",
          function: {
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          },
        }))
      : undefined;

  let inputTokens = 0;
  let outputTokens = 0;
  let toolCallsExecuted = 0;
  let finalReply = "";

  try {
    for (let step = 0; step < maxToolRounds; step++) {
      const requestBody: ChatCompletionCreateParamsNonStreaming = {
        model,
        messages,
        temperature: GROQ_DEFAULT_TEMPERATURE,
        top_p: GROQ_DEFAULT_TOP_P,
        max_completion_tokens: GROQ_DEFAULT_MAX_COMPLETION_TOKENS,
        ...(groqTools
          ? {
              tools: groqTools,
              tool_choice: "auto",
            }
          : {}),
      };

      const completion = await invokeCompletion(requestBody).catch(async (err) => {
        const info = classifyGroqError(err);
        // If Groq model still fails tool schema validation after retries, complete cleanly with tool_choice: "none"
        if (
          groqTools &&
          /tool_use_failed|failed to call a function/i.test(info.message)
        ) {
          return invokeCompletion({
            model,
            messages,
            temperature: GROQ_DEFAULT_TEMPERATURE,
            top_p: GROQ_DEFAULT_TOP_P,
            max_completion_tokens: GROQ_DEFAULT_MAX_COMPLETION_TOKENS,
            tools: groqTools,
            tool_choice: "none",
          });
        }
        throw err;
      });
      inputTokens += completion.usage?.prompt_tokens ?? 0;
      outputTokens += completion.usage?.completion_tokens ?? 0;

      const choiceMsg = completion.choices?.[0]?.message;
      const toolCalls = choiceMsg?.tool_calls ?? [];

      if (toolCalls.length === 0) {
        finalReply = stripLeakedModelTags(choiceMsg?.content ?? "");
        break;
      }

      // Record assistant turn with requested tool calls cleanly
      messages.push({
        role: "assistant",
        content: choiceMsg?.content ?? null,
        tool_calls: toolCalls,
      });

      // Execute every requested tool and append OpenAI-style `role: "tool"` messages
      for (const tc of toolCalls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = tc.function?.arguments
            ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
            : {};
        } catch {
          parsedArgs = {};
        }
        const toolResult = await params.executeTool(
          tc.function?.name || "",
          parsedArgs
        );
        toolCallsExecuted += 1;
        messages.push({
          role: "tool",
          tool_call_id: tc.id || `call_${Date.now()}_${toolCallsExecuted}`,
          content: JSON.stringify(toolResult),
        });
      }

      // If final tool round reached without an intervening text turn, do one final tool-free follow-up completion
      if (step === maxToolRounds - 1) {
        const finalFollowUp = await invokeCompletion({
          model,
          messages,
          temperature: GROQ_DEFAULT_TEMPERATURE,
          top_p: GROQ_DEFAULT_TOP_P,
          max_completion_tokens: GROQ_DEFAULT_MAX_COMPLETION_TOKENS,
          ...(groqTools ? { tools: groqTools, tool_choice: "none" } : {}),
        });
        inputTokens += finalFollowUp.usage?.prompt_tokens ?? 0;
        outputTokens += finalFollowUp.usage?.completion_tokens ?? 0;
        finalReply = stripLeakedModelTags(
          finalFollowUp.choices?.[0]?.message?.content ?? ""
        );
      }
    }

    return {
      ok: true,
      modelUsed: model,
      replyText: finalReply,
      inputTokens,
      outputTokens,
      toolCallsExecuted,
    };
  } catch (err) {
    const info = classifyGroqError(err);
    return {
      ok: false,
      modelUsed: model,
      replyText: "",
      inputTokens,
      outputTokens,
      toolCallsExecuted,
      errorCategory: info.category,
      error: info.message,
    };
  }
}
