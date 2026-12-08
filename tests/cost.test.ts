import { describe, expect, test } from "bun:test";
import { addUsage, costOf, formatUsd, gameCost, normalizeModelId, resultCost, type TokenUsage } from "../src/providers/pricing.ts";
import { usageOf } from "../src/providers/anthropic.ts";
import { usageFromOpenAI } from "../src/providers/openai.ts";
import { LLMAgent } from "../src/agents/llm.ts";
import { Game } from "../src/engine/game.ts";
import { parsePrices } from "../src/app.ts";
import type { CompletionRequest, CompletionResult, LLMProvider } from "../src/providers/types.ts";

const M = 1_000_000;

describe("model ids", () => {
  test("router prefixes, dates and dotted Claude versions are normalized", () => {
    expect(normalizeModelId("anthropic/claude-opus-4.5")).toBe("claude-opus-4-5");
    expect(normalizeModelId("claude-haiku-4-5-20251001")).toBe("claude-haiku-4-5");
    expect(normalizeModelId("openai/gpt-5-mini-2025-08-07")).toBe("gpt-5-mini");
    expect(normalizeModelId("us.anthropic.claude-sonnet-4-5-v1:0")).toBe("claude-sonnet-4-5");
    expect(normalizeModelId("gpt-5.4")).toBe("gpt-5.4");
  });
});

describe("costOf", () => {
  test("list price per million tokens", () => {
    expect(costOf("claude-opus-5-5", { inputTokens: M, outputTokens: M })).toBeCloseTo(24);
    expect(costOf("anthropic/claude-sonnet-5-5", { inputTokens: 2 * M, outputTokens: 0 })).toBeCloseTo(4);
    expect(costOf("gpt-5.4-mini", { inputTokens: M, outputTokens: M })).toBeCloseTo(5.25);
  });
  test("fast mode uses the fast price; models without one stay at standard", () => {
    expect(costOf("claude-opus-5-5", { inputTokens: M, outputTokens: M, fast: true })).toBeCloseTo(48);
    expect(costOf("claude-fable-5-2", { inputTokens: M, outputTokens: M, fast: true })).toBeCloseTo(96);
    expect(costOf("gpt-5.5", { inputTokens: 100_000, outputTokens: 100_000, fast: true })).toBeCloseTo(8.75);
    // Long context with no fast price listed: the standard long price scaled by the fast/standard ratio.
    expect(costOf("gpt-5.5", { inputTokens: 300_000, outputTokens: 0, fast: true })).toBeCloseTo(7.5);
    expect(costOf("claude-sonnet-5-5", { inputTokens: M, outputTokens: 0, fast: true })).toBeCloseTo(2);
  });
  test("cache reads and writes are priced on their own, and scale with fast mode", () => {
    // Opus 5.5: 0.5M plain at $4, 0.3M read at $0.20, 0.2M written at $5.
    const u: TokenUsage = { inputTokens: M, cacheReadTokens: 300_000, cacheWriteTokens: 200_000, outputTokens: 0 };
    expect(costOf("claude-opus-5-5", u)).toBeCloseTo(2 + 0.06 + 1);
    expect(costOf("claude-opus-5-5", { ...u, fast: true })).toBeCloseTo(2 * (2 + 0.06 + 1));
    // OpenAI cached input.
    expect(costOf("gpt-5", { inputTokens: M, cacheReadTokens: M, outputTokens: 0 })).toBeCloseTo(0.125);
  });
  test("long prompts switch to the long-context price", () => {
    expect(costOf("claude-haiku-5-5", { inputTokens: 100_000, outputTokens: 0 })).toBeCloseTo(0.01);
    expect(costOf("claude-haiku-5-5", { inputTokens: 200_000, outputTokens: 0 })).toBeCloseTo(0.1);
    expect(costOf("gpt-5.5", { inputTokens: 300_000, outputTokens: 0 })).toBeCloseTo(3);
  });
  test("unknown models have no price; overrides win over the list", () => {
    expect(costOf("llama3.1:8b", { inputTokens: 10, outputTokens: 10 })).toBeNull();
    expect(costOf("llama3.1:8b", { inputTokens: M, outputTokens: M }, { "llama3.1:8b": { input: 1, output: 2 } })).toBeCloseTo(3);
    expect(costOf("claude-opus-5-5", { inputTokens: M, outputTokens: 0, fast: true }, { "claude-opus-5-5": { input: 1, output: 1 } })).toBeCloseTo(1);
    // The model that answered is looked up first, then the one asked for.
    expect(costOf(["mystery", "claude-opus-5-5"], { inputTokens: M, outputTokens: 0 })).toBeCloseTo(4);
  });
});

describe("usage from provider replies", () => {
  test("Anthropic: cache tokens are added back to input; speed says whether fast mode ran", () => {
    const u = usageOf({ input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0, speed: "fast" }, ["claude-opus-5-5"], false);
    expect(u).toMatchObject({ inputTokens: 1100, outputTokens: 50, cacheReadTokens: 1000, fast: true });
    expect(u.costUsd).toBeCloseTo((100 * 8 + 1000 * 0.4 + 50 * 40) / M);
    // A request asked fast but answered at standard speed is billed at standard.
    expect(usageOf({ input_tokens: 10, output_tokens: 0, speed: "standard" }, ["claude-opus-5-5"], true).fast).toBeUndefined();
  });
  test("OpenAI: cached tokens and the service tier", () => {
    expect(usageFromOpenAI({ prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 64 } }, false, "priority")).toEqual({ inputTokens: 100, outputTokens: 5, cacheReadTokens: 64, fast: true });
    expect(usageFromOpenAI({ input_tokens: 7, output_tokens: 3 }, true, "default")).toEqual({ inputTokens: 7, outputTokens: 3 });
  });
});

describe("totals", () => {
  test("addUsage sums tokens and turns cost unknown once a part is unknown", () => {
    const a = addUsage({}, { inputTokens: 1, outputTokens: 2, costUsd: 0.5 });
    expect(addUsage(a, { inputTokens: 1, outputTokens: 1, costUsd: 0.25 })).toEqual({ inputTokens: 2, outputTokens: 3, costUsd: 0.75 });
    expect(addUsage(a, { inputTokens: 1, outputTokens: 1, costUsd: null }).costUsd).toBeNull();
  });
  test("gameCost: per player and model, unpriced tokens kept apart, lessons included, old logs priced by model name", () => {
    const cost = resultCost({
      brains: {
        P1: { entries: [{ model: "anthropic/claude-opus-5-5", usage: { inputTokens: M, outputTokens: 0, costUsd: 4 } }] },
        P2: { entries: [{ model: "ollama/llama3", usage: { inputTokens: 600, outputTokens: 400, costUsd: null } }] },
        // Written before costs were logged: priced from the model name.
        P3: { entries: [{ model: "anthropic/claude-sonnet-5-5", usage: { inputTokens: M, outputTokens: 0 } }] },
      },
      reflections: [{ player: "P1", model: "anthropic/claude-opus-5-5", usage: { inputTokens: 0, outputTokens: M, costUsd: 20 } }],
    });
    expect(cost.usd).toBeCloseTo(26);
    expect(cost.unpricedTokens).toBe(1000);
    expect(cost.byPlayer.find((l) => l.key === "P1")!.usd).toBeCloseTo(24);
    expect(cost.byModel[0]!.key).toBe("anthropic/claude-opus-5-5");
    expect(gameCost({ P1: { entries: [{ model: "x" }] } }).byPlayer).toEqual([]);
  });
  test("formatUsd", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.00123)).toBe("$0.0012");
    expect(formatUsd(0.5)).toBe("$0.500");
    expect(formatUsd(12.345)).toBe("$12.35");
  });
});

describe("LLM agent", () => {
  test("a decision's usage sums every request it made, cost included", async () => {
    let n = 0;
    const provider: LLMProvider = {
      name: "fake",
      type: "anthropic",
      listModels: async () => [],
      async complete(_req: CompletionRequest): Promise<CompletionResult> {
        n++;
        // First reply is not valid JSON, so the agent asks again.
        return { text: n === 1 ? "oops" : JSON.stringify({ thinking: "x", target: "P2", notes: "" }), usage: { inputTokens: 100, outputTokens: 10, costUsd: 0.001 }, model: "claude-opus-5-5" };
      },
    };
    const agent = new LLMAgent({ provider, model: "claude-opus-5-5" });
    const game = new Game({ roles: { werewolf: 1, villager: 3 }, agents: [agent, agent, agent, agent], seed: 1 });
    const r = await agent.decide(game.viewFor("P1"), { kind: "vote", day: 1, prompt: "vote", options: ["P2", "P3"], allowNone: true });
    expect(r.meta?.usage).toMatchObject({ inputTokens: 200, outputTokens: 20 });
    expect(r.meta?.usage?.costUsd).toBeCloseTo(0.002);
  });
});

describe("custom prices from the providers page", () => {
  test("valid prices are kept; bad ones are refused", () => {
    expect(parsePrices({ "my-model": { input: "1.5", output: 3, cacheRead: "" } })).toEqual({ "my-model": { input: 1.5, output: 3 } });
    expect(() => parsePrices({ m: { input: -1, output: 1 } })).toThrow();
    expect(() => parsePrices({ m: { input: 1 } })).toThrow();
    expect(parsePrices(null)).toEqual({});
  });
});
