// HTTP server that lets people join a game in the browser and play alongside LLM agents.
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { HumanAgent } from "./agents/human.ts";
import { LANGUAGES, totalPlayers } from "./engine/config.ts";
import type { Game, GameResult, SpeechStream } from "./engine/game.ts";
import { canSee } from "./engine/log.ts";
import type { Team } from "./engine/types.ts";
import { collectReflections, type MemorySettings, type MemoryStore } from "./memory.ts";
import { buildGame, resolveRoles, type GameConfig, type Overrides } from "./setup.ts";

export interface ServerOptions {
  config: GameConfig;
  overrides: Overrides;
  /** How many seats are open to people. */
  humanSeats: number;
  /** Seconds a person has for each move; null for no limit. */
  turnSeconds?: number | null;
  /** Start as soon as every human seat is filled. Otherwise the host starts it. */
  autoStart?: boolean;
  /** Where to save the finished game log. */
  outDir?: string;
  webDir?: string;
  /** Experience memories: hand saved lessons to some AI players, and ask for new ones when the game ends. */
  memory?: { store: MemoryStore; settings: MemorySettings; reflect: boolean };
}

type Status = "lobby" | "running" | "over";

/** Who a live stream is for. Each gets only what that viewer may see. */
export type WatchMode = { kind: "lobby" } | { kind: "spectator" } | { kind: "player"; token: string } | { kind: "moderator" };

interface Watcher {
  mode: WatchMode;
  send(event: string, data: string): void;
  close(): void;
  last?: string;
  lastAt?: number;
}

/** How often each kind of viewer gets a fresh snapshot at most (ms). The moderator's includes every brain, so it is slower. */
const SNAPSHOT_MS = { normal: 40, moderator: 300 };
const SPEECH_MS = 50;
const HEARTBEAT_MS = 8000;

interface Joined {
  token: string;
  name: string;
  agent: HumanAgent;
  seatId?: string;
}

export class GameServer {
  readonly hostKey = randomBytes(6).toString("hex");
  status: Status = "lobby";
  private joined: Joined[] = [];
  private game?: Game;
  private result?: GameResult;
  private error?: string;
  private watchers = new Set<Watcher>();
  private teams = new Map<string, Team>();
  private timers: { normal?: ReturnType<typeof setTimeout>; moderator?: ReturnType<typeof setTimeout>; speech?: ReturnType<typeof setTimeout> } = {};
  private pendingSpeech = new Map<string, SpeechStream>();
  /** Path of the saved game log, once the game is over. */
  savedFile?: string;
  /** True while agents write their end-of-game lessons. */
  reflecting = false;
  readonly totalSeats: number;
  language: string;

  constructor(private opts: ServerOptions) {
    const { roles, rules } = resolveRoles(opts.config, opts.overrides);
    this.totalSeats = totalPlayers(roles);
    this.language = rules.language ?? "en";
    if (opts.humanSeats < 0 || opts.humanSeats > this.totalSeats) {
      throw new Error(`Human seats must be between 0 and ${this.totalSeats}`);
    }
  }

  join(rawName: unknown): { token: string; name: string } {
    if (this.status !== "lobby") throw new HttpError(409, "The game has already started.");
    if (this.joined.length >= this.opts.humanSeats) throw new HttpError(409, "All seats for people are taken.");
    const name = String(rawName ?? "").trim().replace(/\s+/g, " ").slice(0, 20);
    if (!name || !/^[\p{L}\p{N} _.-]+$/u.test(name)) throw new HttpError(400, "Pick a name of letters, numbers, spaces, dots or dashes.");
    if (this.joined.some((j) => j.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, "That name is taken.");
    const token = randomBytes(16).toString("hex");
    const agent = new HumanAgent(name, this.opts.turnSeconds === undefined ? 300 : this.opts.turnSeconds);
    agent.onChange = () => this.changed();
    this.joined.push({ token, name, agent });
    this.changed();
    if (this.opts.autoStart && this.joined.length === this.opts.humanSeats) this.start();
    return { token, name };
  }

  start(language?: unknown): void {
    if (this.status !== "lobby") throw new HttpError(409, "The game has already started.");
    if (typeof language === "string" && language.trim()) this.language = language.trim().slice(0, 40);
    const { game } = buildGame(this.opts.config, {
      ...this.opts.overrides,
      language: this.language,
      humans: this.joined.map((j) => ({ agent: j.agent, name: j.name })),
      ...(this.opts.memory ? { memories: { pool: this.opts.memory.store.list(), settings: this.opts.memory.settings } } : {}),
    });
    this.game = game;
    const view = game.result();
    for (const j of this.joined) j.seatId = view.players.find((p) => p.agent === j.agent.label)?.id;
    for (const p of view.players) this.teams.set(p.id, p.team);
    game.log.onEvent(() => this.changed());
    game.onStream((st) => this.onSpeech(st));
    this.status = "running";
    this.changed();
    game
      .run()
      .then(async (result) => {
        this.result = result;
        this.status = "over";
        const save = async () => {
          if (!this.opts.outDir) return;
          await mkdir(this.opts.outDir, { recursive: true });
          this.savedFile ??= `${this.opts.outDir}/game-${new Date().toISOString().replace(/[:.]/g, "-")}-seed${result.seed}.json`;
          await Bun.write(this.savedFile, JSON.stringify(result, null, 2));
        };
        await save();
        if (this.opts.memory?.reflect) {
          this.reflecting = true;
          this.changed();
          try {
            result.reflections = await collectReflections(game, result, this.opts.memory.store);
            await save();
          } finally {
            this.reflecting = false;
          }
        }
        this.changed();
      })
      .catch((e) => {
        this.error = e instanceof Error ? e.message : String(e);
        this.status = "over";
        this.changed();
      });
  }

  private player(token: unknown): Joined {
    const j = this.joined.find((x) => x.token === token);
    if (!j) throw new HttpError(401, "Unknown player. Join the game first.");
    return j;
  }

  lobby() {
    return {
      languages: LANGUAGES,
      status: this.status,
      totalSeats: this.totalSeats,
      humanSeats: this.opts.humanSeats,
      joined: this.joined.map((j) => j.name),
      language: this.language,
      autoStart: !!this.opts.autoStart,
      reflecting: this.reflecting,
      error: this.error,
    };
  }

  /** What one person may see: exactly the view their seat's agent would get. */
  state(token: unknown) {
    const j = this.player(token);
    const base = { ...this.lobby(), you: { name: j.name, seat: j.seatId ?? null } };
    if (this.status === "lobby" || !this.game || !j.seatId) return base;
    if (this.status === "over" && this.result) return { ...base, view: this.game.viewFor(j.seatId), result: this.result };
    return { ...base, view: this.game.viewFor(j.seatId), turn: j.agent.currentTurn(), notes: j.agent.notes };
  }

  act(token: unknown, turnId: unknown, decision: unknown) {
    const j = this.player(token);
    if (this.status !== "running") throw new HttpError(409, "The game is not running.");
    if (!decision || typeof decision !== "object") throw new HttpError(400, "Missing decision.");
    try {
      j.agent.submit(Number(turnId), decision as Record<string, unknown>);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : String(e));
    }
    return { ok: true };
  }

  /** Public view for spectators: public events only until the game ends, then everything. */
  spectate() {
    if (!this.game) return { ...this.lobby(), events: [] };
    if (this.status === "over" && this.result) return { ...this.lobby(), result: this.result };
    const r = this.game.result();
    return {
      ...this.lobby(),
      players: r.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, alive: p.alive })),
      events: r.events.filter((e) => e.visibility.kind === "public"),
    };
  }

  /** Everything, live: every role, every event and every player's reasoning. For the host only. */
  moderate() {
    if (!this.game) return { ...this.lobby(), result: null };
    return { ...this.lobby(), result: this.result ?? this.game.result(), savedFile: this.savedFile ?? null };
  }

  /** Stop a running game before its next move, or close the lobby. */
  stop() {
    if (this.status === "over") return;
    if (this.game) this.game.stop();
    else {
      this.status = "over";
      this.error = "The host closed the lobby.";
    }
    this.shutdown();
  }

  shutdown() {
    for (const j of this.joined) j.agent.cancel();
  }

  // ---------- live streams (server-sent events) ----------

  private snapshot(mode: WatchMode): unknown {
    switch (mode.kind) {
      case "lobby":
        return this.lobby();
      case "spectator":
        return this.spectate();
      case "player":
        return this.state(mode.token);
      case "moderator":
        return this.moderate();
    }
  }

  /** Something changed: push fresh snapshots soon. Changes close together are sent as one. */
  changed() {
    if (!this.watchers.size) return;
    for (const kind of ["normal", "moderator"] as const) {
      if (this.timers[kind]) continue;
      this.timers[kind] = setTimeout(() => {
        this.timers[kind] = undefined;
        this.flushSnapshots(kind === "moderator");
      }, SNAPSHOT_MS[kind]);
    }
  }

  private flushSnapshots(moderators: boolean) {
    for (const w of this.watchers) {
      if ((w.mode.kind === "moderator") !== moderators) continue;
      this.sendSnapshot(w);
    }
  }

  private sendSnapshot(w: Watcher) {
    let data: string;
    try {
      data = JSON.stringify(this.snapshot(w.mode));
    } catch (e) {
      data = JSON.stringify({ error: e instanceof Error ? e.message : String(e) });
    }
    if (data === w.last) return;
    w.last = data;
    w.send("state", data);
  }

  /** May this viewer see this speech while it is being written? Same rule as for the finished speech. */
  private canView(mode: WatchMode, st: SpeechStream): boolean {
    if (mode.kind === "moderator") return true;
    if (mode.kind !== "player") return st.visibility.kind === "public";
    const j = this.joined.find((x) => x.token === mode.token);
    if (!j?.seatId) return false;
    return canSee(st.visibility, j.seatId, this.teams.get(j.seatId) ?? "village");
  }

  private onSpeech(st: SpeechStream) {
    if (!this.watchers.size) return;
    if (st.done) {
      // Send what is pending for this speaker first, then the end marker, right away.
      const key = `${st.actor}:${st.kind}`;
      const last = this.pendingSpeech.get(key);
      this.pendingSpeech.delete(key);
      if (last) this.sendSpeech(last);
      this.sendSpeech(st);
      return;
    }
    this.pendingSpeech.set(`${st.actor}:${st.kind}`, st);
    if (this.timers.speech) return;
    this.timers.speech = setTimeout(() => {
      this.timers.speech = undefined;
      const all = [...this.pendingSpeech.values()];
      this.pendingSpeech.clear();
      for (const p of all) this.sendSpeech(p);
    }, SPEECH_MS);
  }

  private sendSpeech(st: SpeechStream) {
    const data = JSON.stringify({
      actor: st.actor,
      speaker: st.speaker,
      kind: st.kind,
      day: st.day,
      channel: st.visibility.kind === "team" ? "wolves" : "public",
      text: st.text,
      done: st.done,
    });
    for (const w of this.watchers) if (this.canView(w.mode, st)) w.send("speech", data);
  }

  /** A server-sent event stream of snapshots ("state") and speeches as they are written ("speech"). */
  stream(mode: WatchMode, signal?: AbortSignal): Response {
    if (mode.kind === "player") this.player(mode.token);
    const enc = new TextEncoder();
    let watcher: Watcher | undefined;
    let beat: ReturnType<typeof setInterval> | undefined;
    const cleanup = () => {
      if (beat) clearInterval(beat);
      if (watcher) this.watchers.delete(watcher);
    };
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const write = (s: string) => {
          try {
            controller.enqueue(enc.encode(s));
          } catch {
            cleanup();
          }
        };
        watcher = {
          mode,
          send: (event, data) => write(`event: ${event}\ndata: ${data}\n\n`),
          close: () => {
            cleanup();
            try {
              controller.close();
            } catch {
              // already closed
            }
          },
        };
        this.watchers.add(watcher);
        write("retry: 2000\n\n");
        this.sendSnapshot(watcher);
        beat = setInterval(() => write(": ping\n\n"), HEARTBEAT_MS);
        signal?.addEventListener("abort", () => watcher?.close());
      },
      cancel: cleanup,
    });
    return new Response(body, {
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive" },
    });
  }

  /** End every live stream, e.g. when a new game replaces this one. Browsers reconnect by themselves. */
  closeStreams() {
    for (const w of [...this.watchers]) w.close();
  }

  async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith("/api/")) {
        const body = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
        switch (`${req.method} ${url.pathname}`) {
          case "GET /api/lobby":
            return json(this.lobby());
          case "POST /api/join":
            return json(this.join(body.name));
          case "POST /api/start":
            if (body.hostKey !== this.hostKey) throw new HttpError(403, "Only the host can start the game.");
            this.start(body.language);
            return json({ ok: true });
          case "GET /api/state":
            return json(this.state(url.searchParams.get("token")));
          case "POST /api/act":
            return json(this.act(body.token, body.turnId, body.decision));
          case "GET /api/spectate":
            return json(this.spectate());
          case "GET /api/stream": {
            const token = url.searchParams.get("token");
            const mode: WatchMode = token ? { kind: "player", token } : url.searchParams.has("spectate") ? { kind: "spectator" } : { kind: "lobby" };
            return this.stream(mode, req.signal);
          }
        }
        throw new HttpError(404, "Not found");
      }
      const webDir = this.opts.webDir ?? "web";
      const page = url.pathname === "/" ? "play.html" : url.pathname === "/viewer" ? "viewer.html" : null;
      if (page) return new Response(Bun.file(`${webDir}/${page}`), { headers: { "content-type": "text/html; charset=utf-8" } });
      if (url.pathname === "/i18n.js") return new Response(Bun.file(`${webDir}/i18n.js`), { headers: { "content-type": "text/javascript; charset=utf-8" } });
      return new Response("Not found", { status: 404 });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      return json({ error: e instanceof Error ? e.message : String(e) }, status);
    }
  }
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}
