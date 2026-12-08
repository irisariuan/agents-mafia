import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LLMAgent } from "../src/agents/llm.ts";
import { ScriptedAgent } from "../src/agents/scripted.ts";
import { AppServer } from "../src/app.ts";
import type { GameResult } from "../src/engine/game.ts";
import { Rng } from "../src/engine/rng.ts";
import { MemoryStore, assignMemories, collectReflections, pickReflectors, reflectionPrompt, scrubLesson, type Memory } from "../src/memory.ts";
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
    expect(draw).toHaveLength(2);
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

  test("game settings are checked", async () => {
    const app = new AppServer({ adminKey: "k", outDir: await tempDir() });
    const r = await call(app, "/api/admin/game", { roles: { werewolf: 1, villager: 4, seer: 1 }, humanSeats: 1, memoryAgents: -1 });
    expect(r.status).toBe(400);
  });
});
