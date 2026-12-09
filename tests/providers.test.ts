import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { AnthropicProvider } from "../src/providers/anthropic.ts";
import { OpenAICompatibleProvider } from "../src/providers/openai.ts";
import { parseModelRef } from "../src/providers/registry.ts";

// A local stand-in for both APIs, so adapter code runs end to end without keys.
let server: ReturnType<typeof Bun.serve>;
const seen: { path: string; body: any; headers: Headers }[] = [];
let rejectJsonSchema = false;
/** Status to answer a request that sets speed: "fast" with (0 = accept). */
let fastStatus = 0;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const body: any = req.method === "POST" ? await req.json() : null;
      seen.push({ path: url.pathname, body, headers: req.headers });
      if (url.pathname === "/v1/models" && (req.headers.get("x-api-key") || req.headers.get("authorization"))) {
        return Response.json({
          data: [{
            type: "model", id: "claude-test", display_name: "Claude Test", created_at: "2026-01-01T00:00:00Z",
            max_input_tokens: 1000000, max_tokens: 128000, lifecycle: "active",
            capabilities: { structured_outputs: { supported: true }, thinking: { supported: true, types: { adaptive: { supported: true } } },
              effort: { supported: true, low: { supported: true }, medium: { supported: true }, high: { supported: true }, max: { supported: true }, xhigh: { supported: true } } },
          }],
          has_more: false, first_id: "claude-test", last_id: "claude-test",
        });
      }
      if (url.pathname.startsWith("/v1/models/")) {
        return Response.json({ type: "model", id: "claude-test", display_name: "Claude Test", created_at: "2026-01-01T00:00:00Z", max_tokens: 128000,
          capabilities: { structured_outputs: { supported: true }, thinking: { supported: true, types: { adaptive: { supported: true } } }, effort: { supported: true, low: { supported: true } } } });
      }
      if (url.pathname === "/v1/messages" && body.speed === "fast" && fastStatus) {
        const type = fastStatus === 429 ? "rate_limit_error" : "invalid_request_error";
        return Response.json({ type: "error", error: { type, message: "fast mode unavailable" } }, { status: fastStatus });
      }
      if (url.pathname === "/v1/messages" && body.model === "claude-refuses") {
        return Response.json({
          id: "msg_r", type: "message", role: "assistant", model: body.model, stop_reason: "refusal", stop_sequence: null,
          stop_details: { type: "refusal", category: "reasoning_extraction", explanation: null },
          content: [], usage: { input_tokens: 10, output_tokens: 0 },
        });
      }
      if (url.pathname === "/v1/messages" && body.fallbacks && body.model === "claude-old-account") {
        return Response.json({ type: "error", error: { type: "invalid_request_error", message: "fallbacks not supported" } }, { status: 400 });
      }
      if (url.pathname === "/v1/messages" && body.model === "claude-redacts") {
        return Response.json({
          id: "msg_2", type: "message", role: "assistant", model: body.model, stop_reason: "end_turn", stop_sequence: null,
          content: [{ type: "redacted_thinking", data: "xxx" }, { type: "text", text: '{"target":"P1"}' }],
          usage: { input_tokens: 10, output_tokens: 5 },
        });
      }
      if (url.pathname === "/v1/messages") {
        return Response.json({
          id: "msg_1", type: "message", role: "assistant", model: body.model, stop_reason: "end_turn", stop_sequence: null,
          content: [{ type: "thinking", thinking: "P3 looks suspicious.", signature: "sig" }, { type: "text", text: '{"thinking":"t","notes":"n","target":"P3"}' }],
          usage: { input_tokens: 100, output_tokens: 20 },
        });
      }
      if (url.pathname === "/oai/models") {
        return Response.json({ object: "list", data: [
          { id: "gpt-test", object: "model", created: 1700000000, owned_by: "me" },
          { id: "text-embedding-3", object: "model", created: 1700000000, owned_by: "me" },
          { id: "router/llama", object: "model", created: 1700000000, owned_by: "x", context_length: 131072, supported_parameters: ["response_format", "reasoning"] },
        ] });
      }
      if (url.pathname === "/oai/responses") {
        if (body.model === "gpt-plain") return Response.json({ error: { message: "reasoning.summary is not supported with this model" } }, { status: 400 });
        return Response.json({
          id: "resp_1", object: "response", created_at: 1, model: body.model, status: "completed",
          output: [
            { type: "reasoning", id: "rs_1", summary: [{ type: "summary_text", text: "Weighing P2's claim." }] },
            { type: "message", id: "m_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: '{"notes":"n","target":"P2"}', annotations: [] }] },
          ],
          usage: { input_tokens: 40, output_tokens: 12, total_tokens: 52 },
        });
      }
      if (url.pathname === "/oai/chat/completions") {
        if (rejectJsonSchema && body.response_format?.type === "json_schema") return Response.json({ error: { message: "json_schema not supported" } }, { status: 400 });
        return Response.json({
          id: "c1", object: "chat.completion", created: 1, model: body.model,
          choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: '{"thinking":"t","notes":"n","target":"P2"}', reasoning_content: "hmm" } }],
          usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
        });
      }
      return new Response("not found", { status: 404 });
    },
  });
  process.env.TEST_KEY = "k";
});
afterAll(() => server.stop(true));

const base = () => `http://localhost:${server.port}`;
const req = { model: "", system: "sys", user: "u", schema: { type: "object" }, maxTokens: 1000 };

describe("Anthropic adapter", () => {
  test("discovers models with capabilities", async () => {
    const p = new AnthropicProvider("anthropic", { type: "anthropic", baseURL: base(), apiKeyEnv: "TEST_KEY" });
    const models = await p.listModels();
    expect(models[0]).toMatchObject({ id: "claude-test", displayName: "Claude Test", contextWindow: 1000000, capabilities: { structuredOutputs: true, thinking: true } });
  });
  test("sends structured output + effort, returns text and thinking", async () => {
    const p = new AnthropicProvider("anthropic", { type: "anthropic", baseURL: base(), apiKeyEnv: "TEST_KEY" });
    await p.listModels();
    const r = await p.complete({ ...req, model: "claude-test", effort: "low", showThinking: true });
    expect(JSON.parse(r.text).target).toBe("P3");
    expect(r.reasoning).toBe("P3 looks suspicious.");
    const sent = seen.filter((s) => s.path === "/v1/messages").at(-1)!.body;
    expect(sent.output_config).toEqual({ format: { type: "json_schema", schema: { type: "object" } }, effort: "low" });
    expect(sent.thinking).toEqual({ type: "adaptive", display: "summarized" });
    expect(sent.temperature).toBeUndefined();
  });
  test("thinking summaries are off by default: display omitted, nothing returned", async () => {
    const p = new AnthropicProvider("anthropic", { type: "anthropic", baseURL: base(), apiKeyEnv: "TEST_KEY" });
    const r = await p.complete({ ...req, model: "claude-test" });
    expect(r.reasoning).toBeUndefined();
    expect(seen.filter((s) => s.path === "/v1/messages").at(-1)!.body.thinking).toEqual({ type: "adaptive", display: "omitted" });
  });
  test("redacted thinking is noted, not shown", async () => {
    const p = new AnthropicProvider("anthropic", { type: "anthropic", baseURL: base(), apiKeyEnv: "TEST_KEY" });
    const r = await p.complete({ ...req, model: "claude-redacts", showThinking: true });
    expect(JSON.parse(r.text).target).toBe("P1");
    expect(r.reasoning).toBe("[1 thinking block redacted by the API]");
  });
});

describe("Anthropic refusals", () => {
  const p = () => new AnthropicProvider("anthropic", { type: "anthropic", baseURL: base(), apiKeyEnv: "TEST_KEY" });
  test("a refusal becomes a RefusalError with its category", async () => {
    await expect(p().complete({ ...req, model: "claude-refuses" })).rejects.toThrow(/Model refused: reasoning_extraction/);
  });
  test("current models ask for the server-side fallback; others don't", async () => {
    await p().complete({ ...req, model: "claude-sonnet-5-5" });
    const sent = seen.filter((s) => s.path === "/v1/messages").at(-1)!;
    expect(sent.body.fallbacks).toBe("default");
    expect(sent.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    await p().complete({ ...req, model: "claude-test" });
    expect(seen.filter((s) => s.path === "/v1/messages").at(-1)!.body.fallbacks).toBeUndefined();
  });
});

describe("Anthropic fast mode", () => {
  const p = () => new AnthropicProvider("anthropic", { type: "anthropic", baseURL: base(), apiKeyEnv: "TEST_KEY" });
  const last = () => seen.filter((s) => s.path === "/v1/messages").at(-1)!.body;
  test("sent only when asked and only to models that take it", async () => {
    fastStatus = 0;
    const a = p();
    await a.complete({ ...req, model: "claude-opus-5-5", fast: true });
    expect(last().speed).toBe("fast");
    await a.complete({ ...req, model: "claude-opus-5-5" });
    expect(last().speed).toBeUndefined();
    await a.complete({ ...req, model: "claude-test", fast: true });
    expect(last().speed).toBeUndefined();
  });
  test("a fast-mode rate limit falls back to standard for that request only", async () => {
    fastStatus = 429;
    const a = p();
    const res = await a.complete({ ...req, model: "claude-opus-5-5", fast: true });
    expect(res.text).toContain("P3");
    expect(last().speed).toBeUndefined();
    const before = seen.length;
    await a.complete({ ...req, model: "claude-opus-5-5", fast: true });
    expect(seen.slice(before).some((s) => s.body?.speed === "fast")).toBe(true);
    fastStatus = 0;
  });
  test("a model that rejects fast mode goes standard and is remembered", async () => {
    fastStatus = 400;
    const a = p();
    await a.complete({ ...req, model: "claude-fable-5-2", fast: true });
    expect(last().speed).toBeUndefined();
    // The server-side fallback is still asked for: the 400 was about speed, not fallbacks.
    expect(last().fallbacks).toBe("default");
    const before = seen.length;
    await a.complete({ ...req, model: "claude-fable-5-2", fast: true });
    expect(seen.slice(before).some((s) => s.body?.speed === "fast")).toBe(false);
    fastStatus = 0;
  });
  test("discovery marks which models take fast mode", async () => {
    const a = p();
    const models = await a.listModels();
    expect(models.find((m) => m.id === "claude-test")!.capabilities!.fastMode).toBe(false);
  });
});

describe("OpenAI-compatible adapter", () => {
  test("compatible servers never get a service tier and are marked without fast mode", async () => {
    const p = new OpenAICompatibleProvider("local", { type: "openai", baseURL: `${base()}/oai` });
    await p.complete({ ...req, model: "gpt-test", fast: true });
    expect(seen.filter((s) => s.path === "/oai/chat/completions").at(-1)!.body.service_tier).toBeUndefined();
    expect((await p.listModels()).every((m) => m.capabilities?.fastMode === false)).toBe(true);
  });
  test("discovers chat models, skips embeddings, keeps extra metadata", async () => {
    const p = new OpenAICompatibleProvider("local", { type: "openai", baseURL: `${base()}/oai`, apiKeyEnv: "TEST_KEY" });
    const models = await p.listModels();
    expect(models.map((m) => m.id)).toEqual(["gpt-test", "router/llama"]);
    expect(models[1]).toMatchObject({ contextWindow: 131072, capabilities: { structuredOutputs: true, thinking: true } });
  });
  test("falls back from json_schema to json_object when the server refuses it", async () => {
    rejectJsonSchema = true;
    const p = new OpenAICompatibleProvider("local", { type: "openai", baseURL: `${base()}/oai` });
    const r = await p.complete({ ...req, model: "gpt-test", showThinking: true });
    expect(JSON.parse(r.text).target).toBe("P2");
    expect(r.reasoning).toBe("hmm");
    const calls = seen.filter((s) => s.path === "/oai/chat/completions").slice(-2);
    expect(calls.map((c) => c.body.response_format.type)).toEqual(["json_schema", "json_object"]);
    expect(calls[1]!.body.max_tokens).toBe(1000);
    rejectJsonSchema = false;
  });
  test("reasoning_content is dropped unless thinking is shown", async () => {
    const p = new OpenAICompatibleProvider("local", { type: "openai", baseURL: `${base()}/oai` });
    expect((await p.complete({ ...req, model: "gpt-test" })).reasoning).toBeUndefined();
  });
  test("with the Responses API, shown thinking uses reasoning summaries", async () => {
    const p = new OpenAICompatibleProvider("oai", { type: "openai", baseURL: `${base()}/oai`, responsesApi: true });
    const r = await p.complete({ ...req, model: "o-test", effort: "max", showThinking: true });
    expect(JSON.parse(r.text).target).toBe("P2");
    expect(r.reasoning).toBe("Weighing P2's claim.");
    // A server on this computer with no price set counts as free.
    expect(r.usage).toEqual({ inputTokens: 40, outputTokens: 12, costUsd: 0 });
    const sent = seen.filter((s) => s.path === "/oai/responses").at(-1)!.body;
    expect(sent.reasoning).toEqual({ summary: "auto", effort: "high" });
    expect(sent.text.format).toMatchObject({ type: "json_schema", name: "decision" });
    expect(sent.instructions).toBe("sys");
  });
  test("a model without reasoning summaries falls back to Chat Completions and is remembered", async () => {
    const p = new OpenAICompatibleProvider("oai", { type: "openai", baseURL: `${base()}/oai`, responsesApi: true });
    const before = seen.filter((s) => s.path === "/oai/responses").length;
    expect(JSON.parse((await p.complete({ ...req, model: "gpt-plain", showThinking: true })).text).target).toBe("P2");
    await p.complete({ ...req, model: "gpt-plain", showThinking: true });
    expect(seen.filter((s) => s.path === "/oai/responses").length - before).toBe(1);
  });
  test("with thinking off, the Responses API is not used", async () => {
    const p = new OpenAICompatibleProvider("oai", { type: "openai", baseURL: `${base()}/oai`, responsesApi: true });
    const before = seen.filter((s) => s.path === "/oai/responses").length;
    await p.complete({ ...req, model: "o-test" });
    expect(seen.filter((s) => s.path === "/oai/responses").length).toBe(before);
  });
});

test("model refs keep slashes in the model name", () => {
  expect(parseModelRef("openrouter/meta-llama/llama-4")).toEqual({ provider: "openrouter", model: "meta-llama/llama-4" });
  expect(() => parseModelRef("gpt-4o")).toThrow(/provider\/model/);
});
