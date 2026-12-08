import { describe, expect, test } from "bun:test";
import { toDecision } from "../src/agents/llm.ts";
import { decisionSchema } from "../src/agents/prompts.ts";
import { Game } from "../src/engine/game.ts";
import type { Decision, DecisionRequest, PlayerView, RoleName, Rules } from "../src/engine/types.ts";
import { ScriptAgent, defaultMove, prey } from "./helpers.ts";

// P1, P2 wolves; P3 seer; P4-P7 villagers.
const deal: RoleName[] = ["werewolf", "werewolf", "seer", "villager", "villager", "villager", "villager"];
const roles = { werewolf: 2, seer: 1, villager: 4 };

function run(rules: Partial<Rules>, move: (v: PlayerView, r: DecisionRequest) => Decision) {
  const agents = deal.map(() => new ScriptAgent(move));
  const game = new Game({ roles, agents, deal, seed: 2, rules: { winCondition: "parity", maxDays: 1, ...rules } });
  return { agents, run: game.run() };
}

const base = (v: PlayerView, r: DecisionRequest): Decision => (r.kind === "wolf_kill" ? { target: prey(v, r).at(-1)! } : defaultMove(v, r));

describe("passing a speech", () => {
  test("every speech request offers a pass", async () => {
    const { agents, run: p } = run({ nightLastWords: "always" }, base);
    await p;
    const speechReqs = agents.flatMap((a) => a.views.map((x) => x.req)).filter((r) => ["speak", "wolf_chat", "last_words"].includes(r.kind));
    expect(speechReqs.length).toBeGreaterThan(0);
    expect(speechReqs.every((r) => r.canPass === true)).toBe(true);
  });

  test("a pass is announced instead of a speech, to the same audience", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision =>
      (r.kind === "speak" || r.kind === "wolf_chat") && v.me.id === "P1" ? { pass: true } : base(v, r);
    const { run: p } = run({ followUps: false }, move);
    const r = await p;
    expect(r.events.some((e) => (e.type === "speech" || e.type === "wolf_chat") && e.actor === "P1")).toBe(false);
    const passes = r.events.filter((e) => e.type === "speech_pass" && e.actor === "P1");
    expect(passes.some((e) => e.data?.channel === "wolves" && e.visibility.kind === "team")).toBe(true);
    expect(passes.some((e) => e.data?.channel === "day" && e.visibility.kind === "public")).toBe(true);
    // Without a say-token limit nothing is saved.
    expect(passes.every((e) => e.data?.saved === undefined)).toBe(true);
  });

  test("with say tokens, each speech costs one more than the last and passing is free", async () => {
    // P4 speaks its regular turn and then raises a hand as long as it can. Everyone else never raises.
    const move = (v: PlayerView, r: DecisionRequest): Decision => {
      if (v.me.id !== "P4") return r.kind === "raise_hand" ? { raiseHand: false } : base(v, r);
      if (r.kind === "raise_hand") return { raiseHand: true };
      return base(v, r);
    };
    const { agents, run: p } = run({ sayTokens: 6, interruptCost: 0 }, move);
    const r = await p;
    const costs = agents[3]!.views.filter((x) => x.req.kind === "speak" && x.view.events.every((e) => e.day <= 1) && x.req.day === 1).map((x) => [x.req.speechCost, x.req.tokensLeft]);
    // 6 tokens: speeches cost 1, 2, 3 (6 spent), then nothing is left for a 4th.
    expect(costs).toEqual([[1, 6], [2, 5], [3, 3]]);
    expect(r.events.filter((e) => e.type === "speech" && e.actor === "P4" && e.day === 1).length).toBe(3);
  });

  test("a pass keeps the tokens and the price", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision => {
      if (v.me.id !== "P4") return r.kind === "raise_hand" ? { raiseHand: false } : base(v, r);
      if (r.kind === "speak" && r.promptKey === "prompt_speak") return { pass: true };
      if (r.kind === "raise_hand") return { raiseHand: true };
      return base(v, r);
    };
    const { agents, run: p } = run({ sayTokens: 3, interruptCost: 0 }, move);
    const r = await p;
    const day1 = agents[3]!.views.filter((x) => x.req.kind === "speak" && x.req.day === 1).map((x) => [x.req.speechCost, x.req.tokensLeft]);
    // Passing the regular turn costs nothing, so the follow-ups cost 1 then 2.
    expect(day1).toEqual([[1, 3], [1, 3], [2, 2]]);
    expect(r.events.some((e) => e.type === "speech_pass" && e.actor === "P4" && e.day === 1 && !e.data?.broke)).toBe(true);
  });

  test("a player who can't afford a regular turn passes without being asked", async () => {
    const { agents, run: p } = run({ sayTokens: 1, speechRounds: 2, followUps: false, interruptCost: 0 }, base);
    const r = await p;
    expect(agents[3]!.views.filter((x) => x.req.kind === "speak" && x.req.day === 1).length).toBe(1);
    expect(r.events.some((e) => e.type === "speech_pass" && e.actor === "P4" && e.day === 1 && e.data?.broke === true)).toBe(true);
  });

  test("last words may be passed", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision => (r.kind === "last_words" ? { pass: true } : base(v, r));
    const { run: p } = run({ nightLastWords: "always" }, move);
    const r = await p;
    expect(r.events.some((e) => e.type === "last_words")).toBe(false);
    expect(r.events.some((e) => e.type === "speech_pass" && e.data?.lastWords === true)).toBe(true);
  });

  test("agents can reply with pass and an empty speech", () => {
    const req: DecisionRequest = { kind: "speak", day: 1, prompt: "", canPass: true, speechCost: 1 };
    expect(toDecision({ assessment: "x", notes: "y", pass: true, speech: "" }, req).pass).toBe(true);
    expect(() => toDecision({ pass: false, speech: "" }, req)).toThrow();
    expect(() => toDecision({ pass: true, speech: "" }, { ...req, canPass: false })).toThrow();
    const schema = decisionSchema(req) as { properties: Record<string, unknown>; required: string[] };
    expect(schema.required).toContain("pass");
    expect(Object.keys(schema.properties).indexOf("pass")).toBeLessThan(Object.keys(schema.properties).indexOf("speech"));
  });
});
