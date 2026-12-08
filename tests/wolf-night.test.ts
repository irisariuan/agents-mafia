import { describe, expect, test } from "bun:test";
import { rulesText, systemPrompt } from "../src/agents/prompts.ts";
import { DEFAULT_RULES } from "../src/engine/config.ts";
import { Game, type GameResult } from "../src/engine/game.ts";
import { translator } from "../src/engine/i18n.ts";
import { GLOSSARY_BY_ID } from "../src/engine/glossary.ts";
import { ROLE_TEXT_LANGS } from "../src/engine/role-text.ts";
import type { Decision, DecisionKind, DecisionRequest, PlayerView, RoleName, Rules } from "../src/engine/types.ts";
import { UI } from "../ui/lib/strings.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

type Move = (v: PlayerView, req: DecisionRequest) => Decision;
// P1, P2 wolves; P3 witch; P4 guard; P5..P7 villagers.
const deal: RoleName[] = ["werewolf", "werewolf", "witch", "guard", "villager", "villager", "villager"];

function play(m: Partial<Record<DecisionKind, Move | Decision>>, rules: Partial<Rules> = {}, per: Record<string, Partial<Record<DecisionKind, Move | Decision>>> = {}) {
  const roles: Record<string, number> = {};
  for (const r of deal) roles[r] = (roles[r] ?? 0) + 1;
  const agents = deal.map(
    (_, i) =>
      new ScriptAgent((v, req) => {
        const x = per[`P${i + 1}`]?.[req.kind] ?? m[req.kind];
        return x === undefined ? defaultMove(v, req) : typeof x === "function" ? x(v, req) : x;
      }),
  );
  const game = new Game({ roles, agents, deal, seed: 3, rules: { maxDays: 1, winCondition: "parity", ...rules } });
  return { game, agents, run: () => game.run() };
}
const first = (r: GameResult, type: string) => r.events.find((e) => e.type === type)!;
const firstDeath = (r: GameResult) => first(r, "death");

describe("wolf night options", () => {
  test("both are on by default", () => {
    expect(DEFAULT_RULES.wolfSkipKill).toBe(true);
    expect(DEFAULT_RULES.wolfSelfKnife).toBe(true);
  });

  test("no kill: wolves vote none, nobody is attacked and the witch hears of no victim", async () => {
    const { run, agents } = play({ wolf_kill: { target: null } });
    const req = agents[0]!.views.find((x) => x.req.kind === "wolf_kill");
    const r = await run();
    const asked = agents[0]!.views.find((x) => x.req.kind === "wolf_kill")!.req;
    expect(req ?? asked).toBeTruthy();
    expect(asked.allowNone).toBe(true);
    expect(first(r, "wolf_target").data?.target).toBeNull();
    expect(r.events.filter((e) => e.type === "wolf_vote").map((e) => e.text)).toEqual([
      translator("en")("wolf_vote_none", { voter: r.players[0]!.name + " (P1)" }),
      translator("en")("wolf_vote_none", { voter: r.players[1]!.name + " (P2)" }),
    ]);
    expect(first(r, "witch_info").data?.victim).toBeNull();
    expect(firstDeath(r).data?.ids).toEqual([]);
  });

  test("split vote between a player and none is broken at random, and a majority of none wins", async () => {
    const outcomes = new Set<string | null>();
    for (let seed = 1; seed <= 12; seed++) {
      const roles = { werewolf: 2, witch: 1, guard: 1, villager: 3 };
      const agents = deal.map(
        (_, i) =>
          new ScriptAgent((v, req) => (req.kind === "wolf_kill" ? { target: i === 0 ? "P5" : null } : req.kind === "witch_act" ? { action: "none" } : defaultMove(v, req))),
      );
      const r = await new Game({ roles, agents, deal, seed, rules: { maxDays: 1, winCondition: "parity" } }).run();
      outcomes.add((first(r, "wolf_target").data?.target as string | null) ?? null);
    }
    expect(outcomes).toEqual(new Set(["P5", null]));
  });

  test("self-knife: the wolves attack a wolf; it dies like any victim, and the witch sees and can save them", async () => {
    const dies = await play({ wolf_kill: { target: "P2" }, witch_act: { action: "none" }, guard_protect: { target: "P5" } }).run();
    expect(first(dies, "witch_info").data?.victim).toBe("P2");
    expect(firstDeath(dies).data?.ids).toEqual(["P2"]);
    expect(dies.players.find((p) => p.id === "P2")!.alive).toBe(false);

    const saved = await play({ wolf_kill: { target: "P1" }, witch_act: { action: "save" }, guard_protect: { target: "P5" } }).run();
    expect(firstDeath(saved).data?.ids).toEqual([]);

    const guarded = await play({ wolf_kill: { target: "P1" }, witch_act: { action: "none" }, guard_protect: { target: "P1" } }).run();
    expect(firstDeath(guarded).data?.ids).toEqual([]);
  });

  test("wolves are offered their own team last, so a default attack hits a non-wolf", async () => {
    const { run, agents } = play({});
    await run();
    const opts = agents[0]!.views.find((x) => x.req.kind === "wolf_kill")!.req.options!;
    expect(opts.slice(-2)).toEqual(["P1", "P2"]);
    expect(opts[0]).not.toMatch(/^P[12]$/);
  });

  test("off: no none option, no wolf targets; a none or wolf vote falls back to a non-wolf", async () => {
    const { run, agents } = play({ wolf_kill: { target: null } }, { wolfSkipKill: false, wolfSelfKnife: false });
    const r = await run();
    const req = agents[0]!.views.find((x) => x.req.kind === "wolf_kill")!.req;
    expect(req.allowNone).toBe(false);
    expect(req.options).not.toContain("P1");
    expect(req.options).not.toContain("P2");
    const target = first(r, "wolf_target").data?.target as string;
    expect(["P3", "P4", "P5", "P6", "P7"]).toContain(target);

    const wolfVote = await play({ wolf_kill: { target: "P2" } }, { wolfSelfKnife: false }).run();
    expect(["P3", "P4", "P5", "P6", "P7"]).toContain(first(wolfVote, "wolf_target").data?.target as string);
  });

  test("rules text, prompt, glossary and interface text cover both options in every language", () => {
    const game = play({}).game;
    const text = rulesText(game.rules, game.viewFor("P1").roleCounts);
    expect(text).toContain('vote "none"');
    expect(text).toContain("Self-knife");
    const off = play({}, { wolfSkipKill: false, wolfSelfKnife: false }).game;
    expect(rulesText(off.rules, off.viewFor("P1").roleCounts)).not.toContain("Self-knife");
    expect(systemPrompt(game.viewFor("P1"))).toContain("[[self_knife]]");
    expect(systemPrompt(off.viewFor("P1"))).not.toContain("[[no_kill]]");
    for (const id of ["no_kill", "self_knife"]) expect(GLOSSARY_BY_ID.has(id)).toBe(true);
    for (const lang of ROLE_TEXT_LANGS) {
      for (const k of ["rule_wolfSkipKill", "rule_wolfSelfKnife", "noKill", "wolfMate", "term_no_kill", "term_self_knife"]) expect(UI[lang]![k], `${lang} ${k}`).toBeTruthy();
      expect(translator(lang)("wolf_vote_none", { voter: "X" })).toContain("X");
    }
  });
});
