import { describe, expect, test } from "bun:test";
import { Game } from "../src/engine/game.ts";
import type { RoleName, Rules } from "../src/engine/types.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

function setup(deal: RoleName[], fns: Record<number, ConstructorParameters<typeof ScriptAgent>[0]> = {}, rules: Partial<Rules> = {}) {
  const roles: Record<string, number> = {};
  for (const r of deal) roles[r] = (roles[r] ?? 0) + 1;
  const agents = deal.map((_, i) => new ScriptAgent(fns[i + 1] ?? defaultMove));
  const game = new Game({ roles, agents, deal, seed: 1, rules: { maxDays: 1, ...rules } });
  return { game, agents };
}

const deaths = (r: Awaited<ReturnType<Game["run"]>>, day = 1) =>
  r.events.filter((e) => e.type === "death" && e.day === day).flatMap((e) => (e.data?.ids as string[]) ?? []);

describe("night resolution", () => {
  // P1 wolf, P2 guard, P3 witch, P4 seer, P5..P7 villagers
  const deal: RoleName[] = ["werewolf", "guard", "witch", "seer", "villager", "villager", "villager"];
  const wolfKillsP5 = (_v: any, req: any) => (req.kind === "wolf_kill" ? { target: "P5" } : defaultMove(_v, req));

  test("unprotected victim dies", async () => {
    const r = await setup(deal, { 1: wolfKillsP5 }).game.run();
    expect(deaths(r)).toEqual(["P5"]);
  });
  test("guard protection saves the victim", async () => {
    const r = await setup(deal, { 1: wolfKillsP5, 2: (v, req) => (req.kind === "guard_protect" ? { target: "P5" } : defaultMove(v, req)) }).game.run();
    expect(deaths(r)).toEqual([]);
  });
  test("witch save saves the victim and uses the potion", async () => {
    const { game } = setup(deal, { 1: wolfKillsP5, 3: (v, req) => (req.kind === "witch_act" ? { action: "save" } : defaultMove(v, req)) });
    const r = await game.run();
    expect(deaths(r)).toEqual([]);
    expect(game.viewFor("P3").private.potions).toEqual({ save: false, poison: true });
  });
  test("guard + witch save on the same player kills them (default rule)", async () => {
    const fns = {
      1: wolfKillsP5,
      2: (v: any, req: any) => (req.kind === "guard_protect" ? { target: "P5" } : defaultMove(v, req)),
      3: (v: any, req: any) => (req.kind === "witch_act" ? { action: "save" as const } : defaultMove(v, req)),
    };
    expect(deaths(await setup(deal, fns).game.run())).toEqual(["P5"]);
    expect(deaths(await setup(deal, fns, { guardAndSaveKills: false }).game.run())).toEqual([]);
  });
  test("poison kills through the guard", async () => {
    const r = await setup(deal, {
      2: (v, req) => (req.kind === "guard_protect" ? { target: "P6" } : defaultMove(v, req)),
      3: (v, req) => (req.kind === "witch_act" ? { action: "poison", target: "P6" } : defaultMove(v, req)),
    }).game.run();
    expect(deaths(r).sort()).toEqual(["P2", "P6"].sort()); // wolf took first option (P2), poison took P6
  });
  test("guard cannot protect the same player twice in a row", async () => {
    const { agents, game } = setup(deal, { 1: wolfKillsP5, 2: (v, req) => (req.kind === "guard_protect" ? { target: "P7" } : defaultMove(v, req)) }, { maxDays: 2 });
    await game.run();
    const guardReqs = agents[1]!.views.filter((x) => x.req.kind === "guard_protect");
    expect(guardReqs.length).toBeGreaterThanOrEqual(2);
    expect(guardReqs[1]!.req.options).not.toContain("P7");
  });
  test("witch is only told the victim while she has the save potion, and self-save follows the rule", async () => {
    const wolfKillsWitch = (v: any, req: any) => (req.kind === "wolf_kill" ? { target: "P3" } : defaultMove(v, req));
    const { agents } = setup(deal, { 1: wolfKillsWitch }, { witchSelfSave: "never" });
    const g = new Game({ roles: { werewolf: 1, guard: 1, witch: 1, seer: 1, villager: 3 }, agents, deal, seed: 1, rules: { maxDays: 1, witchSelfSave: "never" } });
    await g.run();
    const w = agents[2]!.views.find((x) => x.req.kind === "witch_act")!;
    expect(w.req.witch).toEqual({ victim: "P3", canSave: false, canPoison: true });
  });
  test("seer learns the true team privately", async () => {
    const { agents, game } = setup(deal, { 4: (v, req) => (req.kind === "seer_check" ? { target: "P1" } : defaultMove(v, req)) });
    const r = await game.run();
    const result = r.events.find((e) => e.type === "seer_result")!;
    expect(result.data).toEqual({ target: "P1", wolf: true });
    expect(result.visibility).toEqual({ kind: "players", ids: ["P4"] });
    expect(agents.length).toBe(7);
  });
});

describe("day and death triggers", () => {
  test("illegal moves fall back to a safe default and are logged", async () => {
    const { game } = setup(["werewolf", "villager", "villager", "villager"], { 1: (v, req) => (req.kind === "wolf_kill" ? { target: "P1" } : defaultMove(v, req)) });
    const r = await game.run();
    const entry = r.brains.P1!.entries.find((e) => e.kind === "wolf_kill")!;
    expect(entry.fallback).toBe(true);
    expect(entry.error).toMatch(/illegal/);
  });
  test("voted-out hunter shoots; poisoned hunter cannot", async () => {
    const deal: RoleName[] = ["werewolf", "werewolf", "hunter", "witch", "villager", "villager", "villager", "seer"];
    const voteHunter = (v: any, req: any) => (req.kind === "vote" ? { target: req.options.includes("P3") ? "P3" : null } : req.kind === "wolf_kill" ? { target: "P5" } : defaultMove(v, req));
    const hunterShootsP1 = (v: any, req: any) => (req.kind === "hunter_shoot" ? { target: "P1" } : voteHunter(v, req));
    const fns: Record<number, any> = {};
    for (let i = 1; i <= 8; i++) fns[i] = voteHunter;
    fns[3] = hunterShootsP1;
    const r = await setup(deal, fns, { winCondition: "parity" }).game.run();
    expect(r.events.some((e) => e.type === "hunter_shot" && e.data?.target === "P1")).toBe(true);

    const poisonFns = { ...fns, 4: (v: any, req: any) => (req.kind === "witch_act" ? { action: "poison" as const, target: "P3" } : voteHunter(v, req)) };
    const r2 = await setup(deal, poisonFns, { winCondition: "parity" }).game.run();
    expect(r2.events.some((e) => e.type === "hunter_shot")).toBe(false);
  });
  test("voted-out idiot survives and loses the vote", async () => {
    const deal: RoleName[] = ["werewolf", "idiot", "villager", "villager", "villager", "seer"];
    const voteIdiot = (v: any, req: any) => (req.kind === "vote" ? { target: req.day === 1 && req.options.includes("P2") ? "P2" : null } : req.kind === "wolf_kill" ? { target: req.options.find((o: string) => o !== "P2") } : defaultMove(v, req));
    const fns: Record<number, any> = {};
    for (let i = 1; i <= 6; i++) fns[i] = voteIdiot;
    const { game } = setup(deal, fns, { maxDays: 2 });
    const r = await game.run();
    expect(r.events.some((e) => e.type === "idiot_revealed" && e.actor === "P2")).toBe(true);
    expect(r.players.find((p) => p.id === "P2")!.alive).toBe(true);
    const day2Voters = r.events.filter((e) => e.type === "vote_cast" && e.day === 2).map((e) => e.actor);
    expect(day2Voters).not.toContain("P2");
  });
  test("tie leads to a revote, second tie eliminates nobody", async () => {
    const deal: RoleName[] = ["werewolf", "villager", "villager", "villager", "seer", "villager"];
    // Night 1 wolf kills P6. Day: P1,P2 vote P3; P3,P4 vote P2; P5 abstains -> tie P2/P3 twice.
    const target: Record<string, string | null> = { P1: "P3", P2: "P3", P3: "P2", P4: "P2", P5: null };
    const fns: Record<number, any> = {};
    for (let i = 1; i <= 6; i++) {
      fns[i] = (v: any, req: any) =>
        req.kind === "wolf_kill" ? { target: "P6" } : req.kind === "vote" ? { target: req.options.includes(target[v.me.id]) ? target[v.me.id] : null } : defaultMove(v, req);
    }
    const r = await setup(deal, fns).game.run();
    expect(r.events.filter((e) => e.type === "speech" && e.data?.tie).map((e) => e.actor).sort()).toEqual(["P2", "P3"]);
    expect(r.events.filter((e) => e.type === "vote_result" && e.data?.eliminated === null).length).toBe(1);
  });
});

describe("win conditions", () => {
  test("village wins when the last wolf is voted out", async () => {
    const deal: RoleName[] = ["werewolf", "villager", "villager", "villager", "seer"];
    const fns: Record<number, any> = {};
    for (let i = 1; i <= 5; i++) fns[i] = (v: any, req: any) => (req.kind === "vote" ? { target: req.options.includes("P1") ? "P1" : null } : defaultMove(v, req));
    expect((await setup(deal, fns).game.run()).winner).toBe("village");
  });
  test("side kill: wolves win when all power roles are dead", async () => {
    // P1 wolf, P2 seer (only power role). Wolf kills seer night 1 -> side kill.
    const deal: RoleName[] = ["werewolf", "seer", "villager", "villager", "villager"];
    const fns = { 1: (v: any, req: any) => (req.kind === "wolf_kill" ? { target: "P2" } : defaultMove(v, req)) };
    expect((await setup(deal, fns, { winCondition: "side" }).game.run()).winner).toBe("wolves");
    expect((await setup(deal, fns, { winCondition: "parity" }).game.run()).winner).toBe("draw");
  });
  test("parity: wolves win when they equal the rest", async () => {
    const deal: RoleName[] = ["werewolf", "werewolf", "villager", "villager", "villager"];
    const r = await setup(deal, {}, { winCondition: "parity" }).game.run();
    expect(r.winner).toBe("wolves"); // night 1 kill leaves 2 wolves vs 2
  });
});
