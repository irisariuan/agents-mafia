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

  test("with say tokens, passing a regular turn saves one for a follow-up", async () => {
    // P4 passes its regular turn, then raises a hand as long as it can. Everyone else never raises.
    const move = (v: PlayerView, r: DecisionRequest): Decision => {
      if (v.me.id !== "P4") return r.kind === "raise_hand" ? { raiseHand: false } : base(v, r);
      if (r.kind === "speak" && r.promptKey === "prompt_speak") return { pass: true };
      if (r.kind === "raise_hand") return { raiseHand: true };
      return base(v, r);
    };
    const { agents, run: p } = run({ sayTokens: 1 }, move);
    const r = await p;
    const pass = r.events.find((e) => e.type === "speech_pass" && e.actor === "P4" && e.day === 1)!;
    expect(pass.data?.saved).toBe(1);
    const regular = agents[3]!.views.find((x) => x.req.promptKey === "prompt_speak")!.req;
    expect(regular.passSaves).toBe(1);
    // One saved token plus the usual one: two follow-up speeches that day.
    const followUps = r.events.filter((e) => e.type === "speech" && e.actor === "P4" && e.day === 1);
    expect(followUps.length).toBe(2);
  });

  test("passing a follow-up gives its token back", async () => {
    let followUpPasses = 0;
    const move = (v: PlayerView, r: DecisionRequest): Decision => {
      if (v.me.id !== "P5") return r.kind === "raise_hand" ? { raiseHand: false } : base(v, r);
      if (r.kind === "raise_hand") return { raiseHand: followUpPasses < 2 };
      if (r.kind === "speak" && r.promptKey === "prompt_day_followup") {
        followUpPasses++;
        return { pass: true };
      }
      return base(v, r);
    };
    const { run: p } = run({ sayTokens: 1 }, move);
    const r = await p;
    // With the token refunded each time, P5 could ask twice on one token.
    expect(followUpPasses).toBe(2);
    expect(r.events.filter((e) => e.type === "speech_pass" && e.actor === "P5" && e.data?.saved === 1).length).toBe(2);
  });

  test("last words may be passed", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision => (r.kind === "last_words" ? { pass: true } : base(v, r));
    const { run: p } = run({ nightLastWords: "always" }, move);
    const r = await p;
    expect(r.events.some((e) => e.type === "last_words")).toBe(false);
    expect(r.events.some((e) => e.type === "speech_pass" && e.data?.lastWords === true)).toBe(true);
  });

  test("agents can reply with pass and an empty speech", () => {
    const req: DecisionRequest = { kind: "speak", day: 1, prompt: "", canPass: true, passSaves: 1 };
    expect(toDecision({ assessment: "x", notes: "y", pass: true, speech: "" }, req).pass).toBe(true);
    expect(() => toDecision({ pass: false, speech: "" }, req)).toThrow();
    expect(() => toDecision({ pass: true, speech: "" }, { ...req, canPass: false })).toThrow();
    const schema = decisionSchema(req) as { properties: Record<string, unknown>; required: string[] };
    expect(schema.required).toContain("pass");
    expect(Object.keys(schema.properties).indexOf("pass")).toBeLessThan(Object.keys(schema.properties).indexOf("speech"));
  });
});
