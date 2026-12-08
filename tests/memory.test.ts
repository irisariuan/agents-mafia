import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LLMAgent } from "../src/agents/llm.ts";
import { ScriptedAgent } from "../src/agents/scripted.ts";
import { AppServer } from "../src/app.ts";
import type { GameResult } from "../src/engine/game.ts";
import { Rng } from "../src/engine/rng.ts";
import { ALL_WRITERS, MemoryStore, assignMemories, collectReflections, parseWriters, pickReflectors, reflectOnReplay, reflectionPrompt, replaySeats, scrubLesson, viewFromResult, type Memory } from "../src/memory.ts";
import type { CompletionRequest, CompletionResult, LLMProvider } from "../src/providers/types.ts";
import { buildGame } from "../src/setup.ts";

const dirs: string[] = [];
async function tempDir() {
  const d = await mkdtemp(join(tmpdir(), "werewolf-mem-"));
  dirs.push(d);
  return d;
}
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

/** Answers moves with legal JSON and lessons with a fixed note that names a player. */
class FakeProvider implements LLMProvider {
  readonly name = "fake";
  readonly type = "openai" as const;
  calls: CompletionRequest[] = [];
  async listModels() {
    return [];
  }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push(req);
    const props = req.schema.properties as Record<string, { enum?: string[] }>;
    if (props.lessons) return { text: JSON.stringify({ lessons: "- Alex (P1) bluffed well.\n- Ask P3 for a claim early." }), model: req.model };
    const out: Record<string, string | boolean> = { assessment: "hmm", notes: "note" };
    if (props.raise_hand) out.raise_hand = false;
    if (props.interrupt) out.interrupt = false;
    if (props.speech) out.speech = "I am a simple villager.";
    if (props.action) out.action = "none";
    if (props.target) out.target = props.target.enum!.find((x) => x !== "none") ?? "none";
    return { text: JSON.stringify(out), model: req.model };
  }
}

function memory(lesson: string, extra: Partial<Memory> = {}): Omit<Memory, "id" | "createdAt"> {
  return { model: "fake/m", role: "seer", team: "village", won: true, winner: "village", pickedAs: "random", language: "en", players: 6, days: 2, lesson, ...extra };
}

describe("memory store", () => {
  test("adds, persists, deletes one and clears all", async () => {
    const path = join(await tempDir(), "m.json");
    const a = await new MemoryStore(path).load();
    const [m1] = await a.add([memory("one"), memory("two")]);
    expect(a.size).toBe(2);
    const b = await new MemoryStore(path).load();
    expect(b.list().map((m) => m.lesson)).toEqual(["one", "two"]);
    expect(await b.remove(m1!.id)).toBe(true);
    expect(await b.remove("nope")).toBe(false);
    expect((await new MemoryStore(path).load()).size).toBe(1);
    expect(await b.clear()).toBe(1);
    expect((await new MemoryStore(path).load()).size).toBe(0);
  });

  test("lessons lose this game's names and seat ids", () => {
    const players = [{ id: "P1", name: "Alex" }, { id: "P3", name: "Casey" }];
    const out = scrubLesson("Alex (P1) lied. Trust Casey less. P3 claimed seer. Alexander is fine.", players);
    expect(out).not.toMatch(/Alex\b|Casey|P1|P3/);
    expect(out).toContain("Alexander");
  });

  test("the reflection prompt asks for lessons, not reasoning", () => {
    const p = reflectionPrompt(true);
    expect(p).toContain("lessons");
    expect(p.toLowerCase()).not.toContain("reasoning");
  });
});

describe("who reflects", () => {
  const players = (alive: boolean[]): GameResult["players"] =>
    alive.map((a, i) => ({ id: `P${i + 1}`, name: `N${i}`, seat: i + 1, role: i < 2 ? "werewolf" : "villager", team: i < 2 ? "wolves" : "village", alive: a, agent: "x" }));
  const result = (winner: GameResult["winner"], alive: boolean[]) => ({ winner, players: players(alive) }) as GameResult;

  test("a surviving winner plus two random agents", () => {
    for (let seed = 1; seed < 30; seed++) {
      const picks = pickReflectors(result("village", [false, false, false, true, false, false]), () => true, new Rng(seed));
      expect(picks).toHaveLength(3);
      expect(picks[0]).toEqual({ id: "P4", pickedAs: "winner" });
      expect(new Set(picks.map((p) => p.id)).size).toBe(3);
    }
  });

  test("only agents are picked; a draw has no winner pick", () => {
    const isAgent = (id: string) => id !== "P4";
    const picks = pickReflectors(result("village", [true, true, true, true, true, true]), isAgent, new Rng(5));
    expect(picks.map((p) => p.id)).not.toContain("P4");
    const draw = pickReflectors(result("draw", [true, true, true, true, true, true]), () => true, new Rng(5));
    expect(draw.every((p) => p.pickedAs === "random")).toBe(true);
    expect(draw).toHaveLength(3);
  });

  test("the count goes from nobody to everyone, MVP first", () => {
    const r = result("wolves", [true, false, true, true, true, true]);
    expect(pickReflectors(r, () => true, new Rng(1), 0)).toEqual([]);
    expect(pickReflectors(r, () => true, new Rng(1), 1)).toEqual([{ id: "P1", pickedAs: "winner" }]);
    const all = pickReflectors(r, () => true, new Rng(1), ALL_WRITERS);
    expect(all).toHaveLength(6);
    expect(all[0]).toEqual({ id: "P1", pickedAs: "winner" });
    expect(new Set(all.map((p) => p.id)).size).toBe(6);
    expect(parseWriters("all")).toBe(ALL_WRITERS);
    expect(parseWriters(undefined)).toBe(3);
    expect(parseWriters("0")).toBe(0);
    expect(() => parseWriters("-1")).toThrow();
  });
});

describe("lessons from a finished game", () => {
  async function savedGame(seed: number) {
    const live = new FakeProvider();
    const { game } = buildGame({ preset: "6", defaultModel: "openai/x" }, { seed });
    for (const p of game.result().players) {
      const a = game.agentOf(p.id);
      if (a instanceof LLMAgent) (a as any).opts.provider = live;
    }
    // A JSON round trip, as if read back from games/.
    return JSON.parse(JSON.stringify(await game.run())) as GameResult;
  }
  const fakeAgents = (provider: FakeProvider) => (label: string) => (label.startsWith("openai/") ? new LLMAgent({ provider, model: "x" }) : null);

  test("a player's rebuilt view has only what they could see, plus their notebook", async () => {
    const r = await savedGame(11);
    const villager = r.players.find((p) => p.team === "village")!;
    const v = viewFromResult(r, villager.id);
    expect(v.events.some((e) => e.visibility.kind === "team")).toBe(false);
    expect(v.events.every((e) => e.visibility.kind === "public" || (e.visibility.kind === "players" && e.visibility.ids.includes(villager.id)))).toBe(true);
    expect(v.notebook).toBe(r.brains[villager.id]!.notebook);
    expect(v.teammates).toEqual([]);
    const wolf = r.players.find((p) => p.team === "wolves")!;
    expect(viewFromResult(r, wolf.id).events.some((e) => e.visibility.kind === "team")).toBe(true);
  });

  test("asks the original model, records the lessons and never asks a seat twice", async () => {
    const r = await savedGame(12);
    const provider = new FakeProvider();
    const store = new MemoryStore(null);
    const first = await reflectOnReplay(r, store, fakeAgents(provider), { source: "g.json", writers: 2 });
    expect(first).toHaveLength(2);
    expect(provider.calls).toHaveLength(2);
    expect(r.reflections).toHaveLength(2);
    for (const m of store.list()) {
      expect(m.source).toBe("g.json");
      expect(m.lesson).not.toMatch(/\bP\d\b/);
    }
    // Village players' prompts never show the wolves' channel.
    const wolfOnly = r.events.filter((e) => e.visibility.kind === "team" && e.type === "wolf_chat").map((e) => e.text);
    for (const [i, c] of provider.calls.entries()) {
      const seat = r.players.find((p) => p.id === first[i]!.player)!;
      if (seat.team === "village") for (const w of wolfOnly) expect(c.user).not.toContain(w);
      expect(c.system.toLowerCase()).not.toContain("reasoning");
    }
    const rest = await reflectOnReplay(r, store, fakeAgents(provider), { source: "g.json", writers: ALL_WRITERS });
    expect(rest.map((x) => x.player).some((id) => first.some((f) => f.player === id))).toBe(false);
    expect(first.length + rest.length).toBe(r.players.length);
    expect(await reflectOnReplay(r, store, fakeAgents(provider), { source: "g.json", writers: ALL_WRITERS })).toEqual([]);
    // The store alone also stops repeats, e.g. if the log wasn't rewritten.
    const fresh = JSON.parse(JSON.stringify({ ...r, reflections: undefined }));
    expect(await reflectOnReplay(fresh, store, fakeAgents(provider), { source: "g.json", writers: ALL_WRITERS })).toEqual([]);
    const seats = replaySeats(fresh, store, "g.json", fakeAgents(provider));
    expect(seats.every((s) => s.done && !s.canAsk && s.reason === "done")).toBe(true);
  });

  test("specific seats can be chosen; bots and unfinished games are refused", async () => {
    const r = await savedGame(13);
    const provider = new FakeProvider();
    const store = new MemoryStore(null);
    const out = await reflectOnReplay(r, store, fakeAgents(provider), { source: "h.json", players: ["P2"] });
    expect(out.map((x) => x.player)).toEqual(["P2"]);
    await expect(reflectOnReplay(r, store, () => null, { source: "h.json", players: ["P3"] })).rejects.toThrow(/Not AI players/);
    const unfinished = { ...r, events: r.events.filter((e) => e.type !== "game_over") };
    await expect(reflectOnReplay(unfinished, store, fakeAgents(provider), { source: "u.json" })).rejects.toThrow(/did not finish/);
  });
});

describe("memories in games", () => {
  const pool = [memory("Claim early as seer."), memory("Watch quiet voters."), memory("Wolves should split votes.")].map((m, i) => ({ ...m, id: `m${i}`, createdAt: "" }));

  test("only the chosen AI players get memories, in their system prompt only", async () => {
    const provider = new FakeProvider();
    const { game } = buildGame({ preset: "6", players: [{ bot: true }], defaultModel: "openai/x" }, { seed: 4, memories: { pool, settings: { agents: 2, each: 2 } } });
    // Swap in fake providers so no network is used.
    const llm: LLMAgent[] = [];
    for (const p of game.result().players) {
      const a = game.agentOf(p.id);
      if (a instanceof LLMAgent) {
        (a as any).opts.provider = provider;
        llm.push(a);
      }
    }
    const withMem = llm.filter((a) => a.memories.length);
    expect(withMem).toHaveLength(2);
    for (const a of withMem) expect(a.memories).toHaveLength(2);
    const r = await game.run();
    expect(Object.keys(r.memoriesGiven ?? {})).toHaveLength(2);
    for (const list of Object.values(r.memoriesGiven!)) expect(list).toHaveLength(2);
    const lessons = pool.map((m) => m.lesson);
    for (const c of provider.calls) {
      expect(lessons.some((l) => c.user.includes(l))).toBe(false);
      if (lessons.some((l) => c.system.includes(l))) expect(c.system).toContain("Lessons from your past games");
    }
    expect(provider.calls.filter((c) => lessons.some((l) => c.system.includes(l))).length).toBeGreaterThan(0);
  });

  test("bots never get memories", () => {
    const agents = [new ScriptedAgent(1), new ScriptedAgent(2)];
    expect(assignMemories(agents, pool, { agents: 2, each: 1 }, 1).size).toBe(0);
  });

  test("lessons are collected after the game and saved without names", async () => {
    const provider = new FakeProvider();
    const { game } = buildGame({ preset: "6", defaultModel: "openai/x" }, { seed: 9 });
    for (const p of game.result().players) {
      const a = game.agentOf(p.id);
      if (a instanceof LLMAgent) (a as any).opts.provider = provider;
    }
    const result = await game.run();
    const before = provider.calls.length;
    const store = new MemoryStore(null);
    const refl = await collectReflections(game, result, store);
    expect(provider.calls.length - before).toBe(refl.length);
    expect(refl.length).toBe(result.winner === "draw" ? 2 : 3);
    expect(store.size).toBe(refl.length);
    for (const m of store.list()) {
      expect(m.lesson).not.toMatch(/\bP\d\b|Alex \(/);
      expect(m.won).toBe(result.winner === m.team);
    }
    const last = provider.calls.at(-1)!;
    expect(last.user).toContain("lessons");
  });
});

describe("web app memories", () => {
  async function call(app: AppServer, path: string, body?: unknown) {
    const headers = { "content-type": "application/json", "x-admin-key": "k" };
    const res = await app.handle(new Request(`http://x${path}`, body ? { method: "POST", body: JSON.stringify(body), headers } : { headers }));
    return { status: res.status, data: (await res.json()) as any };
  }

  test("list, delete and clear", async () => {
    const app = new AppServer({ adminKey: "k", outDir: await tempDir(), memoryPath: join(await tempDir(), "m.json") });
    await app.load();
    const [m] = await app.memories.add([memory("a"), memory("b"), memory("c")]);
    expect((await call(app, "/api/admin/options")).data.memoryCount).toBe(3);
    expect((await call(app, "/api/admin/memories")).data.memories).toHaveLength(3);
    expect((await call(app, "/api/admin/memories/delete", { id: m!.id })).status).toBe(200);
    expect((await call(app, "/api/admin/memories/delete", { id: m!.id })).status).toBe(404);
    expect((await call(app, "/api/admin/memories/clear", {})).data.deleted).toBe(2);
    expect((await call(app, "/api/admin/memories")).data.memories).toHaveLength(0);
  });

  test("seats of a saved game, and bad requests to write lessons from it", async () => {
    const out = await tempDir();
    const { game } = buildGame({ preset: "6" }, { seed: 3, bots: true });
    await Bun.write(join(out, "game-x.json"), JSON.stringify(await game.run()));
    const app = new AppServer({ adminKey: "k", outDir: out });
    const seats = (await call(app, "/api/admin/memories/seats?file=game-x.json")).data;
    expect(seats.seats).toHaveLength(6);
    expect(seats.seats.every((s: any) => s.reason === "not-ai" && !s.canAsk)).toBe(true);
    expect((await call(app, "/api/admin/memories/seats?file=../x.json")).status).toBe(400);
    expect((await call(app, "/api/admin/memories/extract", { file: "nope.json" })).status).toBe(404);
    expect((await call(app, "/api/admin/memories/extract", { file: "game-x.json", players: ["P1"] })).status).toBe(400);
    const none = await call(app, "/api/admin/memories/extract", { file: "game-x.json", memoryWriters: "all" });
    expect(none.data.reflections).toEqual([]);
    expect((await call(app, "/api/admin/game", { roles: { werewolf: 1, villager: 4, seer: 1 }, humanSeats: 1, memoryWriters: "x" })).status).toBe(400);
  });

  test("game settings are checked", async () => {
    const app = new AppServer({ adminKey: "k", outDir: await tempDir() });
    const r = await call(app, "/api/admin/game", { roles: { werewolf: 1, villager: 4, seer: 1 }, humanSeats: 1, memoryAgents: -1 });
    expect(r.status).toBe(400);
  });

  test("memory counts are bounded by seats with a model and by saved memories", async () => {
    const app = new AppServer({ adminKey: "k", outDir: await tempDir(), memoryPath: join(await tempDir(), "m.json") });
    await app.load();
    await app.memories.add([memory("a"), memory("b")]);
    const r = await call(app, "/api/admin/game", { roles: { werewolf: 1, villager: 4, seer: 1 }, humanSeats: 1, memoryAgents: 99, memoriesEach: 99 });
    expect(r.status).toBe(200);
    const room = (app as any).rooms.list()[0];
    // Every AI seat is a bot, so nobody can hold memories; each is capped at the 2 saved.
    expect(room.opts.memory.settings).toEqual({ agents: 0, each: 2 });
  });
});
