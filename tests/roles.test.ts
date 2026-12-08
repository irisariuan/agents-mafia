import { describe, expect, test } from "bun:test";
import { decisionSchema, rulesText, systemPrompt, userPrompt } from "../src/agents/prompts.ts";
import { toDecision } from "../src/agents/llm.ts";
import { ScriptedAgent } from "../src/agents/scripted.ts";
import { DEFAULT_RULES, PRESETS, totalPlayers, validateSetup } from "../src/engine/config.ts";
import { Game, type GameResult } from "../src/engine/game.ts";
import { translator } from "../src/engine/i18n.ts";
import { ROLES, ROLE_NAMES, wolfCount } from "../src/engine/roles.ts";
import type { Decision, DecisionKind, DecisionRequest, PlayerView, RoleName, Rules } from "../src/engine/types.ts";
import { UI } from "../ui/lib/strings.ts";
import { ScriptAgent, defaultMove, prey } from "./helpers.ts";

type Move = (v: PlayerView, req: DecisionRequest) => Decision;
/** A seat's moves by decision kind; anything not listed plays the default move. */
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
  const game = new Game({ roles, agents, deal, seed: 1, rules: { maxDays: 1, winCondition: "parity", ...rules } });
  return { game, agents };
}

const vote = (target: string | ((req: DecisionRequest) => string | null)) => ({
  vote: (_v: PlayerView, req: DecisionRequest) => ({ target: typeof target === "function" ? target(req) : req.options!.includes(target) ? target : null }),
});
const everyone = (n: number, m: Move) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, m]));
const ofType = (r: GameResult, type: string) => r.events.filter((e) => e.type === type);
const alive = (r: GameResult, id: string) => r.players.find((p) => p.id === id)!.alive;

describe("Wolf King", () => {
  // P1 wolf king, P2 wolf, P3 witch, P4 seer, P5..P8 villagers
  const deal: RoleName[] = ["wolf_king", "werewolf", "witch", "seer", "villager", "villager", "villager", "villager"];
  const base = { ...vote("P1"), wolf_kill: { target: "P5" } };

  test("voted out, shoots a player who dies with them", async () => {
    const fns = everyone(8, moves(base));
    fns[1] = moves({ ...base, wolf_king_shoot: { target: "P4" } });
    const { game, agents } = setup(deal, fns);
    const r = await game.run();
    const shot = ofType(r, "hunter_shot")[0]!;
    expect(shot.data).toEqual({ target: "P4", role: "wolf_king" });
    expect(shot.text).toContain("Wolf King");
    expect(alive(r, "P4")).toBe(false);
    expect(agents[0]!.views.some((x) => x.req.kind === "wolf_king_shoot")).toBe(true);
  });

  test("voted out, may shoot no one", async () => {
    const fns = everyone(8, moves(base));
    fns[1] = moves({ ...base, wolf_king_shoot: { target: null } });
    const { game, agents } = setup(deal, fns);
    const r = await game.run();
    const ask = agents[0]!.views.find((x) => x.req.kind === "wolf_king_shoot")!;
    expect(ask.req.allowNone).toBe(true);
    const shot = ofType(r, "hunter_shot")[0]!;
    expect(shot.data).toEqual({ target: null, role: "wolf_king" });
    expect(r.players.filter((p) => !p.alive).map((p) => p.id).sort()).toEqual(["P1", "P5"]);
  });

  test("a failed reply shoots no one", async () => {
    const fns = everyone(8, moves(base));
    fns[1] = moves({ ...base, wolf_king_shoot: { target: "P99" } });
    const { game } = setup(deal, fns);
    const r = await game.run();
    expect(ofType(r, "hunter_shot")[0]!.data).toEqual({ target: null, role: "wolf_king" });
  });

  test("poisoned, cannot shoot", async () => {
    const fns = everyone(8, moves({ wolf_kill: { target: "P5" } }));
    fns[3] = moves({ witch_act: { action: "poison", target: "P1" } });
    const { game, agents } = setup(deal, fns);
    const r = await game.run();
    expect(alive(r, "P1")).toBe(false);
    expect(ofType(r, "hunter_shot")).toEqual([]);
    expect(agents[0]!.views.some((x) => x.req.kind === "wolf_king_shoot")).toBe(false);
  });
});

describe("White Wolf King", () => {
  // P1 white wolf king, P2 wolf, P3 seer, P4..P8 villagers
  const deal: RoleName[] = ["white_wolf_king", "werewolf", "seer", "villager", "villager", "villager", "villager", "villager"];

  test("self-destructs before the vote, takes a player, and the day ends with no vote", async () => {
    const fns = everyone(8, moves({ wolf_kill: { target: "P4" } }));
    fns[1] = moves({ wolf_kill: { target: "P4" }, white_wolf_explode: { target: "P3" } });
    const { game } = setup(deal, fns, { maxDays: 2 });
    const r = await game.run();
    const ex = ofType(r, "white_wolf_explode")[0]!;
    expect(ex.day).toBe(1);
    expect(ex.data).toEqual({ target: "P3", dead: ["P1", "P3"] });
    expect(alive(r, "P1")).toBe(false);
    expect(alive(r, "P3")).toBe(false);
    expect(r.events.some((e) => e.day === 1 && e.type === "vote_cast")).toBe(false);
    // Night 2 follows.
    expect(r.events.some((e) => e.type === "phase" && e.day === 2)).toBe(true);
  });

  test("may self-destruct alone, taking no one", async () => {
    const fns = everyone(8, moves({ wolf_kill: { target: "P4" } }));
    fns[1] = moves({ wolf_kill: { target: "P4" }, white_wolf_explode: { destruct: true, target: null } });
    const { game } = setup(deal, fns, { maxDays: 2 });
    const r = await game.run();
    expect(ofType(r, "white_wolf_explode")).toEqual([]);
    const sd = ofType(r, "self_destruct")[0]!;
    expect(sd.day).toBe(1);
    expect(sd.data).toEqual({ dead: "P1", role: "white_wolf_king" });
    expect(r.events.filter((e) => e.day === 1 && e.type === "death").length).toBeLessThanOrEqual(1);
    expect(alive(r, "P3")).toBe(true);
    expect(r.events.some((e) => e.day === 1 && e.type === "vote_cast")).toBe(false);
  });

  test("agent replies: destruct with or without a target, or wait", () => {
    const req = { kind: "white_wolf_explode", day: 1, prompt: "", options: ["P2", "P3"], allowNone: true } as DecisionRequest;
    expect(toDecision({ destruct: true, target: "none" }, req)).toMatchObject({ destruct: true, target: null });
    expect(toDecision({ destruct: true, target: "p3" }, req)).toMatchObject({ destruct: true, target: "P3" });
    expect(toDecision({ destruct: false, target: "P3" }, req)).toMatchObject({ destruct: false, target: null });
    expect(toDecision({ target: "P2" }, req)).toMatchObject({ destruct: true, target: "P2" });
    expect(toDecision({ target: "none" }, req)).toMatchObject({ destruct: false, target: null });
    expect(() => toDecision({ destruct: true, target: "P9" }, req)).toThrow();
    const schema = decisionSchema(req) as any;
    expect(schema.required).toEqual(expect.arrayContaining(["destruct", "target"]));
    expect(schema.properties.target.enum).toContain("none");
  });

  test("is asked once a day and may wait", async () => {
    const { game, agents } = setup(deal, {}, { maxDays: 2 });
    const r = await game.run();
    expect(ofType(r, "white_wolf_explode")).toEqual([]);
    const asks = agents[0]!.views.filter((x) => x.req.kind === "white_wolf_explode");
    expect(asks.length).toBeGreaterThanOrEqual(1);
    expect(asks[0]!.req.allowNone).toBe(true);
    expect(asks[0]!.req.options).not.toContain("P1");
  });
});

describe("Hidden Wolf", () => {
  // P1 wolf, P2 wolf, P3 hidden wolf, P4 seer, P5..P9 villagers
  const deal: RoleName[] = ["werewolf", "werewolf", "hidden_wolf", "seer", "villager", "villager", "villager", "villager", "villager"];

  test("knows the wolves, but they don't know them; skips the wolf chat and kill; the Seer sees them as good", async () => {
    const fns = everyone(9, defaultMove);
    fns[4] = moves({ seer_check: { target: "P3" } });
    const { game, agents } = setup(deal, fns);
    const r = await game.run();
    const hidden = agents[2]!;
    // Never asked to chat or kill while other wolves live.
    expect(hidden.views.some((x) => ["wolf_chat", "wolf_kill"].includes(x.req.kind))).toBe(false);
    // Never sees the wolves' channel.
    for (const { view } of hidden.views) {
      expect(view.events.some((e) => e.visibility.kind === "team")).toBe(false);
      expect(view.teammates.sort()).toEqual(["P1", "P2"]);
    }
    expect(game.viewFor("P1").teammates).toEqual(["P2"]);
    const roster = r.events.find((e) => e.type === "wolf_roster" && e.visibility.kind === "team")!;
    expect(roster.data?.wolves).toEqual(["P1", "P2"]);
    // The wolves may even pick the Hidden Wolf as their victim.
    const kill = agents[0]!.views.find((x) => x.req.kind === "wolf_kill")!;
    expect(kill.req.options).toContain("P3");
    expect(ofType(r, "seer_result")[0]!.data).toEqual({ target: "P3", wolf: false });
    // But they still count for the wolves' win.
    expect(r.players.find((p) => p.id === "P3")!.team).toBe("wolves");
  });

  test("starts hunting once every other wolf is dead", async () => {
    const small: RoleName[] = ["werewolf", "hidden_wolf", "seer", "villager", "villager", "villager", "villager"];
    const voteP1 = moves({ ...vote("P1"), wolf_kill: { target: "P4" } });
    const { game, agents } = setup(small, everyone(7, voteP1), { maxDays: 2 });
    const r = await game.run();
    expect(alive(r, "P1")).toBe(false);
    const hiddenKill = agents[1]!.views.find((x) => x.req.kind === "wolf_kill");
    expect(hiddenKill?.req.day).toBe(2);
    const target = r.events.find((e) => e.type === "wolf_target" && e.day === 2)!;
    expect(target.visibility).toEqual({ kind: "players", ids: ["P2"] });
  });
});

describe("Knight", () => {
  // P1 wolf, P2 wolf, P3 knight, P4 seer, P5..P8 villagers
  const deal: RoleName[] = ["werewolf", "werewolf", "knight", "seer", "villager", "villager", "villager", "villager"];

  test("duels a wolf: the wolf dies and the day ends with no vote", async () => {
    const fns = everyone(8, moves({ wolf_kill: { target: "P5" } }));
    fns[3] = moves({ knight_duel: { target: "P2" } });
    const { game } = setup(deal, fns);
    const r = await game.run();
    const duel = ofType(r, "knight_duel")[0]!;
    expect(duel.data).toEqual({ target: "P2", wolf: true, dead: "P2" });
    expect(alive(r, "P2")).toBe(false);
    expect(alive(r, "P3")).toBe(true);
    expect(r.events.some((e) => e.type === "vote_cast")).toBe(false);
    expect(r.players.find((p) => p.id === "P3")).toBeDefined();
    expect(game.viewFor("P5").players.find((p) => p.id === "P3")!.revealed).toBe("Knight");
  });

  test("duels a good player: the Knight dies, the vote goes on, and the duel is used up", async () => {
    const fns = everyone(8, moves({ wolf_kill: { target: "P5" } }));
    fns[3] = moves({ knight_duel: { target: "P6" } });
    const { game } = setup(deal, fns, { maxDays: 2 });
    const r = await game.run();
    expect(ofType(r, "knight_duel")[0]!.data).toEqual({ target: "P6", wolf: false, dead: "P3" });
    expect(alive(r, "P3")).toBe(false);
    expect(alive(r, "P6")).toBe(true);
    expect(r.events.some((e) => e.type === "phase" && e.text.startsWith("Voting") && e.day === 1)).toBe(true);
  });

  test("is not asked again after dueling", async () => {
    const fns = everyone(8, moves({ wolf_kill: { target: "P5" } }));
    fns[3] = moves({ knight_duel: (_v, req) => ({ target: req.day === 1 ? "P2" : (req.options![0] ?? null) }) });
    const { game, agents } = setup(deal, fns, { maxDays: 3 });
    await game.run();
    expect(agents[2]!.views.filter((x) => x.req.kind === "knight_duel").length).toBe(1);
    expect(game.viewFor("P3").private.duelUsed).toBe(true);
  });
});

describe("Gravekeeper", () => {
  test("learns at night whether the player voted out was a wolf", async () => {
    // P1 wolf, P2 wolf, P3 gravekeeper, P4..P8 villagers. Day 1 votes out P4 (good), day 2 votes out P1 (wolf).
    const deal: RoleName[] = ["werewolf", "werewolf", "gravekeeper", "villager", "villager", "villager", "villager", "villager"];
    const m = moves({ ...vote((req) => (req.day === 1 ? "P4" : req.options!.includes("P1") ? "P1" : null)), wolf_kill: (v, req) => ({ target: prey(v, req).filter((o) => o !== "P3" && o !== "P4").at(-1)! }) });
    const { game, agents } = setup(deal, everyone(8, m), { maxDays: 3 });
    const r = await game.run();
    const found = ofType(r, "gravekeeper_result");
    expect(found[0]!.data).toEqual({ target: "P4", wolf: false });
    expect(found[0]!.day).toBe(2);
    expect(found[0]!.visibility).toEqual({ kind: "players", ids: ["P3"] });
    expect(found[1]!.data).toEqual({ target: "P1", wolf: true });
    const last = agents[2]!.views.at(-1)!;
    expect(userPrompt(last.view, last.req)).toContain("was a WOLF");
  });
});

describe("Cupid and the lovers", () => {
  // P1 wolf, P2 wolf, P3 cupid, P4 seer, P5..P8 villagers
  const deal: RoleName[] = ["werewolf", "werewolf", "cupid", "seer", "villager", "villager", "villager", "villager"];

  test("lovers learn each other privately; when one dies the other dies of a broken heart", async () => {
    const fns = everyone(8, moves({ wolf_kill: { target: "P6" } }));
    fns[3] = moves({ cupid_link: { target: "P5", target2: "P6" } });
    const { game, agents } = setup(deal, fns);
    const r = await game.run();
    const info = ofType(r, "lovers");
    expect(info.map((e) => e.visibility)).toEqual([only("P3"), only("P5"), only("P6")]);
    expect(info[1]!.data).toEqual({ partner: "P6", partnerRole: "villager", thirdSide: false });
    // Others never see who the lovers are.
    for (const id of ["P1", "P2", "P4", "P7", "P8"]) expect(game.viewFor(id).events.some((e) => e.type === "lovers")).toBe(false);
    expect(agents[3]!.views.every((x) => !userPrompt(x.view, x.req).includes("in love"))).toBe(true);
    // Wolves killed P6; P5 dies too, announced with the night's deaths.
    const dawn = r.events.find((e) => e.type === "death" && e.day === 1)!;
    expect((dawn.data!.ids as string[]).sort()).toEqual(["P5", "P6"]);
    expect(r.lovers).toEqual(["P5", "P6"]);
  });

  test("a voted-out lover takes their partner, announced to all", async () => {
    const fns = everyone(8, moves({ ...vote("P5"), wolf_kill: { target: "P7" } }));
    fns[3] = moves({ ...vote("P5"), cupid_link: { target: "P5", target2: "P6" } });
    const r = await setup(deal, fns).game.run();
    const hb = ofType(r, "heartbreak")[0]!;
    expect(hb.actor).toBe("P6");
    expect(hb.data?.dead).toBe("P6");
    expect(hb.visibility).toEqual({ kind: "public" });
  });

  test("a wolf and a villager in love win as a third side with Cupid", async () => {
    // Lovers P1 (wolf) and P5. The wolves kill P4, P7, P8; the day votes out P2, P6, ...
    const small: RoleName[] = ["werewolf", "werewolf", "cupid", "villager", "villager", "villager", "villager"];
    const m = moves({
      vote: (_v, req) => ({ target: ["P2", "P3", "P4", "P6", "P7"].find((x) => req.options!.includes(x)) ?? null }),
      wolf_kill: (_v, req) => ({ target: ["P4", "P6", "P7", "P3"].find((x) => req.options!.includes(x)) ?? req.options![0]! }),
    });
    const fns = everyone(7, m);
    fns[3] = moves({ cupid_link: { target: "P1", target2: "P5" } });
    const { game, agents } = setup(small, fns, { maxDays: 6, winCondition: "parity" });
    const r = await game.run();
    expect(r.winner).toBe("lovers");
    expect(r.players.filter((p) => p.side === "lovers").map((p) => p.id).sort()).toEqual(["P1", "P3", "P5"]);
    expect(r.events.find((e) => e.type === "game_over")!.text).toContain("lovers win");
    const lover = agents[0]!.views.at(-1)!;
    expect(userPrompt(lover.view, lover.req)).toContain("opposite teams");
  });
});

describe("Jester", () => {
  test("wins alone, and the game ends, when voted out", async () => {
    const deal: RoleName[] = ["werewolf", "jester", "seer", "villager", "villager", "villager"];
    const r = await setup(deal, everyone(6, moves({ ...vote("P2"), wolf_kill: { target: "P4" } })), { maxDays: 3 }).game.run();
    expect(r.winner).toBe("jester");
    expect(r.days).toBe(1);
    expect(r.players.find((p) => p.id === "P2")!.side).toBe("jester");
  });
  test("linked to a wolf by Cupid, still wins alone when voted out, and the lover's heartbreak is announced", async () => {
    // P1 wolf, P2 jester, P3 cupid. Cupid links P1 and P2 (a third side); the day votes out P2.
    const deal: RoleName[] = ["werewolf", "jester", "cupid", "seer", "villager", "villager", "villager"];
    const fns = everyone(7, moves({ ...vote("P2"), wolf_kill: { target: "P4" } }));
    fns[3] = moves({ ...vote("P2"), cupid_link: { target: "P1", target2: "P2" } });
    const r = await setup(deal, fns, { maxDays: 3 }).game.run();
    expect(r.winner).toBe("jester");
    expect(alive(r, "P1")).toBe(false);
    const hb = ofType(r, "heartbreak");
    expect(hb.map((e) => e.actor)).toEqual(["P1"]);
    expect(hb[0]!.visibility).toEqual({ kind: "public" });
    // The heartbreak is told before the game ends.
    expect(r.events.indexOf(hb[0]!)).toBeLessThan(r.events.indexOf(ofType(r, "game_over")[0]!));
    // The Jester is the one winner; the wolf lover and Cupid lose.
    expect(r.players.find((p) => p.id === "P2")!.side).toBe("jester");
    expect(r.players.filter((p) => (p.side ?? p.team) === r.winner).map((p) => p.id)).toEqual(["P2"]);
  });
  test("linked to a wolf by Cupid, wins with the lovers when the lovers win", async () => {
    // P1 wolf, P2 jester, P3 cupid, P4..P5 villagers. Lovers P1 + P2; nobody is voted out and the wolf kills the rest.
    const deal: RoleName[] = ["werewolf", "jester", "cupid", "villager", "villager"];
    const fns = everyone(5, moves({ wolf_kill: (_v, req) => ({ target: ["P4", "P5", "P3"].find((x) => req.options!.includes(x)) ?? req.options![0]! }) }));
    fns[3] = moves({ cupid_link: { target: "P1", target2: "P2" } });
    const r = await setup(deal, fns, { maxDays: 6 }).game.run();
    expect(r.winner).toBe("lovers");
    expect(r.players.find((p) => p.id === "P2")!.side).toBe("lovers");
  });
  test("dying at night is just a loss", async () => {
    const deal: RoleName[] = ["werewolf", "jester", "seer", "villager", "villager", "villager"];
    const r = await setup(deal, everyone(6, moves({ wolf_kill: { target: "P2" } }))).game.run();
    expect(alive(r, "P2")).toBe(false);
    expect(r.winner).not.toBe("jester");
  });
});

describe("setup, prompts and strings", () => {
  const extra: RoleName[] = ["wolf_king", "white_wolf_king", "hidden_wolf", "knight", "gravekeeper", "cupid", "jester"];

  test("every wolf role counts as a wolf in setup checks", () => {
    expect(wolfCount({ werewolf: 2, wolf_king: 1, hidden_wolf: 1, villager: 3 })).toBe(4);
    expect(validateSetup({ wolf_king: 1, villager: 3 })).toEqual([]);
    expect(validateSetup({ werewolf: 2, white_wolf_king: 1, villager: 3 })[0]).toMatch(/Wolves \(3\)/);
    expect(validateSetup({ werewolf: 1, cupid: 2, villager: 3 })).toContain("At most 1 Cupid");
    for (const key of ["10-cupid", "12-wolf-king", "12-white-wolf-king", "12-hidden-wolf", "9-jester"]) expect(validateSetup(PRESETS[key]!.roles)).toEqual([]);
  });

  test("rules text explains each role in play", () => {
    const text = rulesText(DEFAULT_RULES, Object.fromEntries(extra.map((r) => [r, 1])));
    for (const word of ["Wolf King", "White Wolf King", "Hidden Wolf", "Knight", "Gravekeeper", "Cupid", "Jester"]) expect(text).toContain(word);
  });

  test("role names exist in every moderator language and interface language", () => {
    for (const lang of ["en", "zh", "zh-TW", "ja", "ko"]) {
      const tr = translator(lang);
      for (const r of ROLE_NAMES) {
        expect(tr(`role_${r}`)).not.toBe(`role_${r}`);
        expect(UI[lang]![`role_${r}`]).toBeTruthy();
      }
      for (const k of ["win_lovers", "win_jester", "heartbreak", "knight_duel_wolf", "white_wolf_explode", "lover_info_third", "grave_result_wolf"]) {
        const out = tr(k, { name: "A", target: "T", knight: "K", partner: "P", role: "R", a: "A", b: "B", hunter: "H" });
        expect(out).not.toMatch(/\{\w+\}/);
        if (lang !== "en") expect(out).not.toBe(translator("en")(k, { name: "A", target: "T", knight: "K", partner: "P", role: "R" }));
      }
      for (const k of ["lovers", "jester", "neutral", "kind_cupid_link", "kind_knight_duel", "kind_white_wolf_explode", "kind_wolf_king_shoot", "prompt_cupid", "prompt_knight", "prompt_white_wolf", "prompt_wolf_king"]) {
        expect(UI[lang]![k]).toBeTruthy();
      }
    }
    expect(translator("zh-TW")("role_cupid")).toBe("邱比特");
    expect(translator("zh")("role_white_wolf_king")).toBe("白狼王");
  });

  test("Cupid's reply needs two different legal players", () => {
    const req: DecisionRequest = { kind: "cupid_link", day: 1, prompt: "", options: ["P1", "P2", "P3"], picks: 2 };
    expect(toDecision({ assessment: "a", notes: "n", target: "p1", second_target: "P3" }, req)).toMatchObject({ target: "P1", target2: "P3" });
    expect(() => toDecision({ target: "P1", second_target: "P1" }, req)).toThrow(/different/);
    expect(() => toDecision({ target: "P1", second_target: "P9" }, req)).toThrow(/second_target/);
    const schema = decisionSchema(req) as any;
    expect(schema.required).toEqual(["assessment", "notes", "target", "second_target"]);
  });

  test("prompts for the new roles ask for decisions and brief notes only", () => {
    for (const r of extra) {
      const s = ROLES[r].summary.toLowerCase();
      expect(s).not.toMatch(/reasoning|chain of thought|think step/);
    }
  });

  test("bot games with every role finish without illegal moves, across many seeds", async () => {
    const roles = { werewolf: 2, wolf_king: 1, white_wolf_king: 1, hidden_wolf: 1, villager: 3, seer: 1, witch: 1, hunter: 1, guard: 1, idiot: 1, knight: 1, gravekeeper: 1, cupid: 1, jester: 1 };
    const n = totalPlayers(roles);
    const winners = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const agents = Array.from({ length: n }, (_, i) => new ScriptedAgent(seed * 100 + i));
      const g = new Game({ roles, agents, seed, rules: { maxDays: 12 } });
      const r = await g.run();
      winners.add(r.winner);
      for (const b of Object.values(r.brains)) for (const e of b.entries) expect(e.error).toBeUndefined();
      // Dead players stay dead and act only through death triggers and last words.
      expect(r.events.filter((e) => e.type === "game_over").length).toBe(1);
      const hidden = r.players.find((p) => p.role === "hidden_wolf")!;
      for (const e of g.viewFor(hidden.id).events) expect(e.type === "wolf_chat" && e.visibility.kind === "team").toBe(false);
    }
    expect(winners.size).toBeGreaterThan(1);
  }, 60_000);

  test("system prompt names the new role", () => {
    const { game } = setup(["werewolf", "knight", "villager", "villager", "villager"]);
    expect(systemPrompt(game.viewFor("P2"))).toContain("You are the Knight");
  });
});

function only(...ids: string[]) {
  return { kind: "players" as const, ids };
}
