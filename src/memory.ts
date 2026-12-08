// Experience memories: short lessons LLM agents write at the end of a game, kept in a JSON file
// and handed to randomly chosen agents at the start of later games.
import { randomBytes } from "node:crypto";
import { chmod, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import type { Agent, Game, GameResult } from "./engine/game.ts";
import { Rng } from "./engine/rng.ts";
import type { PlayerId, RoleName, Team, Winner } from "./engine/types.ts";

export const DEFAULT_MEMORY_FILE = "memories.local.json";
/** Keep the file bounded; the oldest entries go first. */
export const MAX_MEMORIES = 500;
export const MAX_LESSON_CHARS = 1200;

export interface Memory {
  id: string;
  createdAt: string;
  /** provider/model that wrote it. */
  model: string;
  role: RoleName;
  team: Team;
  /** Did the writer's team win? */
  won: boolean;
  winner: Winner;
  /** Why this agent was asked: the winners' pick or a random pick. */
  pickedAs: "winner" | "random";
  language: string;
  players: number;
  days: number;
  lesson: string;
}

/** What a reflecting agent is asked for. Lessons and notes, never a replay of its thinking. */
export function reflectionPrompt(won: boolean): string {
  return [
    `The game is over and your team ${won ? "won" : "lost"}. All roles are now revealed in the log.`,
    "Write a short note to your future self with lessons for the next game of Werewolf: what worked, what did not, and tips you would follow next time.",
    "Future games have different players, seats and roles, so write general lessons. Do not name players or seats from this game.",
    "Keep it under 120 words, as a few short bullet points.",
  ].join("\n");
}

/** A memory as it appears in an agent's prompt. */
export function memoryLine(m: Memory): string {
  return `- (${m.role}, ${m.won ? "won" : "lost"}) ${m.lesson.replace(/\s*\n\s*/g, " ")}`;
}

/** Remove names and seat ids from this game so a lesson can't point at players in a later one. */
export function scrubLesson(text: string, players: { id: PlayerId; name: string }[]): string {
  let out = text;
  for (const p of players) {
    out = out.replace(new RegExp(`${escapeRe(p.name)}\\s*\\(${escapeRe(p.id)}\\)`, "gi"), "a player");
  }
  out = out.replace(/\(?\bP\d{1,2}\b\)?/g, "a player");
  for (const p of players) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(p.name)}(?![\\p{L}\\p{N}])`, "giu"), "a player");
  }
  return out.trim().slice(0, MAX_LESSON_CHARS);
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class MemoryStore {
  private items: Memory[] = [];
  private loaded = false;
  private writing: Promise<void> = Promise.resolve();

  /** path null keeps memories in this process only (tests). */
  constructor(readonly path: string | null = DEFAULT_MEMORY_FILE) {}

  async load(): Promise<this> {
    if (this.loaded) return this;
    this.loaded = true;
    if (!this.path) return this;
    const f = Bun.file(this.path);
    if (!(await f.exists())) return this;
    try {
      const data = (await f.json()) as { memories?: Memory[] };
      this.items = (data.memories ?? []).filter((m) => m && typeof m.lesson === "string" && typeof m.id === "string");
    } catch (e) {
      throw new Error(`Could not read memories from ${this.path}: ${e instanceof Error ? e.message : e}`);
    }
    return this;
  }

  /** Read the file again, for changes other processes made (game workers, the admin app). */
  async reload(): Promise<this> {
    if (!this.path) return this;
    await this.writing;
    this.loaded = false;
    this.items = [];
    return this.load();
  }

  list(): Memory[] {
    return [...this.items];
  }

  get size(): number {
    return this.items.length;
  }

  async add(entries: Omit<Memory, "id" | "createdAt">[]): Promise<Memory[]> {
    const now = new Date().toISOString();
    const added = entries.map((e) => ({ id: randomBytes(6).toString("hex"), createdAt: now, ...e }));
    this.items.push(...added);
    if (this.items.length > MAX_MEMORIES) this.items = this.items.slice(-MAX_MEMORIES);
    await this.save();
    return added;
  }

  async remove(id: string): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter((m) => m.id !== id);
    if (this.items.length === before) return false;
    await this.save();
    return true;
  }

  async clear(): Promise<number> {
    const n = this.items.length;
    this.items = [];
    await this.save();
    return n;
  }

  /** Pick up to `count` distinct memories at random. */
  sample(count: number, rng: Rng): Memory[] {
    return rng.shuffle(this.items).slice(0, Math.max(0, count));
  }

  private save(): Promise<void> {
    const path = this.path;
    if (!path) return Promise.resolve();
    const body = JSON.stringify({ memories: this.items }, null, 2);
    // Serialize writes and replace the file atomically.
    this.writing = this.writing.then(async () => {
      await mkdir(dirname(path), { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      await Bun.write(tmp, body);
      await rename(tmp, path);
      await chmod(path, 0o600).catch(() => {});
    });
    return this.writing;
  }
}

/** Settings for handing memories out at the start of a game. */
export interface MemorySettings {
  /** How many AI players get memories (chosen at random). 0 turns it off. */
  agents: number;
  /** How many memories each of them gets. */
  each: number;
}

export const DEFAULT_MEMORIES_EACH = 3;

/** An agent that can write a lesson at the end of a game. LLM agents can; bots and people can't. */
export interface Reflective {
  reflect(view: ReturnType<Game["viewFor"]>, prompt: string): Promise<string>;
}

export function canReflect(a: Agent): a is Agent & Reflective {
  return typeof (a as Partial<Reflective>).reflect === "function";
}

/**
 * Choose which seats get memories and which memories they get. Only agents that can use them
 * (LLM agents) are eligible. Returns seat index -> memories.
 */
export function assignMemories(agents: Agent[], pool: Memory[], settings: MemorySettings, seed: number): Map<number, Memory[]> {
  const out = new Map<number, Memory[]>();
  if (!pool.length || settings.agents <= 0 || settings.each <= 0) return out;
  const rng = new Rng(seed ^ 0x3c6ef372);
  const eligible = agents.map((a, i) => (canReflect(a) ? i : -1)).filter((i) => i >= 0);
  const chosen = rng.shuffle(eligible).slice(0, settings.agents);
  for (const i of chosen) out.set(i, rng.shuffle(pool).slice(0, settings.each));
  return out;
}

/**
 * Who reflects: the winners' pick (an MVP: a surviving agent on the winning side if any, else any
 * agent on that side) plus two random agents from the rest. A draw has no winner pick.
 */
export function pickReflectors(result: GameResult, isAgent: (id: PlayerId) => boolean, rng: Rng, randomCount = 2): { id: PlayerId; pickedAs: "winner" | "random" }[] {
  const agents = result.players.filter((p) => isAgent(p.id));
  const picks: { id: PlayerId; pickedAs: "winner" | "random" }[] = [];
  if (result.winner !== "draw") {
    const side = agents.filter((p) => p.team === result.winner);
    const survivors = side.filter((p) => p.alive);
    const pool = survivors.length ? survivors : side;
    if (pool.length) picks.push({ id: rng.pick(pool).id, pickedAs: "winner" });
  }
  const rest = agents.filter((p) => !picks.some((x) => x.id === p.id));
  for (const p of rng.shuffle(rest).slice(0, randomCount)) picks.push({ id: p.id, pickedAs: "random" });
  return picks;
}

export interface Reflection {
  player: PlayerId;
  model: string;
  pickedAs: "winner" | "random";
  lesson?: string;
  error?: string;
}

/**
 * Ask the chosen agents for their lessons and save them. Runs after the game, so nothing
 * from this game reaches any agent while it is being played.
 */
export async function collectReflections(game: Game, result: GameResult, store: MemoryStore): Promise<Reflection[]> {
  const rng = new Rng(result.seed ^ 0x7f4a7c15);
  const picks = pickReflectors(result, (id) => canReflect(game.agentOf(id)), rng);
  const reflections = await Promise.all(
    picks.map(async ({ id, pickedAs }): Promise<Reflection> => {
      const agent = game.agentOf(id) as Agent & Reflective;
      const p = result.players.find((x) => x.id === id)!;
      const won = result.winner === p.team;
      try {
        const raw = await agent.reflect(game.viewFor(id), reflectionPrompt(won));
        const lesson = scrubLesson(raw, result.players);
        if (!lesson) return { player: id, model: agent.label, pickedAs, error: "empty reply" };
        return { player: id, model: agent.label, pickedAs, lesson };
      } catch (e) {
        return { player: id, model: agent.label, pickedAs, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  await store.add(
    reflections
      .filter((r) => r.lesson)
      .map((r) => {
        const p = result.players.find((x) => x.id === r.player)!;
        return {
          model: r.model,
          role: p.role,
          team: p.team,
          won: result.winner === p.team,
          winner: result.winner,
          pickedAs: r.pickedAs,
          language: result.rules.language,
          players: result.players.length,
          days: result.days,
          lesson: r.lesson!,
        };
      }),
  );
  return reflections;
}
