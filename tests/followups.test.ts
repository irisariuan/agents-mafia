import { describe, expect, test } from "bun:test";
import { Game } from "../src/engine/game.ts";
import type { Decision, DecisionRequest, PlayerView, RoleName, Rules } from "../src/engine/types.ts";
import { ScriptAgent, defaultMove, prey } from "./helpers.ts";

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
  r.kind === "raise_hand" ? { raiseHand: true } : r.kind === "wolf_kill" ? { target: prey(v, r).at(-1)! } : defaultMove(v, r);

const followUpSpeeches = (events: Awaited<ReturnType<Game["run"]>>["events"], day: number, type = "speech") =>
  events.filter((e) => e.type === type && e.day === day && e.seq > events.find((h) => h.type === "hands_raised" && h.day === day && h.data?.channel === (type === "speech" ? "day" : "wolves"))!.seq && !e.data?.tie);

describe("follow-up speaking rounds", () => {
  test("players who raise a hand speak again, in seat order, until tokens run out", async () => {
    // 3 tokens: the regular speech costs 1 and the follow-up 2, so there is no third.
    const { run: p } = run({ sayTokens: 3 }, alwaysRaise);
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
    const { run: p } = run({ sayTokens: 3 }, alwaysRaise);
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
    const { agents, run: p } = run({ sayTokens: 3, maxDays: 1 }, alwaysRaise);
    const r = await p;
    const wolfHands = r.events.filter((e) => e.type === "hands_raised" && e.data?.channel === "wolves");
    expect(wolfHands.length).toBe(1);
    expect(wolfHands[0]!.visibility).toEqual({ kind: "team", team: "wolves" });
    const nightAsks = agents.map((a, i) => ({ seat: i + 1, n: a.views.filter((x) => x.req.kind === "raise_hand" && x.view.events.every((e) => e.type !== "phase" || !e.text.includes("Day"))).length }));
    expect(followUpSpeeches(r.events, 1, "wolf_chat").map((e) => e.actor).sort()).toEqual(["P1", "P2"]);
    expect(nightAsks.length).toBe(7);
  });

  test("the request tells the player their tokens and the next speech's escalating cost", async () => {
    const { agents, run: p } = run({ sayTokens: 6, maxDays: 1 }, alwaysRaise);
    await p;
    // 6 - 1 (regular) = 5; a follow-up at 2 leaves 3; the next at 3 leaves 0.
    const reqs = agents[3]!.views.filter((x) => x.req.kind === "raise_hand" && x.req.promptKey === "prompt_raise_hand_day").map((x) => [x.req.tokensLeft, x.req.speechCost]);
    expect(reqs).toEqual([[5, 2], [3, 3]]);
  });

  test("an interrupter pays the next speech plus interruptCost and speaks before everyone else who asked", async () => {
    // P5 interrupts; everyone else just raises a hand.
    const move = (v: PlayerView, r: DecisionRequest): Decision =>
      r.kind === "raise_hand" ? { raiseHand: true, interrupt: v.me.id === "P5" } : alwaysRaise(v, r);
    const { agents, run: p } = run({ sayTokens: 6, maxDays: 1 }, move);
    const r = await p;
    const first = r.events.find((e) => e.type === "hands_raised" && e.data?.channel === "day")!;
    expect(first.data?.interrupters).toEqual(["P5"]);
    expect((first.data?.ids as string[])[0]).toBe("P5");
    expect(first.text).toContain("Interrupting");
    // The speech right after the hands note is P5's.
    expect(r.events.find((e) => e.type === "speech" && e.seq > first.seq)!.actor).toBe("P5");
    // P5 had 5 after the regular turn; the interrupt costs 2 + 1 = 3, leaving 2, short of the next speech (3).
    const p5 = agents[4]!.views.filter((x) => x.req.kind === "raise_hand" && x.req.promptKey === "prompt_raise_hand_day").map((x) => x.req);
    expect(p5.map((q) => q.tokensLeft)).toEqual([5]);
    expect(p5.map((q) => q.interruptCost)).toEqual([3]);
    // Everyone else paid the escalating price: 5, then 3, then out.
    const p4 = agents[3]!.views.filter((x) => x.req.kind === "raise_hand" && x.req.promptKey === "prompt_raise_hand_day").map((x) => x.req.tokensLeft);
    expect(p4).toEqual([5, 3]);
  });

  test("several interrupters go in seat order; an interrupt without enough tokens is a normal turn", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision =>
      r.kind === "raise_hand" ? { raiseHand: true, interrupt: true } : alwaysRaise(v, r);
    const { run: p } = run({ sayTokens: 3, maxDays: 1 }, move);
    const r = await p;
    const first = r.events.find((e) => e.type === "hands_raised" && e.data?.channel === "day")!;
    // With 2 tokens left a follow-up (2) is affordable but an interrupt (3) is not, so nobody is offered one.
    expect(first.data?.interrupters).toEqual([]);
    const { run: p2 } = run({ sayTokens: 4, maxDays: 1 }, (v, q) => (q.kind === "raise_hand" ? { raiseHand: true, interrupt: ["P6", "P4"].includes(v.me.id) } : alwaysRaise(v, q)));
    const r2 = await p2;
    const h = r2.events.find((e) => e.type === "hands_raised" && e.data?.channel === "day")!;
    const seatOrder = (h.data?.ids as string[]).filter((id) => ["P4", "P6"].includes(id));
    expect(h.data?.interrupters).toEqual(seatOrder);
    expect((h.data?.ids as string[]).slice(0, 2)).toEqual(seatOrder);
  });

  test("no interrupts with interruptCost 0", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision => (r.kind === "raise_hand" ? { raiseHand: true, interrupt: true } : alwaysRaise(v, r));
    const { agents, run: p } = run({ sayTokens: 3, interruptCost: 0, maxDays: 1 }, move);
    const r = await p;
    expect(agents.every((a) => a.views.every((x) => x.req.interruptCost === undefined && !x.req.canInterrupt))).toBe(true);
    expect(r.events.filter((e) => e.type === "hands_raised").every((e) => (e.data?.interrupters as string[]).length === 0)).toBe(true);
  });

  test("without a token limit, interrupting a follow-up round is free and skips the queue", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision =>
      r.kind === "raise_hand" ? { raiseHand: true, interrupt: v.me.id === "P5" } : r.kind === "interrupt" ? { interrupt: false } : alwaysRaise(v, r);
    const { agents, run: p } = run({ sayTokens: 0, maxFollowUpRounds: 2, maxDays: 1 }, move);
    const r = await p;
    const h = r.events.find((e) => e.type === "hands_raised" && e.data?.channel === "day")!;
    expect(h.data?.interrupters).toEqual(["P5"]);
    expect((h.data?.ids as string[])[0]).toBe("P5");
    const offers = agents[4]!.views.filter((x) => x.req.kind === "raise_hand").map((x) => x.req);
    expect(offers.every((q) => q.canInterrupt === true && q.interruptCost === undefined && q.tokensLeft === null)).toBe(true);
  });
});

describe("interrupt in the agent reply", () => {
  test("the schema asks for interrupt only when the player can afford one, and the reply is parsed", async () => {
    const { decisionSchema } = await import("../src/agents/prompts.ts");
    const { toDecision } = await import("../src/agents/llm.ts");
    const base: DecisionRequest = { kind: "raise_hand", day: 1, prompt: "" };
    expect((decisionSchema(base) as any).properties.interrupt).toBeUndefined();
    const req = { ...base, interruptCost: 2 };
    expect((decisionSchema(req) as any).required).toContain("interrupt");
    expect(toDecision({ raise_hand: true, interrupt: true }, req).interrupt).toBe(true);
    expect(toDecision({ raise_hand: true, interrupt: true }, base).interrupt).toBeUndefined();
  });
});

describe("interrupts after every speech", () => {
  const ask = (agents: ScriptAgent[], i: number) => agents[i]!.views.filter((x) => x.req.kind === "interrupt").map((x) => x.req);

  test("after each speech, everyone else who can afford it is asked; an interrupter speaks next and pays the cost", async () => {
    // P6 interrupts the first time it is asked during the day, then never again.
    let done = false;
    const move = (v: PlayerView, r: DecisionRequest): Decision => {
      if (r.kind === "interrupt") {
        if (v.me.id === "P6" && r.promptKey === "prompt_interrupt_day" && !done) return (done = true), { interrupt: true };
        return { interrupt: false };
      }
      return r.kind === "raise_hand" ? { raiseHand: false } : alwaysRaise(v, r);
    };
    const { agents, run: p } = run({ sayTokens: 3, maxDays: 1 }, move);
    const r = await p;
    const cut = r.events.find((e) => e.type === "interrupted" && e.data?.channel === "day")!;
    expect(cut.data?.ids).toEqual(["P6"]);
    expect(cut.visibility).toEqual({ kind: "public" });
    const next = r.events.find((e) => e.seq > cut.seq && e.type === "speech")!;
    expect(next.actor).toBe("P6");
    expect(next.data?.interrupt).toBe(true);
    // The speaker who was just heard is never asked about their own speech.
    const firstSpeech = r.events.find((e) => e.type === "speech" && e.day === 1)!;
    const daySpeakers = new Set(r.events.filter((e) => e.type === "speech" && e.day === 1).map((e) => e.actor!));
    const others = agents.filter((_, i) => daySpeakers.has(`P${i + 1}`) && `P${i + 1}` !== firstSpeech.actor);
    expect(others.length).toBeGreaterThan(3);
    const firstAskedOthers = others.every((a) => a.views.some((x) => x.req.kind === "interrupt" && x.req.promptKey === "prompt_interrupt_day"));
    expect(firstAskedOthers).toBe(true);
    // P6 had 3 tokens; after paying 2 they can no longer afford an interrupt, so they stop being asked.
    const p6 = ask(agents, 5).filter((q) => q.promptKey === "prompt_interrupt_day");
    expect(p6.every((q) => q.tokensLeft === 3)).toBe(true);
    expect(p6.at(-1)!.interruptCost).toBe(2);
  });

  test("wolf chat interrupts are asked only of wolves and stay in the wolves' channel", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision =>
      r.kind === "interrupt" ? { interrupt: r.promptKey === "prompt_interrupt_wolves" } : r.kind === "raise_hand" ? { raiseHand: false } : alwaysRaise(v, r);
    const { agents, run: p } = run({ sayTokens: 2, maxDays: 1 }, move);
    const r = await p;
    const wolfCuts = r.events.filter((e) => e.type === "interrupted" && e.data?.channel === "wolves");
    expect(wolfCuts.length).toBeGreaterThan(0);
    expect(wolfCuts.every((e) => JSON.stringify(e.visibility) === JSON.stringify({ kind: "team", team: "wolves" }))).toBe(true);
    for (let i = 2; i < 7; i++) expect(ask(agents, i).some((q) => q.promptKey === "prompt_interrupt_wolves")).toBe(false);
  });

  test("no interrupt checks with interruptCost 0", async () => {
    for (const rules of [{ sayTokens: 0 }, { sayTokens: 3 }]) {
      const { agents, run: p } = run({ ...rules, interruptCost: 0, maxDays: 1 }, alwaysRaise);
      await p;
      expect(agents.every((a) => a.views.every((x) => x.req.kind !== "interrupt"))).toBe(true);
    }
  });

  test("without a token limit, nobody is asked during the first round; in follow-ups each player may interrupt once per round", async () => {
    // Everyone always wants to interrupt; it still ends because each player gets one interrupt per follow-up round.
    const move = (v: PlayerView, r: DecisionRequest): Decision =>
      r.kind === "interrupt" ? { interrupt: true } : r.kind === "raise_hand" ? { raiseHand: v.me.id === "P3" } : alwaysRaise(v, r);
    const { agents, run: p } = run({ sayTokens: 0, maxFollowUpRounds: 2, maxDays: 1 }, move);
    const r = await p;
    const firstHands = r.events.find((e) => e.type === "hands_raised" && e.data?.channel === "day")!;
    // No interrupt checks before the follow-up rounds begin.
    const dayChecks = r.events.filter((e) => e.type === "interrupted" && e.data?.channel === "day");
    expect(dayChecks.length).toBeGreaterThan(0);
    expect(dayChecks.every((e) => e.seq > firstHands.seq)).toBe(true);
    // Free: no cost in the request, and nobody interrupts twice in one round.
    const reqs = agents.flatMap((a) => a.views.filter((x) => x.req.kind === "interrupt").map((x) => x.req));
    expect(reqs.every((q) => q.canInterrupt === true && q.interruptCost === undefined)).toBe(true);
    const round1 = r.events.filter((e) => e.type === "interrupted" && e.data?.channel === "day" && e.day === 1).flatMap((e) => e.data?.ids as string[]);
    const nextHands = r.events.find((e) => e.type === "hands_raised" && e.data?.channel === "day" && e.seq > firstHands.seq);
    const inFirst = nextHands ? r.events.filter((e) => e.type === "interrupted" && e.data?.channel === "day" && e.seq < nextHands.seq).flatMap((e) => e.data?.ids as string[]) : round1;
    expect(new Set(inFirst).size).toBe(inFirst.length);
  });

  test("the check asks the agent to update its notes and plan, and never for reasoning", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision => (r.kind === "interrupt" ? { interrupt: false } : alwaysRaise(v, r));
    const { agents, run: p } = run({ sayTokens: 2, maxDays: 1 }, move);
    await p;
    const req = ask(agents, 3)[0]!;
    expect(req.prompt).toContain("notes");
    expect(req.prompt.toLowerCase()).not.toMatch(/reason|think|thought/);
    const { decisionSchema } = await import("../src/agents/prompts.ts");
    const schema = decisionSchema(req) as any;
    expect(schema.required).toEqual(["assessment", "notes", "interrupt"]);
    expect(JSON.stringify(schema).toLowerCase()).not.toMatch(/reason|thought/);
  });
});

describe("long speeches", () => {
  const long = "x".repeat(3000);
  const speechReqs = (agents: ScriptAgent[], i: number) => agents[i]!.views.filter((x) => x.req.kind === "speak").map((x) => x.req);

  test("a long speech costs a token and doubles the length limit", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision =>
      r.kind === "speak" ? { speech: long, longSpeech: v.me.id === "P4" } : r.kind === "wolf_chat" ? { speech: "hi" } : r.kind === "raise_hand" ? { raiseHand: false } : alwaysRaise(v, r);
    const { agents, run: p } = run({ sayTokens: 2, maxDays: 1, maxSpeechChars: 100, followUps: false, interruptCost: 0 }, move);
    const r = await p;
    const day1 = r.events.filter((e) => e.type === "speech" && e.day === 1);
    const p4 = day1.find((e) => e.actor === "P4")!;
    expect((p4.data?.speech as string).length).toBe(200);
    expect(p4.data?.long).toBe(true);
    expect(day1.filter((e) => e.actor !== "P4").every((e) => (e.data?.speech as string).length === 100 && !e.data?.long)).toBe(true);
    const req = speechReqs(agents, 3)[0]!;
    expect(req).toMatchObject({ maxChars: 100, longSpeechCost: 1, tokensLeft: 2 });
    expect(req.prompt).toContain("long_speech");
  });

  test("asking for a long speech without the tokens keeps the normal limit", async () => {
    const move = (v: PlayerView, r: DecisionRequest): Decision => (r.kind === "speak" ? { speech: long, longSpeech: true } : r.kind === "wolf_chat" ? { speech: "hi" } : alwaysRaise(v, r));
    for (const rules of [{ sayTokens: 0 }, { sayTokens: 3, longSpeechCost: 0 }, { sayTokens: 1, longSpeechCost: 2 }]) {
      const { agents, run: p } = run({ ...rules, maxDays: 1, maxSpeechChars: 100, followUps: false, interruptCost: 0 }, move);
      const r = await p;
      expect(r.events.filter((e) => e.type === "speech").every((e) => (e.data?.speech as string).length <= 100)).toBe(true);
      expect(agents.every((a) => a.views.every((x) => x.req.longSpeechCost === undefined))).toBe(true);
    }
  });

  test("costs add up with an interrupt, and tokens run out", async () => {
    // P5 interrupts before its own turn (1 + 1) with a long speech (+1) out of 3 tokens: nothing left for anything else.
    let cut = false;
    const move = (v: PlayerView, r: DecisionRequest): Decision => {
      if (r.kind === "interrupt") return v.me.id === "P5" && !cut ? ((cut = true), { interrupt: true }) : { interrupt: false };
      if (r.kind === "speak") return { speech: long, longSpeech: true };
      return r.kind === "wolf_chat" ? { speech: "hi" } : r.kind === "raise_hand" ? { raiseHand: true } : alwaysRaise(v, r);
    };
    const { agents, run: p } = run({ sayTokens: 3, maxDays: 1, maxSpeechChars: 100 }, move);
    const r = await p;
    const after = r.events.find((e) => e.type === "interrupted" && e.data?.channel === "day")!;
    const spoken = r.events.find((e) => e.seq > after.seq && e.type === "speech")!;
    expect(spoken.actor).toBe("P5");
    expect(spoken.data).toMatchObject({ interrupt: true, long: true });
    const interruptSpeech = agents[4]!.views.find((x) => x.req.promptKey === "prompt_interrupt_speak_day")!.req;
    expect(interruptSpeech).toMatchObject({ tokensLeft: 3, speechCost: 2, longSpeechCost: 1 });
    // After that P5 has 0 tokens: never asked to raise a hand or interrupt again that day.
    const laterAsks = agents[4]!.views.filter((x) => ["raise_hand", "interrupt"].includes(x.req.kind) && x.view.events.some((e) => e.seq === spoken.seq));
    expect(laterAsks.length).toBe(0);
  });

  test("the schema asks for long_speech only when offered", async () => {
    const { decisionSchema } = await import("../src/agents/prompts.ts");
    const { toDecision } = await import("../src/agents/llm.ts");
    const base: DecisionRequest = { kind: "speak", day: 1, prompt: "", maxChars: 100 };
    expect((decisionSchema(base) as any).properties.long_speech).toBeUndefined();
    const req = { ...base, longSpeechCost: 1 };
    expect((decisionSchema(req) as any).required).toContain("long_speech");
    expect(toDecision({ speech: "a", long_speech: true }, req).longSpeech).toBe(true);
    expect(toDecision({ speech: "a", long_speech: true }, base).longSpeech).toBeUndefined();
  });
});

describe("showing say tokens", () => {
  const quiet = (v: PlayerView, r: DecisionRequest): Decision =>
    r.kind === "interrupt" ? { interrupt: false } : r.kind === "raise_hand" ? { raiseHand: false } : r.kind === "wolf_chat" ? { speech: "hi" } : alwaysRaise(v, r);
  const dayViews = (agents: ScriptAgent[], i: number) => agents[i]!.views.filter((x) => x.req.kind === "speak");
  const wolfViews = (agents: ScriptAgent[], i: number) => agents[i]!.views.filter((x) => x.req.kind === "wolf_chat");

  test("off: each player sees only their own count", async () => {
    const { agents, run: p } = run({ sayTokens: 2, maxDays: 1 }, quiet);
    await p;
    const v = dayViews(agents, 3)[0]!.view;
    expect(v.sayTokens).toEqual({ channel: "day", max: 2, left: { P4: 2 }, next: { P4: 1 } });
    expect(wolfViews(agents, 0)[0]!.view.sayTokens!.left).toEqual({ P1: 2 });
  });

  test("on: everyone in the conversation sees everyone's count, and it is in the prompt", async () => {
    const { agents, run: p } = run({ sayTokens: 2, maxDays: 1, showSayTokens: true }, quiet);
    await p;
    const st = dayViews(agents, 3)[0]!.view.sayTokens!;
    expect(Object.keys(st.left).sort()).toEqual(["P1", "P2", "P3", "P4", "P5", "P6"]); // P7 died in the night
    expect(wolfViews(agents, 0)[0]!.view.sayTokens!.left).toEqual({ P1: 2, P2: 2 });
    const { userPrompt } = await import("../src/agents/prompts.ts");
    const text = userPrompt(dayViews(agents, 3)[0]!.view, dayViews(agents, 3)[0]!.req);
    expect(text).toContain("You have 2 of 2 left.");
    expect(text).toMatch(/Others \(left, next speech cost\): .*\(P1\) 2 \(next 1\)/);
    expect(text).toContain("Tokens reset every day");
  });

  test("wolf-chat counts never reach non-wolves, spectators or anyone without a token limit", async () => {
    const seen: { who: string; st: unknown }[] = [];
    let game!: Game;
    const agents = deal.map(() => new ScriptAgent((v, r) => {
      if (r.kind === "wolf_chat") seen.push({ who: "public", st: game.sayTokensFor("public") }, { who: "P3", st: game.sayTokensFor("P3") }, { who: "mod", st: game.sayTokensFor("moderator") });
      return quiet(v, r);
    }));
    game = new Game({ roles, agents, deal, seed: 2, rules: { winCondition: "parity", maxDays: 1, sayTokens: 2, showSayTokens: true } });
    await game.run();
    expect(seen.filter((s) => s.who !== "mod").every((s) => s.st === null)).toBe(true);
    expect(seen.find((s) => s.who === "mod")!.st).toMatchObject({ channel: "wolves", left: { P1: 2, P2: 2 } });

    const { agents: a2, run: p2 } = run({ sayTokens: 0, showSayTokens: true, maxDays: 1 }, quiet);
    await p2;
    expect(a2.every((a) => a.views.every((x) => !x.view.sayTokens))).toBe(true);
  });
});
