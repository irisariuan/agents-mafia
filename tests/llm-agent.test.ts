import { describe, expect, test } from "bun:test";
import { LLMAgent, extractJson, toDecision } from "../src/agents/llm.ts";
import { decisionSchema } from "../src/agents/prompts.ts";
import { PRESETS, totalPlayers } from "../src/engine/config.ts";
import { Game } from "../src/engine/game.ts";
import type { DecisionRequest } from "../src/engine/types.ts";
import { RefusalError, type CompletionRequest, type CompletionResult, type LLMProvider } from "../src/providers/types.ts";
import { systemPrompt, userPrompt } from "../src/agents/prompts.ts";

/** A fake provider that answers with legal JSON by reading the schema it was sent. */
class FakeProvider implements LLMProvider {
  readonly name = "fake";
  readonly type = "openai" as const;
  calls: CompletionRequest[] = [];
  constructor(private reply?: (req: CompletionRequest, n: number) => string) {}
  async listModels() {
    return [{ id: "fake-1", provider: "fake" }];
  }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push(req);
    if (this.reply) return { text: this.reply(req, this.calls.length), model: req.model };
    const reasoning = req.showThinking ? "NATIVE-SUMMARY" : undefined;
    const props = req.schema.properties as Record<string, { enum?: string[] }>;
    const out: Record<string, string | boolean> = { assessment: "hmm", notes: "note" };
    if (props.raise_hand) out.raise_hand = false;
    if (props.interrupt) out.interrupt = false;
    if (props.destruct) out.destruct = false;
    if (props.speech) out.speech = "I am a simple villager.";
    if (props.action) out.action = "none";
    if (props.target) out.target = props.target.enum!.find((x) => x !== "none") ?? "none";
    return { text: "```json\n" + JSON.stringify(out) + "\n```", reasoning, model: req.model, usage: { inputTokens: 10, outputTokens: 5 } };
  }
}

const voteReq: DecisionRequest = { kind: "vote", day: 1, prompt: "vote", options: ["P2", "P3"], allowNone: true };

describe("decision parsing", () => {
  test("extract JSON from fences and chatter", () => {
    expect(extractJson('Sure! {"target":"P2"} done')).toEqual({ target: "P2" });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => extractJson("no json")).toThrow();
  });
  test("map none and validate targets", () => {
    expect(toDecision({ target: "none" }, voteReq).target).toBeNull();
    expect(toDecision({ target: "p3" }, voteReq).target).toBe("P3");
    expect(() => toDecision({ target: "P9" }, voteReq)).toThrow(/not a legal choice/);
    expect(() => toDecision({ speech: "" }, { kind: "speak", day: 1, prompt: "" })).toThrow(/speech/);
  });
  test("schema lists only legal targets", () => {
    const s = decisionSchema(voteReq) as any;
    expect(s.properties.target.enum).toEqual(["P2", "P3", "none"]);
    expect(s.required).toEqual(["assessment", "notes", "target"]);
    const m = decisionSchema(voteReq, true) as any;
    expect(m.required).toEqual(["target"]);
    expect(m.properties.notes).toBeUndefined();
  });
});

describe("LLMAgent", () => {
  test("retries after an invalid reply, then succeeds", async () => {
    const provider = new FakeProvider((_req, n) => (n === 1 ? '{"target":"P9"}' : '{"thinking":"ok","notes":"","target":"P2"}'));
    const agent = new LLMAgent({ provider, model: "m" });
    const game = new Game({ roles: { werewolf: 1, villager: 3 }, agents: [agent, agent, agent, agent], seed: 1 });
    const res = await agent.decide(game.viewFor("P1"), voteReq);
    expect(res.decision.target).toBe("P2");
    expect(provider.calls[1]!.user).toContain("previous reply was invalid");
  });
  test("plays a full 12-player game in Chinese with a fake model", async () => {
    const roles = PRESETS["12"]!.roles;
    const provider = new FakeProvider();
    const agents = Array.from({ length: totalPlayers(roles) }, () => new LLMAgent({ provider, model: "fake-1" }));
    const r = await new Game({ roles, agents, seed: 5, rules: { language: "zh" } }).run();
    expect(["village", "wolves", "draw"]).toContain(r.winner);
    expect(provider.calls[0]!.system).toContain("Simplified Chinese");
    expect(r.events[0]!.text).toContain("游戏开始");
    const entries = Object.values(r.brains).flatMap((b) => b.entries);
    expect(entries.every((e) => !e.fallback)).toBe(true);
    expect(r.brains.P1!.notebook).toBe("note");
  });
});

describe("refusals", () => {
  const game = () => new Game({ roles: { werewolf: 1, villager: 3 }, agents: Array.from({ length: 4 }, () => new LLMAgent({ provider: new FakeProvider(), model: "m" })), seed: 1 });

  test("prompts ask for brief game notes, never for the model's reasoning", () => {
    const g = game();
    const text = systemPrompt(g.viewFor("P1")) + userPrompt(g.viewFor("P1"), voteReq);
    expect(text).not.toMatch(/thinking|reasoning|chain of thought|think step/i);
    expect(text).not.toMatch(/never reveal/i);
  });

  test("a refused call is retried once with the minimal prompt", async () => {
    const provider = new FakeProvider((req) => {
      if ((req.schema.properties as any).notes) throw new RefusalError("reasoning_extraction");
      return '{"target":"P3"}';
    });
    const agent = new LLMAgent({ provider, model: "m" });
    const res = await agent.decide(game().viewFor("P1"), voteReq);
    expect(res.decision.target).toBe("P3");
    expect(res.meta?.fallback).toBeUndefined();
    expect(res.meta?.error).toMatch(/reasoning_extraction; used the minimal prompt/);
    expect(provider.calls.length).toBe(2);
    expect(provider.calls[1]!.user).not.toContain("# Your notebook");
  });

  test("refused twice: the engine plays a safe default and the game goes on", async () => {
    const provider = new FakeProvider(() => {
      throw new RefusalError("reasoning_extraction");
    });
    const agents = Array.from({ length: 6 }, () => new LLMAgent({ provider, model: "m" }));
    const r = await new Game({ roles: { werewolf: 2, villager: 2, seer: 1, guard: 1 }, agents, seed: 3, rules: { winCondition: "parity" } }).run();
    expect(["village", "wolves", "draw"]).toContain(r.winner);
    const e = r.brains.P1!.entries[0]!;
    expect(e.fallback).toBe(true);
    expect(e.error).toMatch(/refused/);
  });
});

describe("native thinking summaries", () => {
  const roles = { werewolf: 1, seer: 1, villager: 2 };
  test("off by default: not requested, not stored", async () => {
    const provider = new FakeProvider();
    const agent = new LLMAgent({ provider, model: "m" });
    const r = await new Game({ roles, agents: [agent, agent, agent, agent], seed: 3, rules: { maxDays: 1 } }).run();
    expect(provider.calls.every((c) => !c.showThinking)).toBe(true);
    expect(Object.values(r.brains).flatMap((b) => b.entries).some((e) => e.nativeThinking)).toBe(false);
  });
  test("on: goes to the brain log only, never into notes, prompts or anyone's view", async () => {
    const provider = new FakeProvider();
    const agent = new LLMAgent({ provider, model: "m", showThinking: true });
    const r = await new Game({ roles, agents: [agent, agent, agent, agent], seed: 3, rules: { maxDays: 1 } }).run();
    const entries = Object.values(r.brains).flatMap((b) => b.entries);
    expect(entries.some((e) => e.nativeThinking === "NATIVE-SUMMARY")).toBe(true);
    expect(Object.values(r.brains).some((b) => b.notebook.includes("NATIVE"))).toBe(false);
    expect(r.events.some((e) => JSON.stringify(e).includes("NATIVE"))).toBe(false);
    expect(provider.calls.some((c) => (c.system + c.user).includes("NATIVE"))).toBe(false);
  });
});
