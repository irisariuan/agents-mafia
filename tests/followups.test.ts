import { describe, expect, test } from "bun:test";
import { Game } from "../src/engine/game.ts";
import type { Decision, DecisionRequest, PlayerView, RoleName, Rules } from "../src/engine/types.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

// P1, P2 wolves; P3 seer; P4-P7 villagers.
const deal: RoleName[] = ["werewolf", "werewolf", "seer", "villager", "villager", "villager", "villager"];
const roles = { werewolf: 2, seer: 1, villager: 4 };

function run(rules: Partial<Rules>, move: (v: PlayerView, r: DecisionRequest) => Decision) {
  const agents = deal.map(() => new ScriptAgent(move));
  // Wolves always kill P7 first, then P6, so the game lasts a few days.
  const game = new Game({ roles, agents, deal, seed: 2, rules: { winCondition: "parity", maxDays: 2, ...rules } });
  return { agents, run: game.run() };
}

const alwaysRaise = (v: PlayerView, r: DecisionRequest): Decision =>
  r.kind === "raise_hand" ? { raiseHand: true } : r.kind === "wolf_kill" ? { target: r.options!.at(-1)! } : defaultMove(v, r);

const followUpSpeeches = (events: Awaited<ReturnType<Game["run"]>>["events"], day: number, type = "speech") =>
  events.filter((e) => e.type === type && e.day === day && e.seq > events.find((h) => h.type === "hands_raised" && h.day === day && h.data?.channel === (type === "speech" ? "day" : "wolves"))!.seq && !e.data?.tie);

describe("follow-up speaking rounds", () => {
  test("players who raise a hand speak again, in seat order, until tokens run out", async () => {
    const { run: p } = run({ sayTokens: 1 }, alwaysRaise);
    const r = await p;
    const extra = followUpSpeeches(r.events, 1);
    const speakers = extra.map((e) => e.actor);
    // Everyone alive spoke exactly once more, in seat order starting from the day's first speaker.
    expect(new Set(speakers).size).toBe(speakers.length);
    const firstSpeaker = r.events.find((e) => e.type === "speech" && e.day === 1)!.actor;
    expect(speakers[0]).toBe(firstSpeaker);
    // After one follow-up round nobody has tokens left, so no more hand-raise requests that day.
    expect(r.events.filter((e) => e.type === "hands_raised" && e.day === 1 && e.data?.channel === "day").length).toBe(1);
  });

  test("tokens reset every conversation", async () => {
    const { run: p } = run({ sayTokens: 1 }, alwaysRaise);
    const r = await p;
    for (const day of [1, 2]) {
      const counts = new Map<string, number>();
      for (const e of followUpSpeeches(r.events, day)) counts.set(e.actor!, (counts.get(e.actor!) ?? 0) + 1);
      expect([...counts.values()].every((n) => n === 1)).toBe(true);
      expect(counts.size).toBeGreaterThan(0);
    }
  });

  test("with no token limit, the round cap stops endless follow-ups", async () => {
    const { run: p } = run({ sayTokens: 0, maxFollowUpRounds: 3 }, alwaysRaise);
    const r = await p;
    expect(r.events.filter((e) => e.type === "hands_raised" && e.day === 1 && e.data?.channel === "day").length).toBe(3);
  });

  test("follow-ups end as soon as nobody raises a hand", async () => {
    let asked = 0;
    const once = (v: PlayerView, r: DecisionRequest): Decision => {
      if (r.kind !== "raise_hand") return alwaysRaise(v, r);
      asked++;
      return { raiseHand: v.me.id === "P3" && !v.events.some((e) => e.type === "hands_raised") };
    };
    const { run: p } = run({ maxDays: 1 }, once);
    const r = await p;
    const day = r.events.filter((e) => e.type === "hands_raised" && e.data?.channel === "day");
    expect(day.map((e) => e.data?.ids)).toEqual([["P3"], []]);
    expect(asked).toBeGreaterThan(0);
  });

  test("turned off: nobody is asked", async () => {
    const { agents, run: p } = run({ followUps: false }, alwaysRaise);
    await p;
    expect(agents.some((a) => a.views.some((x) => x.req.kind === "raise_hand"))).toBe(false);
  });

  test("wolf chat follow-ups stay in the wolves' channel and only wolves are asked", async () => {
    const { agents, run: p } = run({ sayTokens: 1, maxDays: 1 }, alwaysRaise);
    const r = await p;
    const wolfHands = r.events.filter((e) => e.type === "hands_raised" && e.data?.channel === "wolves");
    expect(wolfHands.length).toBe(1);
    expect(wolfHands[0]!.visibility).toEqual({ kind: "team", team: "wolves" });
    const nightAsks = agents.map((a, i) => ({ seat: i + 1, n: a.views.filter((x) => x.req.kind === "raise_hand" && x.view.events.every((e) => e.type !== "phase" || !e.text.includes("Day"))).length }));
    expect(followUpSpeeches(r.events, 1, "wolf_chat").map((e) => e.actor).sort()).toEqual(["P1", "P2"]);
    expect(nightAsks.length).toBe(7);
  });

  test("the request tells the player how many extra speeches are left", async () => {
    const { agents, run: p } = run({ sayTokens: 2, maxDays: 1 }, alwaysRaise);
    await p;
    const reqs = agents[3]!.views.filter((x) => x.req.kind === "raise_hand").map((x) => x.req.tokensLeft);
    expect(reqs).toEqual([2, 1]);
  });
});
