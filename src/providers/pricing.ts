// What each model call cost, in US dollars, from the token counts the provider reports.
// Only usage numbers are read here: never any reply or thinking text.
//
// Prices are list prices per million tokens, copied from the providers' pricing pages on 2026-12-08:
//   https://platform.claude.com/docs/en/about-claude/pricing
//   https://developers.openai.com/api/docs/pricing
// They change, so a provider config can override any model's price (ProviderConfig.prices).
// Not counted: batch or flex discounts (never used here), data residency surcharges, partner
// cloud prices (Bedrock, Vertex), and server-side refusal fallbacks are priced as the model that answered.

/** Token counts for one call (or the sum of several). */
export interface TokenUsage {
  /** Every input token, cached ones included. */
  inputTokens?: number;
  /** Every output token, thinking/reasoning tokens included (they are billed as output). */
  outputTokens?: number;
  /** Input tokens read from the prompt cache (part of inputTokens). */
  cacheReadTokens?: number;
  /** Input tokens written to the prompt cache (part of inputTokens). */
  cacheWriteTokens?: number;
  /** The call ran in the provider's fast (premium) mode. */
  fast?: boolean;
  /** Cost in USD. null: at least one call's price is unknown. Missing: not priced (old logs). */
  costUsd?: number | null;
}

/** A price in USD per million tokens. */
export interface ModelPrice {
  input: number;
  output: number;
  /** Cache hits. Default: same as input. */
  cacheRead?: number;
  /** Cache writes (5-minute). Default: same as input. */
  cacheWrite?: number;
}

interface PriceEntry extends ModelPrice {
  /** Fast mode input/output price. Cache prices keep their ratio to the input price. */
  fast?: { input: number; output: number };
  /** Higher prices once a prompt is over `over` input tokens. */
  long?: { over: number } & ModelPrice & { fast?: { input: number; output: number } };
}

const claude = (input: number, output: number, cacheRead: number, cacheWrite: number, fast?: [number, number]): PriceEntry => ({
  input,
  output,
  cacheRead,
  cacheWrite,
  ...(fast ? { fast: { input: fast[0], output: fast[1] } } : {}),
});

/** OpenAI: cached input is billed at a lower rate; there is no cache write charge. Long context: over 272K input tokens. */
const gpt = (std: [number, number, number], fast?: [number, number, number], long?: [number, number, number], longFast?: [number, number, number]): PriceEntry => ({
  input: std[0],
  cacheRead: std[1],
  output: std[2],
  ...(fast ? { fast: { input: fast[0], output: fast[2] } } : {}),
  ...(long ? { long: { over: 272_000, input: long[0], cacheRead: long[1], output: long[2], ...(longFast ? { fast: { input: longFast[0], output: longFast[2] } } : {}) } } : {}),
});

/** Built-in list prices by model id (after normalizeModelId). */
export const PRICES: Record<string, PriceEntry> = {
  // ---- Anthropic (Claude API) ----
  "claude-fable-5-2": claude(8, 40, 0.2, 10, [16, 80]),
  "claude-mythos-5-2": claude(8, 40, 0.2, 10, [16, 80]),
  "claude-fable-5-1": claude(10, 50, 0.25, 12.5),
  "claude-mythos-5-1": claude(10, 50, 0.25, 12.5),
  "claude-fable-5": claude(10, 50, 1, 12.5),
  "claude-mythos-5": claude(10, 50, 1, 12.5),
  "claude-opus-5-5": claude(4, 20, 0.2, 5, [8, 40]),
  "claude-opus-5": claude(5, 25, 0.5, 6.25, [10, 50]),
  "claude-opus-4-8": claude(5, 25, 0.5, 6.25),
  "claude-opus-4-7": claude(5, 25, 0.5, 6.25),
  "claude-opus-4-6": claude(5, 25, 0.5, 6.25),
  "claude-opus-4-5": claude(5, 25, 0.5, 6.25),
  "claude-opus-4-1": claude(15, 75, 1.5, 18.75),
  "claude-opus-4": claude(15, 75, 1.5, 18.75),
  "claude-opus-4-0": claude(15, 75, 1.5, 18.75),
  "claude-sonnet-5-5": claude(2, 10, 0.1, 2.5),
  "claude-sonnet-5": claude(2, 10, 0.2, 2.5),
  "claude-sonnet-4-6": claude(3, 15, 0.3, 3.75),
  "claude-sonnet-4-5": claude(3, 15, 0.3, 3.75),
  "claude-sonnet-4": claude(3, 15, 0.3, 3.75),
  "claude-sonnet-4-0": claude(3, 15, 0.3, 3.75),
  "claude-haiku-5-5": { ...claude(0.1, 0.5, 0.01, 0.125), long: { over: 100_000, input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 } },
  "claude-haiku-4-5": claude(1, 5, 0.1, 1.25),
  // ---- OpenAI (standard tier, fast tier = formerly "priority") ----
  "gpt-6.2-astra": gpt([8, 0.4, 40], [16, 0.8, 80], [16, 0.8, 60], [32, 1.6, 120]),
  "gpt-6.2-sol": gpt([2, 0.1, 10], [4, 0.2, 20], [4, 0.2, 15], [8, 0.4, 30]),
  "gpt-6-astra": gpt([10, 1, 50], [20, 2, 100], [20, 2, 75], [40, 4, 150]),
  "gpt-6.1-sol": gpt([2, 0.1, 10], [4, 0.2, 20], [4, 0.2, 15], [8, 0.4, 30]),
  "gpt-6.1-terra": gpt([1, 0.05, 5], [2, 0.1, 10], [2, 0.1, 7.5], [4, 0.2, 15]),
  "gpt-6-luna": gpt([0.1, 0.01, 0.5], [0.2, 0.02, 1], [0.2, 0.02, 0.75], [0.4, 0.04, 1.5]),
  "gpt-6-sol": gpt([2, 0.2, 10], [4, 0.4, 20], [4, 0.4, 15], [8, 0.8, 30]),
  "gpt-5.6-sol": gpt([5, 0.5, 30], [10, 1, 60], [10, 1, 45], [20, 2, 90]),
  "gpt-5.6-terra": gpt([2, 0.2, 12], [4, 0.4, 24], [4, 0.4, 18], [8, 0.8, 36]),
  "gpt-5.6-luna": gpt([0.2, 0.02, 1.2], [0.4, 0.04, 2.4], [0.4, 0.04, 1.8], [0.8, 0.08, 3.6]),
  "gpt-5.5": gpt([5, 0.5, 30], [12.5, 1.25, 75], [10, 1, 45]),
  "gpt-5.5-pro": gpt([30, 30, 180], undefined, [60, 60, 270]),
  "gpt-5.4": gpt([2.5, 0.25, 15], [5, 0.5, 30], [5, 0.5, 22.5]),
  "gpt-5.4-pro": gpt([30, 30, 180], undefined, [60, 60, 270]),
  "gpt-5.4-mini": gpt([0.75, 0.075, 4.5], [1.5, 0.15, 9]),
  "gpt-5.4-nano": gpt([0.2, 0.02, 1.25]),
  "gpt-5.2": gpt([1.75, 0.175, 14], [3.5, 0.35, 28]),
  "gpt-5.2-pro": gpt([21, 21, 168]),
  "gpt-5.1": gpt([1.25, 0.125, 10], [2.5, 0.25, 20]),
  "gpt-5": gpt([1.25, 0.125, 10], [2.5, 0.25, 20]),
  "gpt-5-mini": gpt([0.25, 0.025, 2], [0.45, 0.045, 3.6]),
  "gpt-5-nano": gpt([0.05, 0.005, 0.4]),
  "gpt-5-pro": gpt([15, 15, 120]),
  "gpt-4.1": gpt([2, 0.5, 8], [3.5, 0.875, 14]),
  "gpt-4.1-mini": gpt([0.4, 0.1, 1.6], [0.7, 0.175, 2.8]),
  "gpt-4o": gpt([2.5, 1.25, 10], [4.25, 2.125, 17]),
  "gpt-4o-mini": gpt([0.15, 0.075, 0.6], [0.25, 0.125, 1]),
  o3: gpt([2, 0.5, 8], [3.5, 0.875, 14]),
  "o3-pro": gpt([20, 20, 80]),
};

/**
 * The id the price table uses: lower case, without a router or cloud prefix ("anthropic/",
 * "openai/", "us.anthropic."), a date snapshot ("-20251001", "-2025-08-07") or a version tag
 * (":beta"). OpenRouter writes Claude versions with dots ("claude-opus-4.5"); the table uses dashes.
 */
export function normalizeModelId(model: string): string {
  let id = model.trim().toLowerCase();
  id = id.replace(/^.*\//, "");
  id = id.replace(/^(?:[a-z]{2,4}\.)?(?:anthropic|openai)\./, "");
  id = id.replace(/:[a-z0-9-]+$/, "");
  id = id.replace(/@\d{8}$/, "");
  id = id.replace(/-v\d+(?::\d+)?$/, "");
  id = id.replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2})$/, "");
  if (id.startsWith("claude-")) id = id.replace(/(\d)\.(\d)/g, "$1-$2");
  return id;
}

/** Is this model in the built-in price list? */
export function hasBuiltInPrice(model: string): boolean {
  return normalizeModelId(model) in PRICES;
}

/** Find a price: the provider's own override (by the id as written, then normalized), then the built-in list. */
function findPrice(models: string[], overrides?: Record<string, ModelPrice>): { entry: PriceEntry; override: boolean } | null {
  if (overrides) {
    for (const m of models) {
      const o = overrides[m] ?? overrides[normalizeModelId(m)];
      if (o && Number.isFinite(o.input) && Number.isFinite(o.output)) return { entry: o, override: true };
    }
  }
  for (const m of models) {
    const p = PRICES[normalizeModelId(m)];
    if (p) return { entry: p, override: false };
  }
  return null;
}

/**
 * The cost of one call in USD, or null if no price is known for the model.
 * `models`: ids to look up, best first (the model that answered, then the one asked for).
 */
export function costOf(models: string | string[], usage: TokenUsage, overrides?: Record<string, ModelPrice>): number | null {
  const found = findPrice(Array.isArray(models) ? models : [models], overrides);
  if (!found) return null;
  const input = Math.max(0, usage.inputTokens ?? 0);
  const output = Math.max(0, usage.outputTokens ?? 0);
  const cacheRead = Math.min(input, Math.max(0, usage.cacheReadTokens ?? 0));
  const cacheWrite = Math.min(input - cacheRead, Math.max(0, usage.cacheWriteTokens ?? 0));
  const plain = input - cacheRead - cacheWrite;
  let p: PriceEntry = found.entry;
  if (!found.override && p.long && input > p.long.over) {
    const base = p;
    p = p.long;
    // No fast price listed for long prompts: scale the long price like the short one.
    if (!p.fast && base.fast) p = { ...p, fast: { input: (p.input * base.fast.input) / base.input, output: (p.output * base.fast.output) / base.output } };
  }
  // Overrides are taken as the price actually paid, fast or not.
  const fast = !found.override && usage.fast && p.fast ? p.fast : null;
  const inPrice = fast ? fast.input : p.input;
  const outPrice = fast ? fast.output : p.output;
  // Fast mode: cache prices keep their ratio to the input price (the pricing pages say the cache multipliers stack).
  const ratio = p.input > 0 ? inPrice / p.input : 1;
  const readPrice = (p.cacheRead ?? p.input) * ratio;
  const writePrice = (p.cacheWrite ?? p.input) * ratio;
  return (plain * inPrice + cacheRead * readPrice + cacheWrite * writePrice + output * outPrice) / 1_000_000;
}

/** Add one call's usage to a running total. Cost becomes null (unknown) once any part is unknown. */
export function addUsage(total: TokenUsage, u: TokenUsage | undefined): TokenUsage {
  if (!u) return total;
  const out: TokenUsage = {
    inputTokens: (total.inputTokens ?? 0) + (u.inputTokens ?? 0),
    outputTokens: (total.outputTokens ?? 0) + (u.outputTokens ?? 0),
  };
  const cr = (total.cacheReadTokens ?? 0) + (u.cacheReadTokens ?? 0);
  const cw = (total.cacheWriteTokens ?? 0) + (u.cacheWriteTokens ?? 0);
  if (cr) out.cacheReadTokens = cr;
  if (cw) out.cacheWriteTokens = cw;
  if (total.fast || u.fast) out.fast = true;
  if (total.costUsd === null || u.costUsd === null) out.costUsd = null;
  else if (total.costUsd !== undefined || u.costUsd !== undefined) out.costUsd = (total.costUsd ?? 0) + (u.costUsd ?? 0);
  return out;
}

/** Did this usage spend any tokens? */
export function spentTokens(u: TokenUsage | undefined): boolean {
  return !!u && ((u.inputTokens ?? 0) > 0 || (u.outputTokens ?? 0) > 0);
}

export interface CostLine {
  /** Player id or model label. */
  key: string;
  usage: TokenUsage;
  /** Tokens spent on calls with no known price. */
  unpricedTokens: number;
  /** USD for the calls with a known price. */
  usd: number;
}

export interface GameCost {
  /** USD for the calls with a known price. */
  usd: number;
  /** Tokens (in + out) spent on calls with no known price; 0 when every call was priced. */
  unpricedTokens: number;
  inputTokens: number;
  outputTokens: number;
  byPlayer: CostLine[];
  byModel: CostLine[];
}

interface Spend {
  model?: string;
  usage?: TokenUsage;
}

function line(map: Map<string, CostLine>, key: string, u: TokenUsage) {
  const l = map.get(key) ?? { key, usage: {}, unpricedTokens: 0, usd: 0 };
  l.usage = addUsage(l.usage, u);
  if (typeof u.costUsd === "number") l.usd += u.costUsd;
  else if (spentTokens(u)) l.unpricedTokens += (u.inputTokens ?? 0) + (u.outputTokens ?? 0);
  map.set(key, l);
}

/**
 * What a game spent, from its brain log (and lesson writing, if any): the total, per player and per model.
 * A call without a known price counts its tokens as unpriced instead of guessing.
 */
export function gameCost(brains: Record<string, { entries: Spend[] }>, extra: ({ player: string } & Spend)[] = []): GameCost {
  const byPlayer = new Map<string, CostLine>();
  const byModel = new Map<string, CostLine>();
  const all: ({ player: string } & Spend)[] = [
    ...Object.entries(brains).flatMap(([player, b]) => b.entries.map((e) => ({ player, model: e.model, usage: e.usage }))),
    ...extra,
  ];
  for (const s of all) {
    if (!s.usage || !spentTokens(s.usage)) continue;
    // Logs from before the cost counter have tokens but no cost: price them from the model name (list price, standard speed).
    const u = s.usage.costUsd === undefined && s.model ? { ...s.usage, costUsd: costOf(s.model, s.usage) } : s.usage;
    line(byPlayer, s.player, u);
    line(byModel, s.model ?? "?", u);
  }
  const players = [...byPlayer.values()];
  return {
    usd: players.reduce((a, l) => a + l.usd, 0),
    unpricedTokens: players.reduce((a, l) => a + l.unpricedTokens, 0),
    inputTokens: players.reduce((a, l) => a + (l.usage.inputTokens ?? 0), 0),
    outputTokens: players.reduce((a, l) => a + (l.usage.outputTokens ?? 0), 0),
    byPlayer: players,
    byModel: [...byModel.values()].sort((a, b) => b.usd - a.usd),
  };
}

/** A game log's cost: every decision plus any lessons written after it. */
export function resultCost(r: { brains: Record<string, { entries: Spend[] }>; reflections?: ({ player: string } & Spend)[] }): GameCost {
  return gameCost(r.brains, r.reflections ?? []);
}

/** "$0.0123" for small amounts, "$1.23" from a dollar up. */
export function formatUsd(usd: number): string {
  if (usd === 0) return "$0.00";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}
