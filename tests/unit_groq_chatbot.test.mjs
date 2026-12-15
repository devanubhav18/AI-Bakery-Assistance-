import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APIError } from "groq-sdk";
import {
  executeGroqWithTimeoutRetry,
  GROQ_DEFAULT_MAX_COMPLETION_TOKENS,
  GROQ_DEFAULT_MODEL,
  GROQ_DEFAULT_TEMPERATURE,
  GROQ_DEFAULT_TOP_P,
  runGroqChatCompletionWithTools,
  stripLeakedModelTags,
} from "../src/lib/ai/groqClient.ts";

describe("Groq Tag Sanitizer (<think> & <tool_call>)", () => {
  it("strips closed and unclosed <think> and <tool_call> blocks cleanly", () => {
    const raw =
      "<think>\nFirst check catalog and price rules.\n</think>\n" +
      "<tool_call>{\"name\":\"search_bakery_catalog\"}</tool_call>\n\n" +
      "Yes! Our Belgian Chocolate Truffle Cake is available for pickup today.\n" +
      "<think>trailing unclosed reasoning";
    const clean = stripLeakedModelTags(raw);
    assert.equal(
      clean,
      "Yes! Our Belgian Chocolate Truffle Cake is available for pickup today."
    );

    const danglingTool = "Checking stock now.\n<tool_call>{\"name\":\"foo\"";
    assert.equal(stripLeakedModelTags(danglingTool), "Checking stock now.");
  });
});

describe("Groq Request Timeout & Retry Wrapper", () => {
  it("retries transient 503/timeout failures and succeeds", async () => {
    let attempts = 0;
    const result = await executeGroqWithTimeoutRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new APIError(503, { message: "Overloaded" }, "Overloaded", new Headers());
        }
        return "recovered";
      },
      { timeoutMs: 500, maxRetries: 2, retryDelayMs: 15 }
    );
    assert.equal(result, "recovered");
    assert.equal(attempts, 3);
  });

  it("does not retry non-retryable 401 authentication errors", async () => {
    let attempts = 0;
    await assert.rejects(
      () =>
        executeGroqWithTimeoutRetry(
          async () => {
            attempts += 1;
            throw new APIError(401, { message: "Invalid key" }, "Invalid key", new Headers());
          },
          { timeoutMs: 500, maxRetries: 2, retryDelayMs: 15 }
        ),
      /Invalid key/
    );
    assert.equal(attempts, 1);
  });

  it("retries transient Groq 400 tool_use_failed parser errors cleanly", async () => {
    let attempts = 0;
    const out = await executeGroqWithTimeoutRetry(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new APIError(
            400,
            { error: { code: "tool_use_failed", message: "Failed to call a function" } },
            "Failed to call a function",
            new Headers()
          );
        }
        return "tool_ok";
      },
      { timeoutMs: 500, maxRetries: 1, retryDelayMs: 10 }
    );
    assert.equal(out, "tool_ok");
    assert.equal(attempts, 2);
  });

  it("aborts slow hung requests after timeoutMs and retries up to maxRetries", async () => {
    let attempts = 0;
    await assert.rejects(
      () =>
        executeGroqWithTimeoutRetry(
          async () => {
            attempts += 1;
            return new Promise(() => {
              // intentional hang
            });
          },
          { timeoutMs: 60, maxRetries: 1, retryDelayMs: 15 }
        ),
      /timed out/
    );
    assert.equal(attempts, 2);
  });
});

describe("Groq Tool Calling (tool_choice: auto) & Follow-Up Completion", () => {
  it("passes exact Groq sampling params, runs tool_calls, sends follow-up completion, and strips tags", async () => {
    const capturedBodies = [];
    let toolExecArgs = null;

    const res = await runGroqChatCompletionWithTools({
      apiKey: "gsk_test_mock_key",
      instructions: "You are Maison Dorée's assistant.",
      customerMessage: "Do you have eggless pineapple cake?",
      history: [{ role: "user", content: "Hi" }],
      tools: [
        {
          name: "search_bakery_catalog",
          description: "Search cakes",
          parameters: {
            type: "object",
            properties: {
              query: { type: "string" },
              eggless_only: { type: "boolean" },
            },
          },
        },
      ],
      executeTool: async (name, args) => {
        toolExecArgs = { name, args };
        return {
          products: [{ id: "prod_1", name: "Eggless Pineapple Cake", available: true }],
        };
      },
      createCompletion: async (body) => {
        capturedBodies.push(JSON.parse(JSON.stringify(body)));
        if (capturedBodies.length === 1) {
          return {
            id: "chatcmpl_1",
            object: "chat.completion",
            created: 1700000000,
            model: GROQ_DEFAULT_MODEL,
            choices: [
              {
                index: 0,
                finish_reason: "tool_calls",
                logprobs: null,
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_abc_1",
                      type: "function",
                      function: {
                        name: "search_bakery_catalog",
                        arguments: JSON.stringify({
                          query: "pineapple",
                          eggless_only: true,
                        }),
                      },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 25, total_tokens: 145 },
          };
        }

        return {
          id: "chatcmpl_2",
          object: "chat.completion",
          created: 1700000001,
          model: GROQ_DEFAULT_MODEL,
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              logprobs: null,
              message: {
                role: "assistant",
                content:
                  "<think>Customer asked about eggless pineapple cake and tool returned prod_1.</think>\n" +
                  "<tool_call>{\"name\":\"unused\"}</tool_call>\n" +
                  "Yes! We have Eggless Pineapple Cake freshly available.",
              },
            },
          ],
          usage: { prompt_tokens: 190, completion_tokens: 30, total_tokens: 220 },
        };
      },
    });

    assert.equal(res.ok, true);
    assert.equal(res.modelUsed, GROQ_DEFAULT_MODEL);
    assert.equal(res.toolCallsExecuted, 1);
    assert.equal(res.inputTokens, 310);
    assert.equal(res.outputTokens, 55);
    assert.equal(
      res.replyText,
      "Yes! We have Eggless Pineapple Cake freshly available."
    );
    assert.deepEqual(toolExecArgs, {
      name: "search_bakery_catalog",
      args: { query: "pineapple", eggless_only: true },
    });

    assert.equal(capturedBodies.length, 2);
    assert.equal(capturedBodies[0].model, "qwen/qwen3.8-27b");
    assert.equal(capturedBodies[0].temperature, GROQ_DEFAULT_TEMPERATURE);
    assert.equal(capturedBodies[0].top_p, GROQ_DEFAULT_TOP_P);
    assert.equal(
      capturedBodies[0].max_completion_tokens,
      GROQ_DEFAULT_MAX_COMPLETION_TOKENS
    );
    assert.equal(capturedBodies[0].tool_choice, "auto");
    assert.equal(capturedBodies[0].tools[0].function.name, "search_bakery_catalog");

    // Verify follow-up completion included assistant tool_calls + tool response message
    const followUpMsgs = capturedBodies[1].messages;
    assert.ok(
      followUpMsgs.some(
        (m) => m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length === 1
      )
    );
    assert.ok(
      followUpMsgs.some(
        (m) =>
          m.role === "tool" &&
          m.tool_call_id === "call_abc_1" &&
          m.content.includes("Eggless Pineapple Cake")
      )
    );
  });
});
