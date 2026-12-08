// Turns a config file plus CLI overrides into a ready-to-run Game.
import { type RetryPolicy, LLMAgent } from "./agents/llm.ts";
import { ScriptedAgent } from "./agents/scripted.ts";
import { DEFAULT_PRESET, PRESETS, mergeRoleCounts, presetForPlayerCount, totalPlayers, validateSetup } from "./engine/config.ts";
import { Game, type Agent } from "./engine/game.ts";
import { pickNames } from "./engine/names.ts";
import { Rng } from "./engine/rng.ts";
import type { RoleCounts, Rules } from "./engine/types.ts";
import { assignMemories, memoryLine, type Memory, type MemorySettings } from "./memory.ts";
import { DEFAULT_PROVIDERS, ProviderRegistry, parseModelRef } from "./providers/registry.ts";
import type { Effort, ProviderConfig } from "./providers/types.ts";

export interface PlayerConfig {
  /** "provider/model", e.g. "anthropic/claude-opus-5-5" or "ollama/llama3.3". */
  model?: string;
  /** Use the scripted bot instead of an LLM. */
  bot?: boolean;
  name?: string;
  effort?: Effort;
  maxTokens?: number;
  /** Show the API's own thinking summary in this seat's brain log. Off by default. */
  showThinking?: boolean;
  /** Fast output mode, for models that take it (Claude Opus 5.5 and Fable 5.2, some OpenAI models). Costs more per token. */
  fast?: boolean;
  /** Speaking style (personality) for this AI player. Empty or missing: a random pick from the preset list. */
  personality?: string;
}

/** One model in a model pool, with how many AI seats it fills. */
export interface PoolEntry {
  /** "provider/model", or "bot" for the scripted bot. */
  model: string;
  count: number;
  effort?: Effort;
  /** Fast output mode, where the model takes it. */
  fast?: boolean;
  showThinking?: boolean;
  maxTokens?: number;
}

export interface GameConfig {
  /** Start from a preset ("6", "8", "9", "10", "12"). */
  preset?: string;
  /** Role counts. Merged over the preset; set a role to 0 to remove it. */
  roles?: RoleCounts;
  rules?: Partial<Rules>;
  /** Shorthand for rules.language. */
  language?: string;
  providers?: Record<string, ProviderConfig>;
  /** Model for seats with no model of their own. */
  defaultModel?: string;
  /** Seats in order. Missing seats use defaultModel (or a bot). */
  players?: PlayerConfig[];
  /**
   * Fill the AI seats from a pool instead: each model sits in as many seats as its count, shuffled
   * across the AI seats at game start. Names and personalities in players still go to AI players in order.
   */
  modelPool?: PoolEntry[];
  /** Automatic retries for failed model requests (network, timeout, 429, 5xx). */
  retry?: Partial<RetryPolicy>;
  /** Default showThinking for every AI seat (a seat's own setting wins). */
  showThinking?: boolean;
  /** Default fast mode for every AI seat (a seat's own setting wins). */
  fast?: boolean;
  /** Shuffle which model sits in which seat. Default true. */
  shuffleSeats?: boolean;
  seed?: number;
}

export interface Overrides {
  preset?: string;
  players?: number;
  roles?: RoleCounts;
  language?: string;
  models?: string[];
  /** Model pool for the AI seats (wins over the config's). null turns a config's pool off. */
  modelPool?: PoolEntry[] | null;
  bots?: boolean;
  /** Show the API's own thinking summary for every AI seat. */
  showThinking?: boolean;
  /** Fast output mode for every AI seat, where the model takes it. */
  fast?: boolean;
  /** Automatic retries for failed model requests; merged over the config's. */
  retry?: Partial<RetryPolicy>;
  seed?: number;
  rules?: Partial<Rules>;
  /** Seats taken by people (or any custom agent). They get random seats; the rest are filled as usual. */
  humans?: { agent: Agent; name: string; seat?: number | null }[];
  /** Saved memories to draw from, and how many AI players get how many. */
  memories?: { pool: Memory[]; settings: MemorySettings };
  /** Personality per AI player, in the order of the AI seat configs ("" or missing: keep the seat's own, else random). */
  personalities?: (string | null | undefined)[];
  /** Personality presets that random picks come from. Defaults to the built-in list. */
  personalityPool?: string[];
}

export function resolveRoles(config: GameConfig, o: Overrides): { roles: RoleCounts; rules: Partial<Rules> } {
  let presetKey = o.preset ?? config.preset;
  if (!presetKey && o.players) {
    if (!presetForPlayerCount(o.players) && !o.roles && !config.roles) {
      throw new Error(`No preset for ${o.players} players. Presets: ${Object.keys(PRESETS).join(", ")}. Use --roles to set counts.`);
    }
    presetKey = presetForPlayerCount(o.players) ? String(o.players) : undefined;
  }
  if (!presetKey && !config.roles && !o.roles) presetKey = DEFAULT_PRESET;
  const preset = presetKey ? PRESETS[presetKey] : undefined;
  if (presetKey && !preset) throw new Error(`Unknown preset "${presetKey}". Presets: ${Object.keys(PRESETS).join(", ")}`);
  let roles: RoleCounts = { ...(preset?.roles ?? {}) };
  if (config.roles) roles = mergeRoleCounts(roles, config.roles);
  if (o.roles) roles = mergeRoleCounts(roles, o.roles);
  const errors = validateSetup(roles);
  if (errors.length) throw new Error(`Invalid role setup: ${errors.join("; ")}`);
  if (o.players && totalPlayers(roles) !== o.players) {
    throw new Error(`Role counts add up to ${totalPlayers(roles)} players, but --players is ${o.players}`);
  }
  const rules: Partial<Rules> = { ...(preset?.rules ?? {}), ...(config.rules ?? {}), ...(o.rules ?? {}) };
  const language = o.language ?? config.language;
  if (language) rules.language = language;
  return { roles, rules };
}

export async function loadConfig(path?: string): Promise<GameConfig> {
  if (!path) return {};
  const file = Bun.file(path);
  if (!(await file.exists())) throw new Error(`Config file not found: ${path}`);
  return (await file.json()) as GameConfig;
}

export function makeRegistry(config: GameConfig): ProviderRegistry {
  return new ProviderRegistry({ ...DEFAULT_PROVIDERS, ...(config.providers ?? {}) });
}

export function buildGame(config: GameConfig, o: Overrides = {}): { game: Game; registry: ProviderRegistry; seats: string[] } {
  const { roles, rules } = resolveRoles(config, o);
  const n = totalPlayers(roles);
  const registry = makeRegistry(config);
  const seed = o.seed ?? config.seed ?? Math.floor(Math.random() * 2 ** 31);

  const humans = o.humans ?? [];
  if (humans.length > n) throw new Error(`${humans.length} people joined but the game has only ${n} seats`);
  // Agent seats: explicit players, then --model flags cycled, then the default model.
  // When people join, the configured players describe only the seats that are not theirs.
  const agentCount = n - humans.length;
  let seatConfigs: PlayerConfig[] = [...(config.players ?? [])].slice(0, agentCount);
  const cliModels = o.models ?? [];
  const pool = activePool(config, o);
  if (cliModels.length) seatConfigs = Array.from({ length: agentCount }, (_, i) => ({ model: cliModels[i % cliModels.length] }));
  else if (pool.length) {
    // Names and personalities set for AI players stay with them; the models come from the pool.
    const own = config.players ?? [];
    seatConfigs = poolSeats(pool, agentCount, seed).map((p, i) => ({ ...p, ...(own[i]?.name ? { name: own[i]!.name } : {}), ...(own[i]?.personality ? { personality: own[i]!.personality } : {}) }));
  }
  const fallbackModel = config.defaultModel;
  while (seatConfigs.length < agentCount) seatConfigs.push(fallbackModel && !o.bots ? { model: fallbackModel } : { bot: true });
  if (o.bots) seatConfigs = seatConfigs.map((p) => ({ bot: true, ...(p.name ? { name: p.name } : {}), ...(p.personality ? { personality: p.personality } : {}) }));
  // Personalities chosen for this game go with the AI player (and its model) wherever it ends up sitting.
  seatConfigs = seatConfigs.map((p, i) => {
    const pick = o.personalities?.[i];
    return typeof pick === "string" && pick.trim() ? { ...p, personality: pick } : p;
  });

  if (config.shuffleSeats !== false) {
    // Deterministic shuffle from the seed so replays match.
    let s = seed ^ 0x9e3779b9;
    const rand = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0) >>> 0) / 4294967296;
    for (let i = seatConfigs.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [seatConfigs[i], seatConfigs[j]] = [seatConfigs[j]!, seatConfigs[i]!];
    }
  }

  // Put people in random seats (from the seed); agent seats fill the rest in order.
  const humanAt = new Map<number, { agent: Agent; name: string; seat?: number | null }>();
  if (humans.length) {
    const seatOrder = Array.from({ length: n }, (_, i) => i);
    let s = seed ^ 0x51ed270b;
    const rand = () => ((s = (Math.imul(s ^ (s >>> 13), 0x5bd1e995) + 0x6d2b79f5) | 0) >>> 0) / 4294967296;
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [seatOrder[i], seatOrder[j]] = [seatOrder[j]!, seatOrder[i]!];
    }
    // Seats people claimed in the lobby are theirs; everyone else gets a random free seat.
    const claimed = new Set<number>();
    for (const h of humans) {
      if (h.seat == null) continue;
      if (!Number.isInteger(h.seat) || h.seat < 0 || h.seat >= n || claimed.has(h.seat)) throw new Error(`Seat ${h.seat + 1} cannot be claimed`);
      claimed.add(h.seat);
      humanAt.set(h.seat, h);
    }
    const free = seatOrder.filter((i) => !claimed.has(i));
    humans.filter((h) => h.seat == null).forEach((h, k) => humanAt.set(free[k]!, h));
  }
  const allSeats: (PlayerConfig | { agent: Agent; name: string; seat?: number | null })[] = [];
  let next = 0;
  for (let i = 0; i < n; i++) allSeats.push(humanAt.get(i) ?? seatConfigs[next++]!);

  const agents: Agent[] = allSeats.map((p, i) => {
    if ("agent" in p) return p.agent;
    if (p.bot || !p.model) return new ScriptedAgent(seed + i + 1);
    const { provider, model } = parseModelRef(p.model);
    const showThinking = p.showThinking ?? o.showThinking ?? config.showThinking ?? false;
    const retry = { ...config.retry, ...o.retry };
    const fast = p.fast ?? o.fast ?? config.fast ?? false;
    return new LLMAgent({ provider: registry.get(provider), model, effort: p.effort, fast, maxTokens: p.maxTokens, showThinking, retry });
  });
  // Seats with a name of their own (a person's, or one set in the config) keep it; the rest draw from the
  // game's name list (playerNames rule), skipping names already at the table.
  let names: string[] | undefined;
  const given = allSeats.map((p) => p.name?.trim() || undefined);
  if (given.some(Boolean)) {
    const taken = new Set(given.filter(Boolean).map((x) => x!.toLowerCase()));
    const pool = pickNames(rules.playerNames, rules.language, new Rng(seed ^ 0x2b1f3c5d)).filter((x) => !taken.has(x.toLowerCase()));
    let k = 0;
    names = given.map((x, i) => x ?? pool[k++] ?? `Player${i + 1}`);
  }
  const memories = o.memories ? assignMemories(agents, o.memories.pool, o.memories.settings, seed) : new Map<number, Memory[]>();
  for (const [i, list] of memories) {
    const a = agents[i];
    if (a instanceof LLMAgent) a.memories = list.map(memoryLine);
  }
  // People bring their own way of talking; AI seats get theirs, or a random preset.
  const styles = allSeats.map((p) => ("agent" in p ? null : p.personality?.trim() || undefined));
  const game = new Game({ roles, rules, agents, names, seed, memories, styles, ...(o.personalityPool?.length ? { stylePool: o.personalityPool } : {}) });
  return { game, registry, seats: agents.map((a) => a.label) };
}

/**
 * An LLM agent for a seat label from a saved game ("provider/model"), to ask it for lessons afterwards.
 * Null when the provider isn't configured here or has no key.
 */
export function agentFromLabel(registry: ProviderRegistry, label: string): LLMAgent | null {
  let ref: { provider: string; model: string };
  try {
    ref = parseModelRef(label);
  } catch {
    return null;
  }
  if (!registry.configs[ref.provider] || !registry.hasCredentials(ref.provider)) return null;
  return new LLMAgent({ provider: registry.get(ref.provider), model: ref.model });
}

/** "bot" is the scripted bot: free, no API key. */
export const STAND_IN_BOT = "bot";

/** Models an AI stand-in can use in a game from this config: the AI seats' models, most used first, then the bot. */
export function standInModels(config: GameConfig, o: Overrides = {}): string[] {
  if (o.bots) return [STAND_IN_BOT];
  const counts = new Map<string, number>();
  const add = (m?: string) => {
    if (m && m !== STAND_IN_BOT) counts.set(m, (counts.get(m) ?? 0) + 1);
  };
  for (const m of o.models ?? []) add(m);
  for (const e of activePool(config, o)) for (let k = 0; k < e.count; k++) add(e.model);
  for (const p of config.players ?? []) if (!p.bot) add(p.model);
  add(config.defaultModel);
  return [...[...counts].sort((a, b) => b[1] - a[1]).map(([m]) => m), STAND_IN_BOT];
}

/**
 * An AI to play a person's seat while they are away. Same settings as the game's other AI seats
 * (retries, thinking display); its prompts are the normal agent prompts, built from the seat's own view.
 */
export function standInAgent(config: GameConfig, o: Overrides, model: string, seed: number): Agent {
  if (model === STAND_IN_BOT) return new ScriptedAgent(seed);
  const registry = makeRegistry(config);
  let ref: { provider: string; model: string };
  try {
    ref = parseModelRef(model);
  } catch {
    return new ScriptedAgent(seed);
  }
  const { provider, model: id } = ref;
  // No key for that provider here: the scripted bot keeps the seat playing rather than failing every move.
  if (!registry.configs[provider] || !registry.hasCredentials(provider)) return new ScriptedAgent(seed);
  const p: PlayerConfig | undefined = activePool(config, o).find((x) => x.model === model) ?? (config.players ?? []).find((x) => x.model === model);
  const showThinking = p?.showThinking ?? o.showThinking ?? config.showThinking ?? false;
  return new LLMAgent({ provider: registry.get(provider), model: id, effort: p?.effort, fast: p?.fast ?? o.fast ?? config.fast ?? false, maxTokens: p?.maxTokens, showThinking, retry: { ...config.retry, ...o.retry } });
}

// ---------- model pool ----------

/** The pool in use: the overrides' (null turns it off), else the config's. Entries with no seats are left out. */
export function activePool(config: GameConfig, o: Overrides = {}): PoolEntry[] {
  if (o.bots) return [];
  const pool = o.modelPool === undefined ? config.modelPool : o.modelPool;
  return (pool ?? []).filter((e) => e && typeof e.model === "string" && e.model.trim() && Number.isInteger(e.count) && e.count > 0);
}

export function poolTotal(pool: readonly { count: number }[] | null | undefined): number {
  return (pool ?? []).reduce((a, e) => a + (Number.isInteger(e.count) && e.count > 0 ? e.count : 0), 0);
}

function poolSeat(e: PoolEntry): PlayerConfig {
  if (e.model.trim() === STAND_IN_BOT) return { bot: true };
  return {
    model: e.model.trim(),
    ...(e.effort ? { effort: e.effort } : {}),
    ...(e.fast ? { fast: true } : {}),
    ...(e.showThinking ? { showThinking: true } : {}),
    ...(e.maxTokens ? { maxTokens: e.maxTokens } : {}),
  };
}

/**
 * Seat configs for `count` AI seats from a pool, shuffled from the seed (so replays match). Each model
 * fills as many seats as its count. With fewer seats than the pool, a random part of the pool plays;
 * with more (seats for people left empty, or a room with a bigger table), the extra seats draw models
 * at random, weighted by their counts.
 */
export function poolSeats(pool: PoolEntry[], count: number, seed: number): PlayerConfig[] {
  const live = pool.filter((e) => Number.isInteger(e.count) && e.count > 0);
  if (!live.length || count <= 0) return [];
  const rng = new Rng(seed ^ 0x7f4a7c15);
  const bag = live.flatMap((e) => Array.from({ length: e.count }, () => e));
  for (let i = bag.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [bag[i], bag[j]] = [bag[j]!, bag[i]!];
  }
  const picked = bag.slice(0, count);
  const total = bag.length;
  while (picked.length < count) picked.push(bag[rng.int(total)]!);
  return picked.map(poolSeat);
}

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

/**
 * Parse a pool spec: "provider/model=count[:effort][:fast]" items, comma separated, e.g.
 * "anthropic/claude-haiku-5-5=3,anthropic/claude-opus-5-5=5:high,anthropic/claude-fable-5-2=1:fast".
 */
export function parsePool(spec: string): PoolEntry[] {
  const out: PoolEntry[] = [];
  for (const part of spec.split(",").map((x) => x.trim()).filter(Boolean)) {
    const eq = part.lastIndexOf("=");
    if (eq <= 0) throw new Error(`Bad pool entry "${part}". Use provider/model=count, e.g. anthropic/claude-haiku-5-5=3`);
    const model = part.slice(0, eq).trim();
    const [rawCount, ...opts] = part.slice(eq + 1).split(":").map((x) => x.trim());
    const count = Number(rawCount);
    if (!Number.isInteger(count) || count < 1) throw new Error(`Pool count for ${model} must be a whole number of 1 or more, got "${rawCount}"`);
    if (model !== STAND_IN_BOT) parseModelRef(model);
    const entry: PoolEntry = { model, count };
    for (const opt of opts) {
      if (opt === "fast") entry.fast = true;
      else if ((EFFORTS as readonly string[]).includes(opt)) entry.effort = opt as Effort;
      else throw new Error(`Bad pool option "${opt}" for ${model}. Use an effort (${EFFORTS.join(", ")}) or "fast".`);
    }
    const same = out.find((e) => e.model === model && e.effort === entry.effort && !!e.fast === !!entry.fast);
    if (same) same.count += count;
    else out.push(entry);
  }
  return out;
}

/** Problems with a pool for a table with `aiSeats` AI seats; empty means it fits exactly. */
export function poolProblems(pool: PoolEntry[], aiSeats: number): string[] {
  const total = poolTotal(pool);
  if (!pool.length) return ["The model pool is empty."];
  if (total !== aiSeats) return [`The model pool has ${total} model${total === 1 ? "" : "s"} for ${aiSeats} AI seat${aiSeats === 1 ? "" : "s"}. The counts must add up to the number of AI seats.`];
  return [];
}
