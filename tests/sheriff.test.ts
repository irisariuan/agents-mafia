import { describe, expect, test } from "bun:test";
import { decisionSchema, rulesText, userPrompt } from "../src/agents/prompts.ts";
import { toDecision } from "../src/agents/llm.ts";
import { ScriptedAgent } from "../src/agents/scripted.ts";
import { DEFAULT_RULES, PRESETS, totalPlayers } from "../src/engine/config.ts";
import { Game, type GameResult } from "../src/engine/game.ts";
import { translator } from "../src/engine/i18n.ts";
import type { Decision, DecisionKind, DecisionRequest, PlayerView, RoleName, Rules } from "../src/engine/types.ts";
import { UI } from "../ui/lib/strings.ts";
import { ScriptAgent, defaultMove, prey } from "./helpers.ts";

type Move = (v: PlayerView, req: DecisionRequest) => Decision;
const moves =
  (m: Partial<Record<DecisionKind, Move | Decision>>): Move =>
  (v, req) => {
    const x = m[req.kind];
    return x === undefined ? defaultMove(v, req) : typeof x === "function" ? x(v, req) : x;
  };

function setup(deal: RoleName[], fns: Record<number, Move> = {}, rules: Partial<Rules> = {}) {
  const roles: Record<string, number> = {};
  for (const r of deal) roles[r] = (roles[r] ?? 0) + 1;
  const agents = deal.map((_, i) => new ScriptAgent(fns[i + 1] ?? defaultMove));
  const game = new Game({ roles, agents, deal, seed: 1, rules: { maxDays: 1, winCondition: "parity", sheriff: true, ...rules } });
  return { game, agents };
}
const ofType = (r: GameResult, type: string) => r.events.filter((e) => e.type === type);

// P1, P2 wolves; P3 seer; P4..P8 villagers. Wolves kill P8 on night 1 so the table is P1..P7 on day 1.
const deal: RoleName[] = ["werewolf", "werewolf", "seer", "villager", "villager", "villager", "villager", "villager"];
const kill8 = { wolf_kill: (v: PlayerView, req: DecisionRequest) => ({ target: req.options!.includes("P8") ? "P8" : prey(v, req).at(-1)! }) };
const table = (m: Partial<Record<DecisionKind, Move | Decision>>, per: Record<number, Partial<Record<DecisionKind, Move | Decision>>> = {}) =>
  Object.fromEntries(deal.map((_, i) => [i + 1, moves({ ...kill8, ...m, ...(per[i + 1] ?? {}) })]));

describe("sheriff election", () => {
  test("off by default: nobody is asked to run", async () => {
    const { game, agents } = setup(deal, table({}), { sheriff: false });
    await game.run();
    expect(agents.some((a) => a.views.some((x) => x.req.kind === "sheriff_run"))).toBe(false);
    expect(DEFAULT_RULES.sheriff).toBe(false);
  });

  test("candidates campaign, non-candidates vote, and the winner becomes sheriff", async () => {
    const run = { sheriff_run: { run: true } };
    const fns = table({ sheriff_vote: { target: "P3" } }, { 3: run, 4: run });
    const { game, agents } = setup(deal, fns);
    const r = await game.run();
    expect(ofType(r, "sheriff_candidates")[0]!.data).toEqual({ ids: ["P3", "P4"] });
    // Campaign speeches only from candidates, before the day discussion.
    const campaign = r.events.filter((e) => e.type === "speech" && e.data?.sheriff);
    expect(campaign.map((e) => e.actor)).toEqual(["P3", "P4"]);
    // Only players who never ran vote, including P8, killed last night but not announced yet.
    const voters = r.events.filter((e) => e.type === "sheriff_vote" && e.actor).map((e) => e.actor).sort();
    expect(voters).toEqual(["P1", "P2", "P5", "P6", "P7", "P8"]);
    expect(ofType(r, "sheriff_result")[0]!.data).toEqual({ sheriff: "P3" });
    expect(r.sheriff).toBe("P3");
    const view = game.viewFor("P5");
    expect(view.players.find((p) => p.id === "P3")!.sheriff).toBe(true);
    const seer = agents[2]!.views.at(-1)!;
    expect(userPrompt(seer.view, seer.req)).toContain("You hold the sheriff's badge");
  });

  test("withdrawing leaves one candidate, who wins unopposed; withdrawn players can't vote", async () => {
    const fns = table({}, { 3: { sheriff_run: { run: true } }, 4: { sheriff_run: { run: true }, sheriff_withdraw: { withdraw: true } } });
    const { game } = setup(deal, fns);
    const r = await game.run();
    expect(ofType(r, "sheriff_withdraw")[0]!.actor).toBe("P4");
    expect(ofType(r, "sheriff_result")[0]!.data).toEqual({ sheriff: "P3" });
    expect(r.events.some((e) => e.type === "sheriff_vote")).toBe(false);
  });

  test("a tie means the tied speak again and the voters revote; a second tie loses the badge", async () => {
    const run = { sheriff_run: { run: true } };
    // Voters split 3:2 the first time? No: P1,P2 -> P3; P5,P6 -> P4; P7 abstains. Tie both rounds.
    const fns = table({ sheriff_vote: { target: null } }, { 3: run, 4: run, 1: { sheriff_vote: { target: "P3" } }, 2: { sheriff_vote: { target: "P3" } }, 5: { sheriff_vote: { target: "P4" } }, 6: { sheriff_vote: { target: "P4" } } });
    const r = await setup(deal, fns).game.run();
    const tieSpeeches = r.events.filter((e) => e.type === "speech" && e.data?.sheriff && e.data?.tie);
    expect(tieSpeeches.map((e) => e.actor).sort()).toEqual(["P3", "P4"]);
    expect(r.events.filter((e) => e.type === "sheriff_vote" && !e.actor).length).toBe(2);
    expect(ofType(r, "sheriff_result")[0]!.data).toEqual({ sheriff: null });
  });

  test("anonymous votes keep sheriff ballots secret too", async () => {
    const run = { sheriff_run: { run: true } };
    const fns = table({ sheriff_vote: { target: "P3" } }, { 3: run, 4: run });
    const { game } = setup(deal, fns, { anonymousVotes: true });
    const r = await game.run();
    for (const e of r.events.filter((e) => e.type === "sheriff_vote" && e.actor)) expect(e.visibility).toEqual({ kind: "players", ids: [e.actor!] });
    const tally = r.events.find((e) => e.type === "sheriff_vote" && !e.actor)!;
    expect(tally.visibility).toEqual({ kind: "public" });
    expect(tally.data?.anonymous).toBe(true);
    expect(game.viewFor("P7").events.some((e) => e.type === "sheriff_vote" && e.actor === "P1")).toBe(false);
  });

  const secretRun = async (rules: Partial<Rules>) => {
    const run = { sheriff_run: { run: true } };
    const fns = table({ sheriff_vote: { target: "P3" } }, { 3: run, 4: run });
    const { game } = setup(deal, fns, rules);
    const r = await game.run();
    const tally = r.events.find((e) => e.type === "sheriff_vote" && !e.actor)!;
    const ballots = r.events.filter((e) => e.type === "sheriff_vote" && e.actor);
    return { game, r, tally, ballots };
  };

  test("the sheriff vote secrecy follows anonymous votes by default", async () => {
    expect(DEFAULT_RULES.anonymousSheriffVotes).toBe("follow");
    const off = await secretRun({});
    expect(off.tally.data?.anonymous).toBeUndefined();
    for (const e of off.ballots) expect(e.visibility).toEqual({ kind: "public" });
    const on = await secretRun({ anonymousVotes: true, anonymousSheriffVotes: "follow" });
    expect(on.tally.data?.anonymous).toBe(true);
  });

  test("anonymous sheriff votes can be on while day votes are public", async () => {
    const { game, tally, ballots } = await secretRun({ anonymousVotes: false, anonymousSheriffVotes: "on" });
    expect(tally.data?.anonymous).toBe(true);
    for (const e of ballots) expect(e.visibility).toEqual({ kind: "players", ids: [e.actor!] });
    expect(game.viewFor("P7").events.some((e) => e.type === "sheriff_vote" && e.actor === "P1")).toBe(false);
    const text = rulesText(game.rules, game.viewFor("P7").roleCounts);
    expect(text).toContain("Sheriff election votes are secret");
    expect(text).not.toContain("Day votes are secret");
  });

  test("sheriff votes can be public while day votes are anonymous", async () => {
    const { game, tally, ballots } = await secretRun({ anonymousVotes: true, anonymousSheriffVotes: "off" });
    expect(tally.data?.anonymous).toBeUndefined();
    for (const e of ballots) expect(e.visibility).toEqual({ kind: "public" });
    expect(game.viewFor("P7").events.some((e) => e.type === "sheriff_vote" && e.actor === "P1")).toBe(true);
    expect(rulesText(game.rules, game.viewFor("P7").roleCounts)).toContain("Sheriff election votes are public: everyone sees who voted for whom, even though day votes are secret");
  });

  test("the anonymous sheriff vote setting is translated in every UI language", () => {
    for (const lang of ["en", "zh", "zh-TW", "ja", "ko"]) for (const k of ["rule_anonymousSheriffVotes", "choice_follow", "choice_on", "choice_off"]) expect(UI[lang]?.[k]).toBeTruthy();
  });

  test("campaign speeches use the say-token conversation (interrupts among candidates)", async () => {
    const run = { sheriff_run: { run: true } };
    const fns = table({}, { 3: { ...run, interrupt: { interrupt: true } }, 4: run, 5: run });
    const { game, agents } = setup(deal, fns, { sayTokens: 2, interruptCost: 1 });
    const r = await game.run();
    expect(r.events.some((e) => e.type === "interrupted" && (e.data?.ids as string[]).includes("P3"))).toBe(true);
    // Non-candidates are not asked to interrupt campaign speeches.
    const firstCampaignSeq = r.events.find((e) => e.type === "speech" && e.data?.sheriff)!.seq;
    expect(agents[6]!.views.filter((x) => x.req.kind === "interrupt" && x.view.events.at(-1)!.seq <= firstCampaignSeq + 1).length).toBe(0);
  });

  test("the sheriff's vote counts 1.5 and breaks a 1-1 tie", async () => {
    // P3 is sheriff (unopposed). Day vote: P3 and P4 vote P1 (2.5), P1 and P2 and P5 vote P4 (3)? Use: P3 -> P1, P2 -> P4. P1 -> P4? Keep small:
    const fns = table(
      { vote: { target: null } },
      { 3: { sheriff_run: { run: true }, vote: { target: "P1" } }, 2: { vote: { target: "P5" } } },
    );
    const r = await setup(deal, fns).game.run();
    const result = r.events.find((e) => e.type === "vote_result" && e.data?.tally)!;
    expect(result.data!.tally).toEqual({ P1: 1.5, P5: 1 });
    expect(result.text).toContain("1.5");
    expect(r.events.find((e) => e.type === "vote_result" && "eliminated" in (e.data ?? {}))!.data!.eliminated).toBe("P1");
  });

  test("the sheriff picks the direction and speaks last", async () => {
    const fns = table({}, { 4: { sheriff_run: { run: true }, sheriff_order: { direction: "counterclockwise" } } });
    const r = await setup(deal, fns).game.run();
    const order = ofType(r, "sheriff_order")[0]!;
    expect(order.data!.direction).toBe("counterclockwise");
    expect(order.data!.order).toEqual(["P3", "P2", "P1", "P7", "P6", "P5", "P4"]);
    const speakers = r.events.filter((e) => e.type === "speech" && !e.data?.sheriff && e.day === 1).map((e) => e.actor);
    expect(speakers).toEqual(["P3", "P2", "P1", "P7", "P6", "P5", "P4"]);
  });

  test("a dying sheriff passes the badge or tears it up", async () => {
    // P4 becomes sheriff and is voted out on day 1, passing the badge to P5.
    const fns = table({ vote: { target: "P4" } }, { 4: { sheriff_run: { run: true }, vote: { target: "P1" }, sheriff_pass: { target: "P5" } } });
    const { game } = setup(deal, fns, { maxDays: 2 });
    const r = await game.run();
    const badge = ofType(r, "badge")[0]!;
    expect(badge.data).toEqual({ from: "P4", to: "P5" });
    expect(game.viewFor("P6").players.find((p) => p.id === "P5")!.sheriff).toBe(true);

    const torn = table({ vote: { target: "P4" } }, { 4: { sheriff_run: { run: true }, vote: { target: "P1" }, sheriff_pass: { target: null } } });
    const r2 = await setup(deal, torn).game.run();
    expect(ofType(r2, "badge")[0]!.data).toEqual({ from: "P4", to: null });
    expect(r2.sheriff).toBeUndefined();
  });

  test("a White Wolf King can self-destruct during the election: it moves to day 2, and the day ends", async () => {
    const wwk: RoleName[] = ["white_wolf_king", "werewolf", "seer", "villager", "villager", "villager", "villager", "villager"];
    const fns = Object.fromEntries(wwk.map((_, i) => [i + 1, moves({ ...kill8, sheriff_run: { run: i === 2 || i === 3 } })]));
    fns[1] = moves({ ...kill8, white_wolf_explode: { target: "P3" } });
    const { game } = setup(wwk, fns, { maxDays: 2 });
    const r = await game.run();
    const ex = ofType(r, "white_wolf_explode")[0]!;
    expect(ex.day).toBe(1);
    expect(ofType(r, "sheriff_result")[0]!.data).toEqual({ sheriff: null, postponed: true });
    expect(r.events.some((e) => e.day === 1 && e.type === "vote_cast")).toBe(false);
    expect(r.events.some((e) => e.day === 2 && e.type === "sheriff_candidates")).toBe(true);
    expect(r.events.some((e) => e.day === 1 && e.type === "speech" && !e.data?.sheriff)).toBe(false);
  });

  test("replies, schema, prompts and strings", () => {
    const run: DecisionRequest = { kind: "sheriff_run", day: 1, prompt: "" };
    expect(toDecision({ assessment: "a", notes: "n", run: true }, run).run).toBe(true);
    expect(() => toDecision({ run: "maybe" }, run)).toThrow(/run/);
    const order: DecisionRequest = { kind: "sheriff_order", day: 1, prompt: "" };
    expect(toDecision({ direction: "Counter-clockwise" }, order).direction).toBe("counterclockwise");
    expect((decisionSchema(order) as any).properties.direction.enum).toEqual(["clockwise", "counterclockwise"]);
    expect((decisionSchema({ kind: "sheriff_withdraw", day: 1, prompt: "" }) as any).required).toContain("withdraw");
    expect(rulesText({ ...DEFAULT_RULES, sheriff: true }, { werewolf: 1 })).toContain("1.5 votes");
    expect(rulesText(DEFAULT_RULES, { werewolf: 1 })).not.toContain("Sheriff");
    for (const lang of ["en", "zh", "zh-TW", "ja", "ko"]) {
      const tr = translator(lang);
      for (const k of ["sheriff_elected", "sheriff_order", "badge_passed", "badge_torn", "sheriff_tally_anon"]) {
        const out = tr(k, { name: "A", dir: "D", from: "F", to: "T", tally: "X", abstained: 1 });
        expect(out).not.toMatch(/\{\w+\}/);
        if (lang !== "en") expect(out).not.toBe(translator("en")(k, { name: "A", dir: "D", from: "F", to: "T", tally: "X", abstained: 1 }));
      }
      for (const k of ["rule_sheriff", "sheriff", "runForSheriff", "tearBadge", "kind_sheriff_run", "kind_sheriff_pass", "prompt_sheriff_order"]) expect(UI[lang]![k]).toBeTruthy();
    }
    expect(translator("zh-TW")("sheriff_withdraw", { name: "A" })).toContain("退水");
  });

  test("bot games with the sheriff rule finish cleanly across seeds", async () => {
    const roles = { ...PRESETS["12-white-wolf-king"]!.roles, hunter: 1, villager: 3 };
    const n = totalPlayers(roles);
    let elected = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const agents = Array.from({ length: n }, (_, i) => new ScriptedAgent(seed * 50 + i));
      const r = await new Game({ roles, agents, seed, rules: { maxDays: 10, sheriff: true, sayTokens: 2 } }).run();
      if (r.events.some((e) => e.type === "sheriff_result" && e.data?.sheriff)) elected++;
      for (const b of Object.values(r.brains)) for (const e of b.entries) expect(e.error).toBeUndefined();
    }
    expect(elected).toBeGreaterThan(0);
  }, 60_000);

  test("the election comes before last night's deaths are announced; the victims can run, and a dead sheriff passes the badge at dawn", async () => {
    // P8 is killed on night 1, runs unopposed and wins, then the deaths are announced and P8 passes the badge.
    const fns = table({}, { 8: { sheriff_run: { run: true }, sheriff_pass: { target: "P6" } } });
    const { game, agents } = setup(deal, fns);
    const r = await game.run();
    const elected = ofType(r, "sheriff_result")[0]!;
    const dawn = r.events.find((e) => e.type === "death" && e.day === 1)!;
    expect(elected.data).toEqual({ sheriff: "P8" });
    expect(elected.seq).toBeLessThan(dawn.seq);
    expect(dawn.data!.ids).toEqual(["P8"]);
    expect(ofType(r, "badge")[0]!.data).toEqual({ from: "P8", to: "P6" });
    // While the election ran, everyone (P8 too) saw P8 alive.
    const during = agents[6]!.views.find((x) => x.req.kind === "sheriff_run")!;
    expect(during.view.players.find((p) => p.id === "P8")!.alive).toBe(true);
    expect(agents[7]!.views.find((x) => x.req.kind === "sheriff_run")!.view.me.alive).toBe(true);
    expect(game.viewFor("P6").players.find((p) => p.id === "P6")!.sheriff).toBe(true);
  });

  test("a second self-destruct during the postponed election loses the badge", async () => {
    const wolves: RoleName[] = ["werewolf", "werewolf", "werewolf", "seer", "villager", "villager", "villager", "villager", "villager", "villager"];
    const k = { wolf_kill: (v: PlayerView, req: DecisionRequest) => ({ target: prey(v, req).at(-1)! }) };
    const fns = Object.fromEntries(wolves.map((_, i) => [i + 1, moves({ ...k, sheriff_run: { run: i === 3 || i === 4 } })]));
    fns[1] = moves({ ...k, wolf_self_destruct: (_v, req) => ({ destruct: req.day === 1 && req.promptKey === "prompt_self_destruct_election" }) });
    fns[2] = moves({ ...k, wolf_self_destruct: (_v, req) => ({ destruct: req.day === 2 && req.promptKey === "prompt_self_destruct_election" }) });
    const r = await setup(wolves, fns, { maxDays: 3 }).game.run();
    const results = ofType(r, "sheriff_result").map((e) => [e.day, e.data]);
    expect(results).toEqual([
      [1, { sheriff: null, postponed: true }],
      [2, { sheriff: null }],
    ]);
    expect(r.events.find((e) => e.type === "sheriff_result" && e.day === 2)!.text).toContain("badge is lost");
    expect(r.events.some((e) => e.day === 3 && e.type === "sheriff_candidates")).toBe(false);
  });
});

describe("wolf self-destruct", () => {
  test("a wolf self-destructs after the discussion: dies at once, no last words, no vote, night follows", async () => {
    const fns = table({}, { 2: { wolf_self_destruct: { destruct: true } } });
    const { game } = setup(deal, fns, { sheriff: false, maxDays: 2 });
    const r = await game.run();
    const sd = ofType(r, "self_destruct")[0]!;
    expect(sd.day).toBe(1);
    expect(sd.data).toEqual({ dead: "P2", role: "werewolf" });
    expect(r.players.find((p) => p.id === "P2")!.alive).toBe(false);
    expect(r.events.some((e) => e.type === "last_words" && e.actor === "P2")).toBe(false);
    expect(r.events.some((e) => e.day === 1 && e.type === "vote_cast")).toBe(false);
    expect(r.events.some((e) => e.type === "phase" && e.day === 2)).toBe(true);
    expect(game.viewFor("P5").players.find((p) => p.id === "P2")!.revealed).toBe("Werewolf");
  });

  test("a Wolf King who self-destructs can't shoot; a sheriff who self-destructs loses the badge", async () => {
    const wk: RoleName[] = ["wolf_king", "werewolf", "seer", "villager", "villager", "villager", "villager", "villager"];
    const fns = Object.fromEntries(wk.map((_, i) => [i + 1, moves({ ...kill8 })]));
    fns[1] = moves({ ...kill8, sheriff_run: { run: true }, wolf_self_destruct: (_v, req) => ({ destruct: req.promptKey === "prompt_self_destruct" }), wolf_king_shoot: { target: "P3" } });
    const r = await setup(wk, fns).game.run();
    expect(ofType(r, "sheriff_result")[0]!.data).toEqual({ sheriff: "P1" });
    expect(ofType(r, "self_destruct")[0]!.actor).toBe("P1");
    expect(ofType(r, "hunter_shot")).toEqual([]);
    expect(ofType(r, "badge")[0]!.data).toEqual({ from: "P1", to: null });
  });

  test("the Hidden Wolf can't self-destruct, and the rule can be turned off", async () => {
    const hw: RoleName[] = ["werewolf", "hidden_wolf", "seer", "villager", "villager", "villager", "villager", "villager"];
    const { agents } = setup(hw, {}, { sheriff: false });
    const g = new Game({ roles: { werewolf: 1, hidden_wolf: 1, seer: 1, villager: 5 }, agents, deal: hw, seed: 1, rules: { maxDays: 1, winCondition: "parity" } });
    await g.run();
    expect(agents[0]!.views.some((x) => x.req.kind === "wolf_self_destruct")).toBe(true);
    expect(agents[1]!.views.some((x) => x.req.kind === "wolf_self_destruct")).toBe(false);
    const off = setup(deal, {}, { sheriff: false, selfDestruct: false });
    await off.game.run();
    expect(off.agents.some((a) => a.views.some((x) => x.req.kind === "wolf_self_destruct"))).toBe(false);
  });

  test("strings and replies", () => {
    expect(toDecision({ destruct: "yes" }, { kind: "wolf_self_destruct", day: 1, prompt: "" }).destruct).toBe(true);
    expect(rulesText({ ...DEFAULT_RULES, sheriff: true }, { werewolf: 1 })).toContain("moves the election to the next day");
    for (const lang of ["en", "zh", "zh-TW", "ja", "ko"]) {
      for (const k of ["self_destruct", "sheriff_postponed", "sheriff_lost_explode", "sheriff_begins_again"]) {
        expect(translator(lang)(k, { name: "A", role: "R" })).not.toMatch(/\{\w+\}|^sheriff_|^self_/);
      }
      for (const k of ["rule_selfDestruct", "kind_wolf_self_destruct", "selfDestruct", "prompt_self_destruct_election", "prompt_white_wolf_election"]) expect(UI[lang]![k]).toBeTruthy();
    }
  });
});
