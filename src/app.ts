// The web app: set up providers, pick models, configure and run games, watch them and replay them,
// all from the browser. Several games can run at once, each in its own room with a code and invite link;
// player pages (join, play, spectate) and the room API are served by its RoomServer.
import { randomBytes } from "node:crypto";
import { chmod, readdir, stat } from "node:fs/promises";
import { DEFAULT_RULES, LANGUAGES, SHERIFF_VOTE_SECRECY, PRESETS, balanceWarnings, totalPlayers, validateSetup } from "./engine/config.ts";
import { hasModeratorTranslation } from "./engine/i18n.ts";
import { ROLES, ROLE_NAMES, isRoleName } from "./engine/roles.ts";
import type { GameResult } from "./engine/game.ts";
import type { RoleCounts, Rules } from "./engine/types.ts";
import { DEFAULT_PROVIDERS, ProviderRegistry, parseModelRef } from "./providers/registry.ts";
import type { ModelInfo, ProviderConfig } from "./providers/types.ts";
import { PersonalityStore, parsePersonality } from "./personalities.ts";
import { DEFAULT_MEMORIES_EACH, DEFAULT_MEMORY_WRITERS, MemoryStore, parseWriters, reflectOnReplay, replaySeats } from "./memory.ts";
import { HttpError, RoomServer, callJson, json, type RoomHandle, type RoomInfo, type WorkerSettings } from "./server.ts";
import { agentFromLabel, poolProblems, type GameConfig, type PlayerConfig, type PoolEntry } from "./setup.ts";
import { NAME_CHOICES } from "./engine/names.ts";
import { resultCost, type ModelPrice } from "./providers/pricing.ts";

export interface AppOptions {
  /** Base config file (providers, defaults). */
  config?: GameConfig;
  outDir?: string;
  /** File where keys and custom providers are kept when the person asks to remember them. */
  savePath?: string;
  /** Fixed admin key (tests). Random by default. */
  adminKey?: string;
  /** Base URL for invite links (a tunnel or LAN address). */
  publicUrl?: string;
  lanUrls?: string[];
  /** File where experience memories are kept. null keeps them in memory only (tests). */
  memoryPath?: string | null;
  /** File where personality presets are kept. null keeps them in memory only (tests). */
  personalityPath?: string | null;
  /** Run each game in its own process, so games outlive a restart of this server (see src/workers.ts). */
  workers?: WorkerSettings;
}

/** What the dev runner (src/dev.ts) keeps for this app between restarts: keys typed in the browser and fetched model lists. */
export interface AppState {
  providers: Record<string, ProviderConfig>;
  custom: string[];
  models: Record<string, { models: ModelInfo[]; error?: string; at: number }>;
}

interface Saved {
  providers?: Record<string, ProviderConfig>;
}

const PROVIDER_NAME = /^[a-z0-9][a-z0-9_-]{0,30}$/;
const LOG_FILE = /^[\w.-]+\.json$/;

export class AppServer {
  readonly adminKey: string;
  private providers: Record<string, ProviderConfig>;
  private custom = new Set<string>();
  private models: Record<string, { models: ModelInfo[]; error?: string; at: number }> = {};
  readonly rooms: RoomServer;
  /** The room the admin is looking at: the last one they created or picked. */
  private current?: string;
  private outDir: string;
  readonly memories: MemoryStore;
  readonly personalities: PersonalityStore;

  constructor(private opts: AppOptions = {}) {
    this.adminKey = opts.adminKey ?? randomBytes(12).toString("hex");
    this.outDir = opts.outDir ?? "games";
    this.memories = new MemoryStore(opts.memoryPath === undefined ? null : opts.memoryPath);
    this.personalities = new PersonalityStore(opts.personalityPath === undefined ? null : opts.personalityPath);
    this.providers = structuredClone({ ...DEFAULT_PROVIDERS, ...(opts.config?.providers ?? {}) });
    for (const name of Object.keys(opts.config?.providers ?? {})) if (!DEFAULT_PROVIDERS[name]) this.custom.add(name);
    // People can't create rooms here on their own: rooms spend the admin's API keys, so only the admin makes them.
    this.rooms = new RoomServer({ outDir: this.outDir, publicUrl: opts.publicUrl, lanUrls: opts.lanUrls, workers: opts.workers });
  }

  private room(code?: unknown): RoomHandle | undefined {
    if (typeof code === "string" && code) return this.rooms.roomHandle(code);
    return this.current ? this.rooms.roomHandle(this.current) : undefined;
  }

  /** Called when keys, providers or model lists change (the dev runner keeps them across restarts). */
  onStateChange?: (state: AppState) => void;

  exportState(): AppState {
    return structuredClone({ providers: this.providers, custom: [...this.custom], models: this.models });
  }

  importState(s: AppState) {
    if (!s || typeof s !== "object" || !s.providers) return;
    this.providers = structuredClone(s.providers);
    this.custom = new Set(s.custom ?? []);
    this.models = structuredClone(s.models ?? {});
  }

  private stateChanged() {
    this.onStateChange?.(this.exportState());
  }

  /** Load remembered keys and providers from savePath, if it exists. */
  async load(): Promise<void> {
    await this.memories.load();
    await this.personalities.load();
    // Games a previous run of this server left running (with workers) are picked up again.
    if (await this.rooms.attach()) this.current = this.rooms.handles().sort((a, b) => b.createdAt - a.createdAt)[0]?.code;
    if (!this.opts.savePath) return;
    const f = Bun.file(this.opts.savePath);
    if (!(await f.exists())) return;
    const saved = (await f.json()) as Saved;
    for (const [name, c] of Object.entries(saved.providers ?? {})) {
      if (!PROVIDER_NAME.test(name)) continue;
      this.providers[name] = { ...(this.providers[name] ?? {}), ...c };
      if (!DEFAULT_PROVIDERS[name]) this.custom.add(name);
    }
  }

  private async save(): Promise<void> {
    if (!this.opts.savePath) return;
    const providers: Record<string, ProviderConfig> = {};
    for (const [name, c] of Object.entries(this.providers)) {
      if (!this.custom.has(name) && !c.remember && !c.prices) continue;
      // Only remembered keys are written. Others stay in memory.
      const copy = { ...c };
      if (!copy.remember) delete copy.apiKey;
      // A built-in provider saved only for its prices keeps just those.
      providers[name] = this.custom.has(name) || c.remember ? copy : { ...DEFAULT_PROVIDERS[name]!, prices: c.prices };
    }
    await Bun.write(this.opts.savePath, JSON.stringify({ providers }, null, 2));
    await chmod(this.opts.savePath, 0o600).catch(() => {});
  }

  private registry(): ProviderRegistry {
    return new ProviderRegistry(this.providers);
  }

  private keySource(name: string): "ui" | "env" | "none" | "not-needed" {
    const c = this.providers[name]!;
    if (c.apiKey) return "ui";
    if (!c.apiKeyEnv) return "not-needed";
    if (process.env[c.apiKeyEnv] || (c.type === "anthropic" && process.env.ANTHROPIC_AUTH_TOKEN)) return "env";
    return "none";
  }

  providerList() {
    return Object.entries(this.providers).map(([name, c]) => ({
      name,
      type: c.type,
      baseURL: c.baseURL ?? (c.type === "anthropic" ? "https://api.anthropic.com" : "https://api.openai.com/v1"),
      apiKeyEnv: c.apiKeyEnv ?? null,
      key: this.keySource(name),
      remembered: !!c.remember,
      custom: this.custom.has(name),
      prices: c.prices ?? {},
      models: this.models[name] ? { count: this.models[name]!.models.length, error: this.models[name]!.error ?? null } : null,
    }));
  }

  async options() {
    await this.memories.reload().catch(() => {});
    await this.personalities.reload().catch(() => {});
    return {
      presets: Object.entries(PRESETS).map(([key, p]) => ({ key, ...p })),
      roles: ROLE_NAMES.map((r) => ({ name: r, team: ROLES[r].team, power: ROLES[r].power, summary: ROLES[r].summary })),
      languages: Object.entries(LANGUAGES).map(([code, name]) => ({ code, name, moderatorTranslated: hasModeratorTranslation(code) })),
      rules: DEFAULT_RULES,
      ruleChoices: RULE_CHOICES,
      providers: this.providerList(),
      defaultModel: this.opts.config?.defaultModel ?? null,
      memoryCount: this.memories.size,
      memoriesEachDefault: DEFAULT_MEMORIES_EACH,
      memoryWritersDefault: DEFAULT_MEMORY_WRITERS,
      personalities: this.personalities.list(),
      game: await this.gameSummary(),
    };
  }

  async setProvider(body: Record<string, unknown>) {
    const name = String(body.name ?? "").trim().toLowerCase();
    if (!PROVIDER_NAME.test(name)) throw new HttpError(400, "Provider names use lowercase letters, numbers, dashes and underscores.");
    if (body.remove) {
      if (!this.custom.has(name)) throw new HttpError(400, "Only providers you added can be removed.");
      delete this.providers[name];
      delete this.models[name];
      this.custom.delete(name);
      await this.save();
      this.stateChanged();
      return { ok: true };
    }
    let c = this.providers[name];
    if (!c) {
      const type = body.type === "anthropic" ? "anthropic" : "openai";
      const baseURL = String(body.baseURL ?? "").trim();
      if (type === "openai" && !/^https?:\/\/\S+$/.test(baseURL)) throw new HttpError(400, "Enter the server's base URL, e.g. http://localhost:1234/v1");
      c = { type, ...(baseURL ? { baseURL } : {}) };
      this.providers[name] = c;
      this.custom.add(name);
    } else if (typeof body.baseURL === "string" && body.baseURL.trim() && this.custom.has(name)) {
      if (!/^https?:\/\/\S+$/.test(body.baseURL.trim())) throw new HttpError(400, "The base URL must start with http:// or https://");
      c.baseURL = body.baseURL.trim();
    }
    if (typeof body.apiKey === "string") {
      const key = body.apiKey.trim();
      if (key) c.apiKey = key.slice(0, 500);
      else delete c.apiKey;
      delete this.models[name];
    }
    if (typeof body.remember === "boolean") c.remember = body.remember || undefined;
    if (body.prices !== undefined) {
      const prices = parsePrices(body.prices);
      if (Object.keys(prices).length) c.prices = prices;
      else delete c.prices;
    }
    await this.save();
    this.stateChanged();
    return { ok: true, providers: this.providerList() };
  }

  async discover(only?: unknown) {
    const reg = this.registry();
    const names = typeof only === "string" && only ? [only] : reg.names().filter((n) => this.keySource(n) !== "none");
    for (const n of names) if (!this.providers[n]) throw new HttpError(400, `Unknown provider "${n}".`);
    const results = await reg.discover(names);
    for (const r of results) this.models[r.provider] = { models: r.models, error: r.error, at: Date.now() };
    this.stateChanged();
    return this.modelList();
  }

  modelList() {
    return Object.entries(this.models).map(([provider, m]) => ({ provider, error: m.error ?? null, models: m.models }));
  }

  check(body: Record<string, unknown>) {
    const roles = parseRoles(body.roles);
    const errors = validateSetup(roles);
    const rules = { ...DEFAULT_RULES, ...parseRules(body.rules) };
    return { players: totalPlayers(roles), errors, warnings: errors.length ? [] : balanceWarnings(roles, rules) };
  }

  private async summary(room: RoomHandle) {
    const l = await callJson<RoomInfo>(room, "GET", "_info");
    return {
      code: room.code,
      status: l.status,
      totalSeats: l.totalSeats,
      humanSeats: l.humanSeats,
      joined: l.joined,
      members: l.members,
      spectators: l.spectators,
      language: l.language,
      reflecting: l.reflecting,
      error: l.error ?? null,
      hostKey: room.hostKey,
      savedFile: l.savedFile,
      cost: l.cost ?? null,
      createdAt: room.createdAt,
      pid: room.pid ?? null,
    };
  }

  private async gameSummary(code?: unknown) {
    const room = this.room(code);
    return room ? this.summary(room).catch(() => null) : null;
  }

  async roomList() {
    const all = this.rooms.handles().sort((a, b) => b.createdAt - a.createdAt);
    // A room whose process just ended is left out rather than failing the whole list.
    const rows = await Promise.all(all.map((r) => this.summary(r).then((s) => ({ ...s, current: r.code === this.current }), () => null)));
    return rows.filter((r) => r !== null);
  }

  async createGame(body: Record<string, unknown>) {
    const roles = parseRoles(body.roles);
    const errors = validateSetup(roles);
    if (errors.length) throw new HttpError(400, errors.join(" "));
    const n = totalPlayers(roles);
    const humanSeats = Math.trunc(Number(body.humanSeats ?? 0));
    if (!Number.isFinite(humanSeats) || humanSeats < 0 || humanSeats > n) throw new HttpError(400, `Seats for people must be between 0 and ${n}.`);
    const rawSeats = Array.isArray(body.seats) ? body.seats : [];
    const seats: PlayerConfig[] = [];
    for (let i = 0; i < n - humanSeats; i++) {
      const s = (rawSeats[i] ?? {}) as Record<string, unknown>;
      const model = typeof s.model === "string" ? s.model.trim() : "";
      let personality = "";
      if (s.personality !== undefined && s.personality !== null && s.personality !== "") {
        try {
          personality = parsePersonality(s.personality);
        } catch (e) {
          throw new HttpError(400, `Seat ${i + 1}: ${e instanceof Error ? e.message : e}`);
        }
      }
      const extra = personality ? { personality } : {};
      if (!model || model === "bot") {
        seats.push({ bot: true, ...extra });
        continue;
      }
      let provider: string;
      try {
        provider = parseModelRef(model).provider;
      } catch (e) {
        throw new HttpError(400, `Seat ${i + 1}: ${e instanceof Error ? e.message : e}`);
      }
      if (!this.providers[provider]) throw new HttpError(400, `Seat ${i + 1}: unknown provider "${provider}".`);
      if (this.keySource(provider) === "none") throw new HttpError(400, `Seat ${i + 1}: no API key for ${provider}. Add one under Providers.`);
      const effort = typeof s.effort === "string" && ["low", "medium", "high", "xhigh", "max"].includes(s.effort) ? (s.effort as PlayerConfig["effort"]) : undefined;
      seats.push({ model, ...(effort ? { effort } : {}), ...(s.showThinking === true ? { showThinking: true } : {}), ...(s.fast === true ? { fast: true } : {}), ...extra });
    }
    // Model pool: each model fills as many AI seats as its count, shuffled at game start.
    let modelPool: PoolEntry[] | undefined;
    if (Array.isArray(body.modelPool)) {
      modelPool = [];
      for (const [k, raw] of body.modelPool.slice(0, 50).entries()) {
        const e = (raw ?? {}) as Record<string, unknown>;
        const model = typeof e.model === "string" ? e.model.trim() : "";
        const count = Number(e.count);
        if (!Number.isInteger(count) || count < 0) throw new HttpError(400, `Pool model ${k + 1}: the count must be a whole number of 0 or more.`);
        if (!count) continue;
        if (!model || model === "bot") {
          modelPool.push({ model: "bot", count });
          continue;
        }
        let provider: string;
        try {
          provider = parseModelRef(model).provider;
        } catch (ex) {
          throw new HttpError(400, `Pool model ${k + 1}: ${ex instanceof Error ? ex.message : ex}`);
        }
        if (!this.providers[provider]) throw new HttpError(400, `Pool model ${k + 1}: unknown provider "${provider}".`);
        if (this.keySource(provider) === "none") throw new HttpError(400, `Pool model ${k + 1}: no API key for ${provider}. Add one under Providers.`);
        const effort = typeof e.effort === "string" && ["low", "medium", "high", "xhigh", "max"].includes(e.effort) ? (e.effort as PoolEntry["effort"]) : undefined;
        modelPool.push({ model, count, ...(effort ? { effort } : {}), ...(e.fast === true ? { fast: true } : {}), ...(e.showThinking === true ? { showThinking: true } : {}) });
      }
      const problems = poolProblems(modelPool, n - humanSeats);
      if (problems.length) throw new HttpError(400, problems.join(" "));
      // With a pool, the seats only carry each AI player's personality; the models come from the pool.
      for (let i = 0; i < seats.length; i++) seats[i] = seats[i]!.personality ? { personality: seats[i]!.personality } : {};
    }
    const rules = parseRules(body.rules);
    const language = typeof body.language === "string" && body.language.trim() ? body.language.trim().slice(0, 40) : "en";
    const seed = body.seed === undefined || body.seed === null || body.seed === "" ? undefined : Math.trunc(Number(body.seed));
    if (seed !== undefined && !Number.isFinite(seed)) throw new HttpError(400, "The seed must be a whole number.");
    const turn = body.turnSeconds === undefined ? 300 : Math.trunc(Number(body.turnSeconds));
    const count = (v: unknown, def: number, label: string) => {
      if (v === undefined || v === null || v === "") return def;
      const x = Number(v);
      if (!Number.isInteger(x) || x < 0) throw new HttpError(400, `${label} must be a whole number of 0 or more.`);
      return x;
    };
    // Bound the counts to what the game can use: only seats with a model can hold memories (seats
    // for people left empty at the start may get one), and nobody gets more memories than are saved.
    const llmSeats = modelPool
      ? modelPool.filter((e) => e.model !== "bot").reduce((a, e) => a + e.count, 0) + (modelPool.some((e) => e.model !== "bot") ? humanSeats : 0)
      : seats.filter((x) => !x.bot).length + (seats.some((x) => x.model) ? humanSeats : 0);
    await this.memories.reload().catch(() => {});
    const memorySettings = {
      agents: Math.min(count(body.memoryAgents, 0, "AI players with memories"), llmSeats),
      each: Math.min(count(body.memoriesEach, DEFAULT_MEMORIES_EACH, "Memories per player"), this.memories.size),
    };
    const config: GameConfig = {
      roles,
      rules,
      providers: this.providers,
      players: seats,
      ...(modelPool ? { modelPool } : {}),
      // Seats for people left empty at the start go to the model chosen for the AI seats (with a pool,
      // they draw from the pool; the default is the pool's biggest model, for a room that turns its pool off).
      defaultModel: modelPool ? [...modelPool].filter((e) => e.model !== "bot").sort((a, b) => b.count - a.count)[0]?.model : seats.find((x) => x.model)?.model,
      shuffleSeats: body.shuffleSeats !== false,
    };
    const room = await this.rooms.open({
      config,
      overrides: { language, seed, personalityPool: (await this.personalities.reload()).texts() },
      humanSeats,
      turnSeconds: turn > 0 ? turn : null,
      autoStart: !!body.autoStart && humanSeats > 0,
      allowSpectators: body.allowSpectators !== false,
      memory: { store: this.memories, settings: memorySettings, writers: this.writers(body) },
      // AI stand-ins for people who leave: on unless the setup says otherwise; the host can change it in the room.
      standIn: {
        ...(typeof body.aiTakeover === "boolean" ? { enabled: body.aiTakeover } : {}),
        ...(body.takeoverSeconds !== undefined && body.takeoverSeconds !== "" ? { seconds: Number(body.takeoverSeconds) } : {}),
        ...(typeof body.takeoverModel === "string" && body.takeoverModel ? { model: body.takeoverModel } : {}),
      },
      ...(typeof body.seatTakeover === "boolean" ? { seatTakeover: body.seatTakeover } : {}),
    });
    this.current = room.code;
    if (humanSeats === 0) await callJson(room, "POST", "_start");
    return { ok: true, game: await this.summary(room) };
  }

  /** Add, change, remove or reset personality presets. */
  private async editPersonalities(op: string, body: Record<string, unknown>) {
    await this.personalities.reload();
    try {
      if (op === "add") await this.personalities.add(body.text);
      else if (op === "update") {
        if (typeof body.id !== "string" || !(await this.personalities.update(body.id, body.text))) throw new HttpError(404, "No such personality.");
      } else if (op === "delete") {
        if (typeof body.id !== "string" || !(await this.personalities.remove(body.id))) throw new HttpError(404, "No such personality.");
      } else await this.personalities.reset();
    } catch (e) {
      throw e instanceof HttpError ? e : new HttpError(400, e instanceof Error ? e.message : String(e));
    }
    return { ok: true, personalities: this.personalities.list() };
  }

  /** Memory writers from a request: memoryWriters (number or "all"), or the older reflect flag. */
  private writers(body: Record<string, unknown>): number {
    if (body.memoryWriters === undefined && body.reflect === false) return 0;
    try {
      return parseWriters(body.memoryWriters);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : String(e));
    }
  }

  private extracting = new Set<string>();

  private async readLog(file: unknown): Promise<{ file: string; result: GameResult }> {
    if (typeof file !== "string" || !LOG_FILE.test(file)) throw new HttpError(400, "Pick a saved game.");
    const f = Bun.file(`${this.outDir}/${file}`);
    if (!(await f.exists())) throw new HttpError(404, "No such game log.");
    try {
      return { file, result: (await f.json()) as GameResult };
    } catch {
      throw new HttpError(400, "That game log can't be read.");
    }
  }

  /** The seats of a saved game and whether each can write lessons now. */
  async replaySeats(file: unknown) {
    const { result, file: name } = await this.readLog(file);
    await this.memories.reload();
    const reg = this.registry();
    return { file: name, winner: result.winner, seats: replaySeats(result, this.memories, name, (label) => agentFromLabel(reg, label)) };
  }

  /** Ask AI players from a saved game for lessons, and record them in the log. */
  async extractMemories(body: Record<string, unknown>) {
    const { result, file } = await this.readLog(body.file);
    if (this.extracting.has(file)) throw new HttpError(409, "Lessons are already being written for that game.");
    const players = Array.isArray(body.players) ? body.players.filter((x): x is string => typeof x === "string").slice(0, 50) : undefined;
    const writers = this.writers(body);
    const reg = this.registry();
    this.extracting.add(file);
    try {
      // Games in other processes add lessons to the same file.
      await this.memories.reload();
      const reflections = await reflectOnReplay(result, this.memories, (label) => agentFromLabel(reg, label), {
        source: file,
        ...(players?.length ? { players } : { writers }),
      }).catch((e) => {
        throw new HttpError(400, e instanceof Error ? e.message : String(e));
      });
      if (reflections.length) await Bun.write(`${this.outDir}/${file}`, JSON.stringify(result, null, 2));
      return { ok: true, reflections, count: this.memories.size };
    } finally {
      this.extracting.delete(file);
    }
  }

  async listGames() {
    let files: string[] = [];
    try {
      files = (await readdir(this.outDir)).filter((f) => LOG_FILE.test(f));
    } catch {
      return [];
    }
    const out = await Promise.all(
      files.map(async (file) => {
        const st = await stat(`${this.outDir}/${file}`);
        let summary: Record<string, unknown> = {};
        try {
          const r = (await Bun.file(`${this.outDir}/${file}`).json()) as any;
          const cost = r.brains ? resultCost(r) : null;
          summary = { winner: r.winner, days: r.days, seed: r.seed, players: r.players?.length, language: r.rules?.language, cost: cost ? { usd: cost.usd, unpricedTokens: cost.unpricedTokens } : null };
        } catch {
          summary = { unreadable: true };
        }
        return { file, size: st.size, modified: st.mtime.toISOString(), ...summary };
      }),
    );
    return out.sort((a, b) => b.modified.localeCompare(a.modified));
  }

  async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (path.startsWith("/api/admin/") || path.startsWith("/api/games")) {
        // EventSource can't send headers, so the live stream takes the key as ?admin= instead.
        const key = req.headers.get("x-admin-key") ?? (path === "/api/admin/live/stream" ? url.searchParams.get("admin") : null);
        if (key !== this.adminKey) throw new HttpError(403, "This needs the admin link printed when the app started.");
        const body = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
        if (req.method === "GET" && path.startsWith("/api/games/")) {
          const file = decodeURIComponent(path.slice("/api/games/".length));
          if (!LOG_FILE.test(file)) throw new HttpError(400, "Bad file name.");
          const f = Bun.file(`${this.outDir}/${file}`);
          if (!(await f.exists())) throw new HttpError(404, "No such game log.");
          return new Response(f, { headers: { "content-type": "application/json" } });
        }
        switch (`${req.method} ${path}`) {
          case "GET /api/admin/options":
            return json(await this.options());
          case "POST /api/admin/provider":
            return json(await this.setProvider(body));
          case "POST /api/admin/models":
            return json(await this.discover(body.provider));
          case "GET /api/admin/models":
            return json(this.modelList());
          case "POST /api/admin/check":
            return json(this.check(body));
          case "POST /api/admin/game":
            return json(await this.createGame(body));
          case "GET /api/admin/game":
            return json(await this.gameSummary(url.searchParams.get("room")));
          case "GET /api/admin/rooms":
            return json(await this.roomList());
          case "POST /api/admin/game/select": {
            const room = this.room(body.room);
            if (!room) throw new HttpError(404, "No such room.");
            this.current = room.code;
            return json({ ok: true, game: await this.summary(room) });
          }
          case "POST /api/admin/game/start": {
            const room = this.room(body.room);
            if (!room) throw new HttpError(409, "Set up a game first.");
            await callJson(room, "POST", "_start", { language: body.language });
            return json({ ok: true, game: await this.summary(room) });
          }
          case "POST /api/admin/game/stop": {
            const room = this.room(body.room);
            if (!room) throw new HttpError(409, "No game to stop.");
            await callJson(room, "POST", "_stop");
            return json({ ok: true, game: await this.summary(room) });
          }
          case "POST /api/admin/game/failure": {
            const room = this.room(body.room);
            if (!room) throw new HttpError(409, "No game is running.");
            return json(await callJson(room, "POST", "_failure", { id: body.id, choice: body.choice }));
          }
          case "GET /api/admin/live/stream": {
            const room = this.room(url.searchParams.get("room"));
            if (!room) throw new HttpError(409, "No game has been set up yet.");
            return room.call({ method: "GET", sub: "_watch", signal: req.signal, trusted: true });
          }
          case "GET /api/admin/live": {
            const room = this.room(url.searchParams.get("room"));
            if (!room) return json({ status: "none", result: null });
            return json(await callJson(room, "GET", "_moderate"));
          }
          case "GET /api/games":
            return json(await this.listGames());
          case "GET /api/admin/memories":
            // Games in other processes add lessons to the same file.
            await this.memories.reload();
            return json({ memories: this.memories.list().reverse() });
          case "POST /api/admin/memories/delete": {
            await this.memories.reload();
            if (typeof body.id !== "string" || !(await this.memories.remove(body.id))) throw new HttpError(404, "No such memory.");
            return json({ ok: true, count: this.memories.size });
          }
          case "GET /api/admin/memories/seats":
            return json(await this.replaySeats(url.searchParams.get("file")));
          case "POST /api/admin/memories/extract":
            return json(await this.extractMemories(body));
          case "POST /api/admin/memories/clear":
            await this.memories.reload();
            return json({ ok: true, deleted: await this.memories.clear() });
          case "GET /api/admin/personalities":
            await this.personalities.reload();
            return json({ personalities: this.personalities.list() });
          case "POST /api/admin/personalities/add":
          case "POST /api/admin/personalities/update":
          case "POST /api/admin/personalities/delete":
          case "POST /api/admin/personalities/reset":
            return json(await this.editPersonalities(path.split("/").pop()!, body));
        }
        throw new HttpError(404, "Not found");
      }
      const api = await this.rooms.handleApi(req);
      if (api) return api;
      if (path.startsWith("/api/")) throw new HttpError(404, "Not found");
      return new Response("Not found", { status: 404 });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      return json({ error: e instanceof Error ? e.message : String(e) }, status);
    }
  }

  /** Close every room, worker processes included. */
  shutdown() {
    return this.rooms.shutdown();
  }
}

/** Custom prices from the providers page: model id -> USD per million input/output tokens (and optional cache prices). */
export function parsePrices(raw: unknown): Record<string, ModelPrice> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, ModelPrice> = {};
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 200) throw new HttpError(400, "Too many prices.");
  for (const [model, v] of entries) {
    const id = model.trim();
    if (!id || id.length > 200 || !v || typeof v !== "object") continue;
    const p = v as Record<string, unknown>;
    const num = (x: unknown, label: string): number | undefined => {
      if (x === undefined || x === null || x === "") return undefined;
      const n = Number(x);
      if (!Number.isFinite(n) || n < 0 || n > 100000) throw new HttpError(400, `${id}: the ${label} price must be a number of 0 or more (USD per million tokens).`);
      return n;
    };
    const input = num(p.input, "input");
    const output = num(p.output, "output");
    if (input === undefined || output === undefined) throw new HttpError(400, `${id}: enter both an input and an output price.`);
    const cacheRead = num(p.cacheRead, "cache read");
    const cacheWrite = num(p.cacheWrite, "cache write");
    out[id] = { input, output, ...(cacheRead !== undefined ? { cacheRead } : {}), ...(cacheWrite !== undefined ? { cacheWrite } : {}) };
  }
  return out;
}

function parseRoles(raw: unknown): RoleCounts {
  if (!raw || typeof raw !== "object") throw new HttpError(400, "Missing role counts.");
  const out: RoleCounts = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isRoleName(k)) throw new HttpError(400, `Unknown role "${k}".`);
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 50) throw new HttpError(400, `The count for ${k} must be a whole number from 0 to 50.`);
    if (n) out[k] = n;
  }
  return out;
}

/** Allowed values for the rules that are a choice. Shared with the setup page through /api/admin/options. */
export const RULE_CHOICES: Record<string, string[]> = {
  winCondition: ["side", "parity"],
  deathReveal: ["none", "team", "role"],
  witchSelfSave: ["never", "first_night", "always"],
  nightLastWords: ["never", "first_night", "always"],
  anonymousSheriffVotes: [...SHERIFF_VOTE_SECRECY],
  playerNames: [...NAME_CHOICES],
};

function parseRules(raw: unknown): Partial<Rules> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in DEFAULT_RULES) || k === "language") continue;
    const def = DEFAULT_RULES[k as keyof Rules];
    if (typeof def === "number") {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) out[k] = n;
    } else if (typeof def === "boolean") out[k] = v === true || v === "true";
    else if (k === "anonymousSheriffVotes" && typeof v === "boolean") out[k] = v ? "on" : "off";
    else if (typeof v === "string" && RULE_CHOICES[k]?.includes(v)) out[k] = v;
  }
  return out as Partial<Rules>;
}


