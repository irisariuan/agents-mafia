// Experience memories: short lessons LLM agents write at the end of a game, kept in a JSON file
// and handed to randomly chosen agents at the start of later games.
import { randomBytes } from "node:crypto";
import { chmod, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import type { Agent, Game, GameResult } from "./engine/game.ts";
import { translator } from "./engine/i18n.ts";
import { canSee } from "./engine/log.ts";
import { channelTeam } from "./engine/roles.ts";
import { Rng } from "./engine/rng.ts";
import type { PlayerId, PlayerView, RoleName, Team, Winner } from "./engine/types.ts";
import { isCjkName } from "./engine/names.ts";
import { spentTokens, type TokenUsage } from "./providers/pricing.ts";

export const DEFAULT_MEMORY_FILE = "memories.local.json";
/** Keep the file bounded; the oldest entries go first. */
export const MAX_MEMORIES = 500;
export const MAX_LESSON_CHARS = 1200;
/** Default number of AI players who write lessons when a game ends: the winners' MVP and two more. */
export const DEFAULT_MEMORY_WRITERS = 3;
/** Stands for "every AI player" in memory-writer counts. */
export const ALL_WRITERS = 999;

/** Parse a memory-writer count: a whole number from 0, or "all". */
export function parseWriters(v: unknown, def = DEFAULT_MEMORY_WRITERS): number {
  if (v === undefined || v === null || v === "") return def;
  if (typeof v === "string" && v.trim().toLowerCase() === "all") return ALL_WRITERS;
  const x = Number(v);
  if (!Number.isInteger(x) || x < 0) throw new Error('The number of AI players who write lessons must be a whole number from 0, or "all".');
  return Math.min(x, ALL_WRITERS);
}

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
  /** Game log file the lesson came from, when known. Used to avoid writing the same lesson twice. */
  source?: string;
  /** Seat that wrote it in that game. */
  player?: PlayerId;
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
  // Longest names first; CJK names sit right next to other characters (no spaces), so they match anywhere.
  for (const p of [...players].sort((a, b) => b.name.length - a.name.length)) {
    const re = isCjkName(p.name) ? escapeRe(p.name) : `(?<![\\p{L}\\p{N}])${escapeRe(p.name)}(?![\\p{L}\\p{N}])`;
    out = out.replace(new RegExp(re, "giu"), "a player");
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
  /** Tokens and cost of the last reflect() call, if the agent tracks them. */
  reflectUsage?: TokenUsage;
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
 * Who reflects, up to `count` agents (0 = nobody, ALL_WRITERS = everyone). The first is the winners'
 * pick (an MVP: a surviving agent on the winning side if any, else any agent on that side); the rest
 * are random. A draw has no winner pick, so all picks are random.
 */
export function pickReflectors(result: GameResult, isAgent: (id: PlayerId) => boolean, rng: Rng, count = DEFAULT_MEMORY_WRITERS): { id: PlayerId; pickedAs: "winner" | "random" }[] {
  if (count <= 0) return [];
  const agents = result.players.filter((p) => isAgent(p.id));
  const picks: { id: PlayerId; pickedAs: "winner" | "random" }[] = [];
  if (result.winner !== "draw") {
    const side = agents.filter((p) => (p.side ?? p.team) === result.winner);
    const survivors = side.filter((p) => p.alive);
    const pool = survivors.length ? survivors : side;
    if (pool.length) picks.push({ id: rng.pick(pool).id, pickedAs: "winner" });
  }
  const rest = agents.filter((p) => !picks.some((x) => x.id === p.id));
  for (const p of rng.shuffle(rest).slice(0, count - picks.length)) picks.push({ id: p.id, pickedAs: "random" });
  return picks;
}

export interface Reflection {
  player: PlayerId;
  model: string;
  pickedAs: "winner" | "random";
  lesson?: string;
  error?: string;
  /** Tokens and cost of writing this lesson (counted in the game's cost). */
  usage?: TokenUsage;
}

export interface ReflectOptions {
  /** How many AI players write lessons (0 = none, ALL_WRITERS = all). */
  writers?: number;
  /** Ask exactly these seats instead of picking (they must be AI players). */
  players?: PlayerId[];
  /** Game log file name, stored with each lesson. */
  source?: string;
}

/**
 * Ask the chosen agents for their lessons and save them. Runs after the game, so nothing
 * from this game reaches any agent while it is being played.
 */
export async function collectReflections(game: Game, result: GameResult, store: MemoryStore, opts: ReflectOptions = {}): Promise<Reflection[]> {
  return reflectWith(result, store, (id) => {
    const a = game.agentOf(id);
    return canReflect(a) ? a : null;
  }, (id) => game.viewFor(id), opts);
}

/** Seats already reflected on for this game: in the log itself, or in the store under the same file. */
export function alreadyReflected(result: GameResult, store: MemoryStore, source?: string): Set<PlayerId> {
  const done = new Set<PlayerId>((result.reflections ?? []).filter((r) => r.lesson).map((r) => r.player));
  if (source) for (const m of store.list()) if (m.source === source && m.player) done.add(m.player);
  return done;
}

async function reflectWith(
  result: GameResult,
  store: MemoryStore,
  agentFor: (id: PlayerId) => (Agent & Reflective) | null,
  viewFor: (id: PlayerId) => PlayerView,
  opts: ReflectOptions,
): Promise<Reflection[]> {
  const done = alreadyReflected(result, store, opts.source);
  const eligible = (id: PlayerId) => !done.has(id) && !!agentFor(id);
  let picks: { id: PlayerId; pickedAs: "winner" | "random" }[];
  if (opts.players) {
    const bad = opts.players.filter((id) => !result.players.some((p) => p.id === id) || !agentFor(id));
    if (bad.length) throw new Error(`Not AI players this server can ask: ${bad.join(", ")}`);
    picks = [...new Set(opts.players)].filter((id) => !done.has(id)).map((id) => ({ id, pickedAs: "random" as const }));
    // Mark the MVP as the winners' pick if they were chosen by hand.
    const mvp = pickReflectors(result, eligible, new Rng(result.seed ^ 0x7f4a7c15), 1)[0];
    for (const p of picks) if (mvp?.pickedAs === "winner" && p.id === mvp.id) p.pickedAs = "winner";
  } else {
    picks = pickReflectors(result, eligible, new Rng(result.seed ^ 0x7f4a7c15), opts.writers ?? DEFAULT_MEMORY_WRITERS);
  }
  const reflections = await Promise.all(
    picks.map(async ({ id, pickedAs }): Promise<Reflection> => {
      const agent = agentFor(id)!;
      const p = result.players.find((x) => x.id === id)!;
      const won = result.winner === (p.side ?? p.team);
      try {
        const raw = await agent.reflect(viewFor(id), reflectionPrompt(won));
        const usage = spentTokens(agent.reflectUsage) ? { usage: agent.reflectUsage } : {};
        const lesson = scrubLesson(raw, result.players);
        if (!lesson) return { player: id, model: agent.label, pickedAs, error: "empty reply", ...usage };
        return { player: id, model: agent.label, pickedAs, lesson, ...usage };
      } catch (e) {
        const usage = spentTokens(agent.reflectUsage) ? { usage: agent.reflectUsage } : {};
        return { player: id, model: agent.label, pickedAs, error: e instanceof Error ? e.message : String(e), ...usage };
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
          won: result.winner === (p.side ?? p.team),
          winner: result.winner,
          pickedAs: r.pickedAs,
          language: result.rules.language,
          players: result.players.length,
          days: result.days,
          lesson: r.lesson!,
          ...(opts.source ? { source: opts.source } : {}),
          player: r.player,
        };
      }),
  );
  return reflections;
}

/**
 * Rebuild what one player knew at the end of a saved game: the events they could see (which by then
 * include every role, announced publicly at the end) and their own notebook. Nothing else.
 */
export function viewFromResult(result: GameResult, id: PlayerId): PlayerView {
  const me = result.players.find((p) => p.id === id);
  if (!me) throw new Error(`No player ${id} in this game`);
  const tr = translator(result.rules.language);
  return {
    me: { id: me.id, name: me.name, seat: me.seat, role: me.role, team: me.team, alive: me.alive },
    teammates:
      me.team === "wolves"
        ? result.players.filter((p) => p.team === "wolves" && p.id !== id && (me.role === "hidden_wolf" || p.role !== "hidden_wolf")).map((p) => p.id)
        : [],
    players: result.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, alive: p.alive, canVote: true, revealed: tr(`role_${p.role}`) })),
    rules: { ...result.rules },
    roleCounts: { ...result.roles },
    events: result.events.filter((e) => canSee(e.visibility, id, channelTeam(me.role))).map((e) => structuredClone(e)),
    private: {},
    notebook: result.brains?.[id]?.notebook ?? "",
  };
}

/** One seat of a saved game, as offered for writing lessons afterwards. */
export interface ReplaySeat {
  id: PlayerId;
  name: string;
  role: RoleName;
  team: Team;
  alive: boolean;
  model: string;
  /** Can this seat be asked now? */
  canAsk: boolean;
  /** Already wrote a lesson for this game. */
  done: boolean;
  /** Why it can't be asked, when canAsk is false: "done", "not-ai" or "no-key". */
  reason?: "done" | "not-ai" | "no-key";
}

export function replaySeats(result: GameResult, store: MemoryStore, source: string, agentFor: (label: string) => (Agent & Reflective) | null): ReplaySeat[] {
  const done = alreadyReflected(result, store, source);
  return result.players.map((p) => {
    const ai = !/^(bot|human|test)\//.test(p.agent);
    const agent = ai ? agentFor(p.agent) : null;
    const reason = done.has(p.id) ? "done" : !ai ? "not-ai" : !agent ? "no-key" : undefined;
    return { id: p.id, name: p.name, role: p.role, team: p.team, alive: p.alive, model: p.agent, canAsk: !reason, done: done.has(p.id), ...(reason ? { reason } : {}) };
  });
}

/**
 * Write lessons from a finished game's log. Each chosen seat's original model is asked, seeing only
 * what that player saw. New reflections are added to result.reflections so the log records them.
 */
export async function reflectOnReplay(
  result: GameResult,
  store: MemoryStore,
  agentFor: (label: string) => (Agent & Reflective) | null,
  opts: ReflectOptions & { source: string },
): Promise<Reflection[]> {
  if (!result?.players?.length || !Array.isArray(result.events)) throw new Error("That file is not a finished game log.");
  if (!result.events.some((e) => e.type === "game_over")) throw new Error("That game did not finish, so there is nothing to learn from yet.");
  const agents = new Map<PlayerId, (Agent & Reflective) | null>();
  for (const p of result.players) agents.set(p.id, /^(bot|human|test)\//.test(p.agent) ? null : agentFor(p.agent));
  const reflections = await reflectWith(result, store, (id) => agents.get(id) ?? null, (id) => viewFromResult(result, id), opts);
  result.reflections = [...(result.reflections ?? []), ...reflections];
  return reflections;
}
