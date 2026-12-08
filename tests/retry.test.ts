import { describe, expect, test } from "bun:test";
import { LLMAgent, backoffMs, DEFAULT_RETRY } from "../src/agents/llm.ts";
import { PRESETS } from "../src/engine/config.ts";
import { Game, type HostFailure } from "../src/engine/game.ts";
import type { DecisionRequest } from "../src/engine/types.ts";
import { ProviderError, RefusalError, retryAfterMs, toProviderError, type CompletionRequest, type CompletionResult, type LLMProvider } from "../src/providers/types.ts";

const ok = (req: CompletionRequest): CompletionResult => {
  const props = req.schema.properties as Record<string, { enum?: string[] }>;
  const out: Record<string, unknown> = { assessment: "a", notes: "n" };
  if (props.target) out.target = props.target.enum!.find((x) => x !== "none") ?? "none";
  if (props.speech) out.speech = "hi";
  if (props.action) out.action = "none";
  for (const k of ["raise_hand", "interrupt", "long_speech"]) if (props[k]) out[k] = false;
  return { text: JSON.stringify(out), model: "m" };
};

/** Fails with the given errors in order, then answers. */
class Flaky implements LLMProvider {
  readonly name = "flaky";
  readonly type = "openai" as const;
  calls = 0;
  constructor(private errors: unknown[]) {}
  async listModels() {
    return [];
  }
  async complete(req: CompletionRequest) {
    const e = this.errors[this.calls++];
    if (e) throw e;
    return ok(req);
  }
}

const fast = { retries: 3, baseDelayMs: 1, maxDelayMs: 2 };
const voteReq: DecisionRequest = { kind: "vote", day: 1, prompt: "Vote.", options: ["P2", "P3"], allowNone: true };
const view = () => new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => new LLMAgent({ provider: new Flaky([]), model: "m" })), seed: 1 }).viewFor("P1");
const err503 = () => new ProviderError("x API error 503: busy", true, undefined, 503);

describe("classifying errors", () => {
  test("network, timeout, 408/409/429/5xx retry; 400/401/403/404 don't", () => {
    const status = (s: number) => toProviderError(Object.assign(new Error("e"), { status: s }), "x") as ProviderError;
    for (const s of [408, 409, 429, 500, 503, 529]) expect(status(s).retryable).toBe(true);
    for (const s of [400, 401, 403, 404, 422]) expect(status(s).retryable).toBe(false);
    const conn = Object.assign(new Error("Connection error."), { name: "APIConnectionError" });
    expect((toProviderError(conn, "x") as ProviderError).retryable).toBe(true);
    const timeout = Object.assign(new Error("Request timed out."), { name: "APIConnectionTimeoutError" });
    expect((toProviderError(timeout, "x") as ProviderError).retryable).toBe(true);
  });
  test("Retry-After in seconds, milliseconds or as a date", () => {
    expect(retryAfterMs(new Headers({ "retry-after": "3" }))).toBe(3000);
    expect(retryAfterMs(new Headers({ "retry-after-ms": "250" }))).toBe(250);
    expect(retryAfterMs(new Headers({ "retry-after": new Date(Date.now() + 5000).toUTCString() }))).toBeGreaterThan(3000);
    expect(retryAfterMs(new Headers())).toBeUndefined();
    const e = toProviderError(Object.assign(new Error("slow down"), { status: 429, headers: new Headers({ "retry-after": "2" }) }), "x") as ProviderError;
    expect(e.retryAfterMs).toBe(2000);
  });
  test("backoff doubles with jitter, is capped, and honors a longer Retry-After", () => {
    const p = DEFAULT_RETRY;
    expect(backoffMs(0, p, undefined, () => 0)).toBe(500);
    expect(backoffMs(0, p, undefined, () => 1)).toBe(1000);
    expect(backoffMs(3, p, undefined, () => 1)).toBe(8000);
    expect(backoffMs(10, p, undefined, () => 1)).toBe(30000);
    expect(backoffMs(0, p, 7000, () => 1)).toBe(7000);
    expect(backoffMs(0, p, 999999, () => 1)).toBe(120000);
  });
});

describe("retrying in the agent", () => {
  test("retryable failures are retried, then the reply is used", async () => {
    const provider = new Flaky([err503(), err503()]);
    const retries: number[] = [];
    const r = await new LLMAgent({ provider, model: "m", retry: fast }).decide(view(), voteReq, { onRetry: (i) => retries.push(i.attempt) });
    expect(provider.calls).toBe(3);
    expect(retries).toEqual([1, 2]);
    expect(r.decision.target).toBe("P2");
    expect(r.meta?.fallback).toBeUndefined();
  });

  test("a non-retryable error asks the host at once, without retrying", async () => {
    const provider = new Flaky([new ProviderError("x API error 401: bad key", false, undefined, 401)]);
    const asked: unknown[] = [];
    const r = await new LLMAgent({ provider, model: "m", retry: fast }).decide(view(), voteReq, { onFailure: async (f) => (asked.push(f), "skip") });
    expect(provider.calls).toBe(1);
    expect(asked).toEqual([{ error: "x API error 401: bad key", attempts: 1, retryable: false }]);
    expect(r.meta?.fallback).toBe(true);
  });

  test("when retries run out the host can retry again, and the next round succeeds", async () => {
    const provider = new Flaky([err503(), err503(), err503(), err503(), err503()]);
    const choices: string[] = [];
    const r = await new LLMAgent({ provider, model: "m", retry: fast }).decide(view(), voteReq, {
      onFailure: async (f) => (choices.push(`${f.attempts}`), "retry"),
    });
    expect(choices).toEqual(["4"]); // 1 + 3 retries, then the host said retry; the 6th request works
    expect(provider.calls).toBe(6);
    expect(r.decision.target).toBe("P2");
  });

  test("without a host, retries run out and the seat makes its default move", async () => {
    const provider = new Flaky(Array.from({ length: 10 }, err503));
    const r = await new LLMAgent({ provider, model: "m", retry: fast }).decide(view(), voteReq);
    expect(provider.calls).toBe(4);
    expect(r.meta?.fallback).toBe(true);
    expect(r.meta?.error).toContain("gave up after 4 requests");
  });

  test("refusals are not retried here; they still go to the minimal prompt", async () => {
    const provider = new Flaky([new RefusalError("cyber")]);
    const asked: unknown[] = [];
    const r = await new LLMAgent({ provider, model: "m", retry: fast }).decide(view(), voteReq, { onFailure: async (f) => (asked.push(f), "skip") });
    expect(asked).toEqual([]);
    expect(provider.calls).toBe(2);
    expect(r.meta?.error).toContain("used the minimal prompt");
  });
});

describe("asking the host from the game", () => {
  test("the host sees who failed on which decision, and stop ends the game", async () => {
    const broken = new Flaky(Array.from({ length: 1000 }, () => new ProviderError("down", true, undefined, 503)));
    const agents = Array.from({ length: 6 }, () => new LLMAgent({ provider: broken, model: "m", retry: { retries: 0 } }));
    const game = new Game({ roles: PRESETS["6"]!.roles, agents, seed: 4 });
    const seen: HostFailure[] = [];
    game.onFailure(async (f) => (seen.push(f), "stop"));
    await game.run().catch(() => undefined);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0]).toMatchObject({ error: "down", attempts: 1, retryable: true, day: expect.any(Number) });
    expect(seen[0]!.player).toMatch(/^P\d$/);
    expect(seen[0]!.model).toBe("flaky/m");
    // After "stop" nothing more is asked of the API.
    const after = broken.calls;
    await new Promise((r) => setTimeout(r, 20));
    expect(broken.calls).toBe(after);
  });
});

describe("answering from the web", () => {
  test("only the host can answer, and only for a request that is waiting", async () => {
    const { RoomServer } = await import("../src/server.ts");
    const rooms = new RoomServer();
    const room = rooms.create({ config: {}, overrides: { bots: true, preset: "6", seed: 5 }, humanSeats: 0, turnSeconds: null });
    const base = `http://x/api/rooms/${room.code}/failure`;
    const post = (headers: Record<string, string>) => rooms.handle(new Request(base, { method: "POST", headers, body: JSON.stringify({ id: 1, choice: "retry" }) }));
    expect((await post({})).status).toBe(403);
    expect((await post({ "x-host-key": room.hostKey })).status).toBe(409);
    expect(room.failureList()).toEqual([]);
  });
});
