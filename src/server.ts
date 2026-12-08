// Multiplayer rooms: many games at once on one server, each with a room code and invite link,
// so people on other machines can join, claim seats, reconnect after a drop, or watch.
//
// Who can do what in a room:
// - the host (holds the room's host key): change settings, kick, start and stop the game
// - a player (holds their own player token): claim a seat, play, and see only their seat's view
// - a spectator (knows the room code): sees public events only, until the game is over
// Tokens travel in headers (x-player-token, x-host-key), never in URLs the server logs.
// Pages get live updates over server-sent events (GET /api/rooms/:code/stream), read with fetch so the
// same headers apply; each viewer only receives what they may see.
import { randomBytes, randomInt } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { HumanAgent } from "./agents/human.ts";
import { LANGUAGES, PRESETS, totalPlayers } from "./engine/config.ts";
import type { DraftStream, FailureChoice, Game, GameResult, HostFailure, SpeechStream } from "./engine/game.ts";
import { canSee } from "./engine/log.ts";
import type { Team } from "./engine/types.ts";
import { basename } from "node:path";
import { ALL_WRITERS, DEFAULT_MEMORY_WRITERS, collectReflections, type MemorySettings, type MemoryStore } from "./memory.ts";
import { buildGame, resolveRoles, type GameConfig, type Overrides } from "./setup.ts";

/** How long a failed model request waits for the host's choice before the seat makes its default move. */
export const FAILURE_WAIT_MS = 120_000;

export type RoomStatus = "lobby" | "running" | "over";

/** Who a live stream is for. Each gets only what that viewer may see. */
export type WatchMode = { kind: "lobby" } | { kind: "spectator"; id?: string } | { kind: "player"; token: string } | { kind: "moderator" };

interface Watcher {
  mode: WatchMode;
  /** Snapshots also say whether this viewer holds the host key. */
  isHost: boolean;
  send(event: string, data: string): void;
  close(): void;
  last?: string;
}

/** How often each kind of viewer gets a fresh snapshot at most (ms). The moderator's includes every brain, so it is slower. */
const SNAPSHOT_MS = { normal: 40, moderator: 300 };
const SPEECH_MS = 50;
/** Decisions in progress go to the moderator view, batched a little more. */
const DRAFT_MS = 120;
const HEARTBEAT_MS = 8000;
/** Most live streams one room serves at once. */
const MAX_WATCHERS = 300;

export interface RoomSettings {
  language: string;
  /** How many seats are open to people. */
  humanSeats: number;
  /** Seconds a person has for each move; null for no limit. */
  turnSeconds: number | null;
  /** Start as soon as every seat for people is filled. */
  autoStart: boolean;
  /** Let anyone with the room code watch the public side of the game. */
  allowSpectators: boolean;
  /** How many AI players write lessons when the game ends (0 = none; the winners' MVP comes first, the rest are random). */
  memoryWriters: number;
}

export interface RoomOptions {
  config: GameConfig;
  overrides: Overrides;
  humanSeats: number;
  turnSeconds?: number | null;
  autoStart?: boolean;
  allowSpectators?: boolean;
  /** Where to save the finished game log. */
  outDir?: string;
  /** Fixed room code (tests). Random by default. */
  code?: string;
  /** Experience memories: hand saved lessons to some AI players, and ask for new ones when the game ends. */
  memory?: RoomMemory;
}

export interface RoomMemory {
  store: MemoryStore;
  settings: MemorySettings;
  /** How many AI players write lessons when the game ends (0 = none, ALL_WRITERS = all). Default 3. */
  writers?: number;
}

interface Member {
  /** Public id, safe to show to others. */
  id: string;
  /** Secret that proves who this is. Never sent to anyone else. */
  token: string;
  name: string;
  agent: HumanAgent;
  /** Seat claimed in the lobby (0-based), or null to be seated at random. */
  seat: number | null;
  /** Seat id in the running game (P1, P2, ...). */
  seatId?: string;
  lastSeen: number;
}

/** Someone counts as connected if their page polled within this many ms. */
export const CONNECTED_MS = 8000;
const MAX_MEMBERS_NAME = 20;
// No 0/O, 1/I/L: codes are read aloud and typed on phones.
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;

export function newRoomCode(): string {
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function normalizeCode(raw: unknown): string {
  return String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export class Room {
  readonly code: string;
  readonly hostKey = randomBytes(16).toString("hex");
  readonly createdAt = Date.now();
  lastActivity = Date.now();
  endedAt?: number;
  status: RoomStatus = "lobby";
  readonly totalSeats: number;
  settings: RoomSettings;
  /** Path of the saved game log, once the game is over. */
  savedFile?: string;
  /** True while agents write their end-of-game lessons. */
  reflecting = false;
  private members: Member[] = [];
  private memberCounter = 0;
  private spectators = new Map<string, number>();
  private failures = new Map<number, { failure: HostFailure; since: number; resolve: (c: FailureChoice) => void; timer: ReturnType<typeof setTimeout> }>();
  private game?: Game;
  private result?: GameResult;
  private error?: string;
  private watchers = new Set<Watcher>();
  private teams = new Map<string, Team>();
  private timers: { normal?: ReturnType<typeof setTimeout>; moderator?: ReturnType<typeof setTimeout>; speech?: ReturnType<typeof setTimeout>; draft?: ReturnType<typeof setTimeout> } = {};
  private pendingSpeech = new Map<string, SpeechStream>();
  private pendingDraft = new Map<string, DraftStream>();

  constructor(private opts: RoomOptions) {
    this.code = opts.code ?? newRoomCode();
    const { roles, rules } = resolveRoles(opts.config, opts.overrides);
    this.totalSeats = totalPlayers(roles);
    if (!Number.isInteger(opts.humanSeats) || opts.humanSeats < 0 || opts.humanSeats > this.totalSeats) {
      throw new HttpError(400, `Seats for people must be between 0 and ${this.totalSeats}.`);
    }
    this.settings = {
      language: rules.language ?? "en",
      humanSeats: opts.humanSeats,
      turnSeconds: opts.turnSeconds === undefined ? 300 : opts.turnSeconds,
      autoStart: !!opts.autoStart,
      allowSpectators: opts.allowSpectators !== false,
      memoryWriters: opts.memory ? Math.min(opts.memory.writers ?? DEFAULT_MEMORY_WRITERS, ALL_WRITERS) : 0,
    };
  }

  // Kept for callers that think of a room as one game.
  get language(): string {
    return this.settings.language;
  }

  private touch() {
    this.lastActivity = Date.now();
    this.changed();
  }

  private newAgent(name: string): HumanAgent {
    const agent = new HumanAgent(name, this.settings.turnSeconds);
    agent.onChange = () => this.changed();
    return agent;
  }

  private requireLobby() {
    if (this.status !== "lobby") throw new HttpError(409, "The game has already started.");
  }

  private parseSeat(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === "") return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > this.totalSeats) throw new HttpError(400, `Pick a seat from 1 to ${this.totalSeats}.`);
    return n - 1;
  }

  private ensureSeatFree(seat: number | null, except?: Member) {
    if (seat === null) return;
    if (this.members.some((m) => m !== except && m.seat === seat)) throw new HttpError(409, `Seat ${seat + 1} is taken.`);
  }

  join(rawName: unknown, rawSeat?: unknown): { token: string; id: string; name: string } {
    this.requireLobby();
    if (this.members.length >= this.settings.humanSeats) throw new HttpError(409, "All seats for people are taken.");
    const name = String(rawName ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_MEMBERS_NAME);
    if (!name || !/^[\p{L}\p{N} _.-]+$/u.test(name)) throw new HttpError(400, "Pick a name of letters, numbers, spaces, dots or dashes.");
    if (this.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, "That name is taken.");
    const seat = this.parseSeat(rawSeat);
    this.ensureSeatFree(seat);
    const token = randomBytes(16).toString("hex");
    const id = `m${++this.memberCounter}`;
    this.members.push({ id, token, name, seat, agent: this.newAgent(name), lastSeen: Date.now() });
    this.touch();
    if (this.settings.autoStart && this.members.length === this.settings.humanSeats) this.start();
    return { token, id, name };
  }

  private member(token: unknown): Member {
    const m = typeof token === "string" && token ? this.members.find((x) => x.token === token) : undefined;
    if (!m) throw new HttpError(401, "Unknown player. Join the room first.");
    m.lastSeen = Date.now();
    return m;
  }

  claimSeat(token: unknown, rawSeat: unknown) {
    const m = this.member(token);
    this.requireLobby();
    const seat = this.parseSeat(rawSeat);
    this.ensureSeatFree(seat, m);
    m.seat = seat;
    this.touch();
    return { ok: true, seat: seat === null ? null : seat + 1 };
  }

  leave(token: unknown) {
    const m = this.member(token);
    this.requireLobby();
    this.remove(m);
    return { ok: true };
  }

  kick(memberId: unknown) {
    this.requireLobby();
    const m = this.members.find((x) => x.id === memberId);
    if (!m) throw new HttpError(404, "No such player.");
    this.remove(m);
    return { ok: true };
  }

  private remove(m: Member) {
    m.agent.cancel();
    this.members = this.members.filter((x) => x !== m);
    this.touch();
  }

  /** Host changes settings while the room is still a lobby. */
  configure(patch: Record<string, unknown>) {
    this.requireLobby();
    const s = { ...this.settings };
    if (typeof patch.language === "string" && patch.language.trim()) s.language = patch.language.trim().slice(0, 40);
    if (patch.humanSeats !== undefined) {
      const n = Number(patch.humanSeats);
      if (!Number.isInteger(n) || n < 1 || n > this.totalSeats) throw new HttpError(400, `Seats for people must be between 1 and ${this.totalSeats}.`);
      if (n < this.members.length) throw new HttpError(409, `${this.members.length} people have already joined.`);
      s.humanSeats = n;
    }
    if (patch.turnSeconds !== undefined) {
      const n = patch.turnSeconds === null ? 0 : Math.trunc(Number(patch.turnSeconds));
      if (!Number.isFinite(n) || n < 0 || n > 3600) throw new HttpError(400, "Seconds per move must be from 0 (no limit) to 3600.");
      s.turnSeconds = n > 0 ? n : null;
    }
    if (patch.autoStart !== undefined) s.autoStart = !!patch.autoStart;
    if (patch.allowSpectators !== undefined) s.allowSpectators = !!patch.allowSpectators;
    if (patch.memoryWriters !== undefined) {
      if (!this.opts.memory) throw new HttpError(400, "Memories are not set up on this server.");
      const n = Number(patch.memoryWriters);
      if (!Number.isInteger(n) || n < 0) throw new HttpError(400, "The number of AI players who write lessons must be a whole number from 0.");
      s.memoryWriters = Math.min(n, ALL_WRITERS);
    }
    this.settings = s;
    for (const m of this.members) m.agent = this.newAgent(m.name);
    this.touch();
    if (s.autoStart && this.members.length === s.humanSeats && s.humanSeats > 0) this.start();
    return { ok: true, settings: this.settings };
  }

  start(language?: unknown): void {
    this.requireLobby();
    if (typeof language === "string" && language.trim()) this.settings.language = language.trim().slice(0, 40);
    const { game } = buildGame(this.opts.config, {
      ...this.opts.overrides,
      language: this.settings.language,
      humans: this.members.map((m) => ({ agent: m.agent, name: m.name, seat: m.seat })),
      ...(this.opts.memory && this.opts.memory.settings.agents > 0 ? { memories: { pool: this.opts.memory.store.list(), settings: this.opts.memory.settings } } : {}),
    });
    this.game = game;
    const view = game.result();
    for (const m of this.members) m.seatId = view.players.find((p) => p.agent === m.agent.label)?.id;
    for (const p of view.players) this.teams.set(p.id, p.team);
    game.log.onEvent(() => this.changed());
    game.onStream((st) => this.onSpeech(st));
    game.onDraft((d) => this.onDraft(d));
    // A model request that keeps failing after the automatic retries waits for the host (or the
    // admin) to choose retry / skip / stop. Unanswered, it skips after FAILURE_WAIT_MS.
    game.onFailure(
      (f) =>
        new Promise<FailureChoice>((resolve) => {
          const timer = setTimeout(() => this.answerFailure(f.id, "skip"), FAILURE_WAIT_MS);
          this.failures.set(f.id, { failure: f, since: Date.now(), resolve, timer });
          this.changed();
        }),
    );
    this.status = "running";
    this.touch();
    game
      .run()
      .then(async (result) => {
        this.result = result;
        this.finish();
        const save = async () => {
          if (!this.opts.outDir) return;
          await mkdir(this.opts.outDir, { recursive: true });
          this.savedFile ??= `${this.opts.outDir}/game-${new Date().toISOString().replace(/[:.]/g, "-")}-${this.code}-seed${result.seed}.json`;
          await Bun.write(this.savedFile, JSON.stringify(result, null, 2));
        };
        await save();
        if (this.opts.memory && this.settings.memoryWriters > 0) {
          this.reflecting = true;
          this.changed();
          try {
            result.reflections = await collectReflections(game, result, this.opts.memory.store, {
              writers: this.settings.memoryWriters,
              ...(this.savedFile ? { source: basename(this.savedFile) } : {}),
            });
            await save();
          } finally {
            this.reflecting = false;
          }
        }
        this.changed();
      })
      .catch((e) => {
        this.error = e instanceof Error ? e.message : String(e);
        this.finish();
      });
  }

  private finish() {
    this.status = "over";
    this.endedAt = Date.now();
    this.touch();
  }

  /** What anyone with the room code may see. */
  lobby() {
    const now = Date.now();
    for (const [id, at] of this.spectators) if (now - at > CONNECTED_MS && !this.streamingSpectator(id)) this.spectators.delete(id);
    return {
      code: this.code,
      languages: LANGUAGES,
      status: this.status,
      totalSeats: this.totalSeats,
      humanSeats: this.settings.humanSeats,
      settings: this.settings,
      /** Whether this server keeps memories, so the host can choose who writes lessons. */
      memories: !!this.opts.memory,
      members: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        seat: m.seat === null ? null : m.seat + 1,
        connected: now - m.lastSeen < CONNECTED_MS || this.streaming(m.token),
      })),
      joined: this.members.map((m) => m.name),
      spectators: this.spectators.size,
      language: this.settings.language,
      autoStart: this.settings.autoStart,
      reflecting: this.reflecting,
      error: this.error,
    };
  }

  /** What one person may see: exactly the view their seat's agent would get. */
  state(token: unknown) {
    const m = this.member(token);
    const base = { ...this.lobby(), you: { id: m.id, name: m.name, seat: m.seatId ?? null, claimedSeat: m.seat === null ? null : m.seat + 1 } };
    if (this.status === "lobby" || !this.game || !m.seatId) return base;
    if (this.status === "over" && this.result) return { ...base, view: this.game.viewFor(m.seatId), result: this.result };
    return { ...base, view: this.game.viewFor(m.seatId), turn: m.agent.currentTurn(), notes: m.agent.notes };
  }

  act(token: unknown, turnId: unknown, decision: unknown) {
    const m = this.member(token);
    if (this.status !== "running") throw new HttpError(409, "The game is not running.");
    if (!decision || typeof decision !== "object") throw new HttpError(400, "Missing decision.");
    try {
      m.agent.submit(Number(turnId), decision as Record<string, unknown>);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : String(e));
    }
    this.touch();
    return { ok: true };
  }

  /** Public view for spectators: public events only until the game ends, then everything. */
  spectate(viewerId?: unknown) {
    if (!this.settings.allowSpectators) throw new HttpError(403, "The host has turned off watching for this room.");
    if (typeof viewerId === "string" && /^[\w-]{8,64}$/.test(viewerId) && (this.spectators.has(viewerId) || this.spectators.size < 500)) {
      this.spectators.set(viewerId, Date.now());
    }
    if (!this.game) return { ...this.lobby(), events: [] };
    if (this.status === "over" && this.result) return { ...this.lobby(), result: this.result };
    const r = this.game.result();
    return {
      ...this.lobby(),
      players: r.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, alive: p.alive })),
      events: r.events.filter((e) => e.visibility.kind === "public"),
      sayTokens: this.game.sayTokensFor("public"),
    };
  }

  /** Everything, live: every role, every event and every player's reasoning. For the server admin only. */
  moderate() {
    if (!this.game) return { ...this.lobby(), result: null };
    return { ...this.lobby(), result: this.result ?? this.game.result(), savedFile: this.savedFile ?? null, failures: this.failureList() };
  }

  /** Model requests waiting for the host's choice, oldest first. Errors only, no game secrets. */
  failureList() {
    return [...this.failures.values()].map(({ failure: f, since }) => ({
      id: f.id,
      player: f.player,
      name: f.name,
      kind: f.kind,
      day: f.day,
      model: f.model,
      error: f.error,
      attempts: f.attempts,
      retryable: f.retryable,
      since,
      deadline: since + FAILURE_WAIT_MS,
    }));
  }

  /** The host's answer to a failed request: "retry", "skip" (default move) or "stop" (end the game). */
  answerFailure(id: unknown, choice: unknown) {
    const entry = this.failures.get(Number(id));
    if (!entry) throw new HttpError(409, "That request is no longer waiting.");
    if (choice !== "retry" && choice !== "skip" && choice !== "stop") throw new HttpError(400, 'choice must be "retry", "skip" or "stop".');
    clearTimeout(entry.timer);
    this.failures.delete(entry.failure.id);
    entry.resolve(choice);
    this.changed();
    return { ok: true };
  }

  /** Stop a running game before its next move, or close the lobby. */
  stop() {
    if (this.status === "over") return;
    if (this.game) this.game.stop();
    else {
      this.error = "The host closed the room.";
      this.finish();
    }
    this.shutdown();
  }

  shutdown() {
    for (const m of this.members) m.agent.cancel();
    for (const id of [...this.failures.keys()]) this.answerFailure(id, "stop");
  }

  // ---------- live streams (server-sent events) ----------

  private streaming(token: string): boolean {
    for (const w of this.watchers) if (w.mode.kind === "player" && w.mode.token === token) return true;
    return false;
  }

  private streamingSpectator(id: string): boolean {
    for (const w of this.watchers) if (w.mode.kind === "spectator" && w.mode.id === id) return true;
    return false;
  }

  /** What only the room's host gets on top of their normal view: requests waiting for their choice. */
  hostExtras(isHost: boolean) {
    return isHost && this.failures.size ? { failures: this.failureList() } : {};
  }

  private snapshot(w: Watcher): unknown {
    switch (w.mode.kind) {
      case "lobby":
        return { ...this.lobby(), isHost: w.isHost, ...this.hostExtras(w.isHost) };
      case "spectator":
        return { ...this.spectate(w.mode.id), isHost: w.isHost, ...this.hostExtras(w.isHost) };
      case "player":
        return { ...this.state(w.mode.token), isHost: w.isHost, ...this.hostExtras(w.isHost) };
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
        for (const w of this.watchers) if ((w.mode.kind === "moderator") === (kind === "moderator")) this.sendSnapshot(w);
      }, SNAPSHOT_MS[kind]);
    }
  }

  private sendSnapshot(w: Watcher) {
    let data: string;
    try {
      data = JSON.stringify(this.snapshot(w));
    } catch (e) {
      // A player removed from the room: tell them once and end their stream.
      data = JSON.stringify({ error: e instanceof Error ? e.message : String(e) });
      if (e instanceof HttpError && e.status === 401) {
        w.send("state", data);
        w.close();
        return;
      }
    }
    if (data === w.last) return;
    w.last = data;
    w.send("state", data);
  }

  /** May this viewer see this speech while it is being written? Same rule as for the finished speech. */
  private canView(mode: WatchMode, st: SpeechStream): boolean {
    if (mode.kind === "moderator") return true;
    if (mode.kind === "spectator") return this.settings.allowSpectators && st.visibility.kind === "public";
    if (mode.kind !== "player") return false;
    const m = this.members.find((x) => x.token === mode.token);
    if (!m?.seatId) return false;
    return canSee(st.visibility, m.seatId, this.teams.get(m.seatId) ?? "village");
  }

  private onSpeech(st: SpeechStream) {
    if (!this.watchers.size) return;
    const key = `${st.actor}:${st.kind}`;
    if (st.done) {
      // Send what is pending for this speaker first, then the end marker, right away.
      const last = this.pendingSpeech.get(key);
      this.pendingSpeech.delete(key);
      if (last) this.sendSpeech(last);
      this.sendSpeech(st);
      return;
    }
    this.pendingSpeech.set(key, st);
    if (this.timers.speech) return;
    this.timers.speech = setTimeout(() => {
      this.timers.speech = undefined;
      const all = [...this.pendingSpeech.values()];
      this.pendingSpeech.clear();
      for (const p of all) this.sendSpeech(p);
    }, SPEECH_MS);
  }

  private onDraft(d: DraftStream) {
    if (![...this.watchers].some((w) => w.mode.kind === "moderator")) return;
    const key = `${d.actor}:${d.kind}`;
    if (d.done || (!d.text && !d.thinking)) {
      // Starts and ends go out right away, after anything pending for the same decision.
      const last = this.pendingDraft.get(key);
      this.pendingDraft.delete(key);
      if (last && !d.done) this.sendDraft(last);
      this.sendDraft(d);
      return;
    }
    this.pendingDraft.set(key, d);
    if (this.timers.draft) return;
    this.timers.draft = setTimeout(() => {
      this.timers.draft = undefined;
      const all = [...this.pendingDraft.values()];
      this.pendingDraft.clear();
      for (const p of all) this.sendDraft(p);
    }, DRAFT_MS);
  }

  /** Decisions in progress hold private replies, so only the moderator view gets them. */
  private sendDraft(d: DraftStream) {
    const data = JSON.stringify({ actor: d.actor, speaker: d.speaker, kind: d.kind, day: d.day, text: d.text.slice(-6000), thinking: d.thinking.slice(-6000), done: d.done });
    for (const w of this.watchers) if (w.mode.kind === "moderator") w.send("draft", data);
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
  stream(mode: WatchMode, signal?: AbortSignal, isHost = false): Response {
    if (mode.kind === "player") this.member(mode.token);
    if (mode.kind === "spectator" && !this.settings.allowSpectators) throw new HttpError(403, "The host has turned off watching for this room.");
    if (this.watchers.size >= MAX_WATCHERS) throw new HttpError(503, "Too many people are watching this room.");
    const enc = new TextEncoder();
    let watcher: Watcher | undefined;
    let beat: ReturnType<typeof setInterval> | undefined;
    const cleanup = () => {
      if (beat) clearInterval(beat);
      if (watcher && this.watchers.delete(watcher)) {
        // Leaving counts as activity: last seen now, so presence fades out after CONNECTED_MS.
        if (watcher.mode.kind === "player") {
          const token = watcher.mode.token;
          const m = this.members.find((x) => x.token === token);
          if (m) m.lastSeen = Date.now();
        }
        this.changed();
        setTimeout(() => this.changed(), CONNECTED_MS + 100);
      }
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
          isHost,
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
        if (mode.kind === "spectator" && mode.id) this.spectators.set(mode.id, Date.now());
        this.watchers.add(watcher);
        write("retry: 2000\n\n");
        this.sendSnapshot(watcher);
        this.changed();
        beat = setInterval(() => write(": ping\n\n"), HEARTBEAT_MS);
        signal?.addEventListener("abort", () => watcher?.close());
      },
      cancel: cleanup,
    });
    return new Response(body, {
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive" },
    });
  }

  /** End every live stream. Browsers reconnect by themselves. */
  closeStreams() {
    for (const w of [...this.watchers]) w.close();
  }
}

export interface RoomServerOptions {
  /** Config for rooms people create from the home page (providers, models, defaults). */
  config?: GameConfig;
  /** Overrides applied to rooms people create (e.g. bots: true). */
  overrides?: Overrides;
  /** Anyone may create rooms without the create key. AI seats then spend this server's API credits. */
  open?: boolean;
  /** Key that lets a person create rooms when the server is not open. Random by default. */
  createKey?: string;
  maxRooms?: number;
  outDir?: string;
  /** Base URL to put in invite links (e.g. a tunnel or the LAN address), instead of the address the host used. */
  publicUrl?: string;
  /** Addresses other machines can probably reach this server on, used for invite links when the host is on localhost. */
  lanUrls?: string[];
  /** Memory settings for rooms people create from the start page. */
  memory?: RoomMemory;
}

/** How long a finished room, or a lobby nobody touches, stays around. */
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_BODY = 64 * 1024;

export class RoomServer {
  readonly createKey: string;
  private rooms = new Map<string, Room>();

  constructor(private opts: RoomServerOptions = {}) {
    this.createKey = opts.createKey ?? randomBytes(12).toString("hex");
  }

  get size() {
    return this.rooms.size;
  }

  get(code: unknown): Room | undefined {
    return this.rooms.get(normalizeCode(code));
  }

  list(): Room[] {
    return [...this.rooms.values()];
  }

  /** Create a room from code (the CLI and the admin app use this). */
  create(opts: Omit<RoomOptions, "code" | "outDir"> & { code?: string }): Room {
    this.sweep();
    if (this.rooms.size >= (this.opts.maxRooms ?? 50)) throw new HttpError(503, "This server has too many rooms open. Try again later.");
    let code = opts.code;
    while (!code || this.rooms.has(code)) code = newRoomCode();
    const room = new Room({ ...opts, code, outDir: this.opts.outDir });
    this.rooms.set(room.code, room);
    return room;
  }

  /** Room created by a person from the home page. */
  private createFromRequest(body: Record<string, unknown>) {
    if (!this.opts.open && body.createKey !== this.createKey) throw new HttpError(403, "Creating rooms on this server needs the create link from whoever runs it.");
    const preset = String(body.preset ?? "");
    if (!PRESETS[preset]) throw new HttpError(400, `Pick a table size: ${Object.keys(PRESETS).join(", ")}.`);
    const humanSeats = Math.trunc(Number(body.humanSeats ?? 1));
    if (!Number.isInteger(humanSeats) || humanSeats < 1) throw new HttpError(400, "A room needs at least one seat for people.");
    const turn = body.turnSeconds === undefined ? 300 : Math.trunc(Number(body.turnSeconds));
    if (!Number.isFinite(turn) || turn < 0 || turn > 3600) throw new HttpError(400, "Seconds per move must be from 0 (no limit) to 3600.");
    const language = typeof body.language === "string" && body.language.trim() ? body.language.trim().slice(0, 40) : "en";
    const room = this.create({
      config: { ...(this.opts.config ?? {}), preset, roles: undefined },
      overrides: { ...(this.opts.overrides ?? {}), preset, language },
      humanSeats,
      turnSeconds: turn > 0 ? turn : null,
      allowSpectators: body.allowSpectators !== false,
      memory: this.opts.memory,
    });
    const out: { code: string; hostKey: string; token?: string; id?: string } = { code: room.code, hostKey: room.hostKey };
    if (typeof body.name === "string" && body.name.trim()) {
      try {
        Object.assign(out, room.join(body.name));
      } catch (e) {
        this.rooms.delete(room.code);
        throw e;
      }
    }
    return out;
  }

  /** Drop finished rooms and abandoned lobbies. Running games are never dropped. */
  sweep(now = Date.now()) {
    for (const [code, r] of this.rooms) {
      const stale = r.status === "over" ? now - (r.endedAt ?? r.lastActivity) > ROOM_TTL_MS : r.status === "lobby" && now - r.lastActivity > ROOM_TTL_MS;
      if (stale) {
        r.shutdown();
        r.closeStreams();
        this.rooms.delete(code);
      }
    }
  }

  remove(code: string) {
    const r = this.rooms.get(code);
    r?.stop();
    r?.closeStreams();
    this.rooms.delete(code);
  }

  /** Base URL for invite links, as seen from the request. */
  inviteBase(req: Request): string {
    if (this.opts.publicUrl) return this.opts.publicUrl.replace(/\/+$/, "");
    const url = new URL(req.url);
    const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(url.hostname);
    if (local && this.opts.lanUrls?.length) return this.opts.lanUrls[0]!.replace(/\/+$/, "");
    return url.origin;
  }

  serverInfo(req: Request) {
    return {
      open: !!this.opts.open,
      inviteBase: this.inviteBase(req),
      presets: Object.entries(PRESETS).map(([key, p]) => ({ key, name: p.name, players: totalPlayers(p.roles) })),
      languages: LANGUAGES,
    };
  }

  private room(code: string): Room {
    const r = this.rooms.get(code);
    if (!r) throw new HttpError(404, "No room with that code. Check the code, or the room may have closed.");
    return r;
  }

  /** Handles /api/server, /api/rooms... Returns null for paths it does not own. */
  async handleApi(req: Request): Promise<Response | null> {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path !== "/api/server" && !path.startsWith("/api/rooms")) return null;
    try {
      let body: Record<string, unknown> = {};
      if (req.method === "POST") {
        if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) throw new HttpError(413, "Request too large.");
        const text = await req.text();
        if (text.length > MAX_BODY) throw new HttpError(413, "Request too large.");
        try {
          body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
        } catch {
          throw new HttpError(400, "Bad JSON.");
        }
        if (!body || typeof body !== "object") body = {};
      }
      if (req.method === "GET" && path === "/api/server") return json(this.serverInfo(req));
      if (req.method === "POST" && path === "/api/rooms") return json(this.createFromRequest(body));
      const m = path.match(/^\/api\/rooms\/([A-Za-z0-9]{1,12})(?:\/([a-z]+))?$/);
      if (!m) throw new HttpError(404, "Not found");
      const room = this.room(normalizeCode(m[1]));
      const token = req.headers.get("x-player-token");
      const isHost = req.headers.get("x-host-key") === room.hostKey;
      const host = () => {
        if (!isHost) throw new HttpError(403, "Only the host can do that.");
      };
      switch (`${req.method} ${m[2] ?? ""}`) {
        case "GET ":
          return json({ ...room.lobby(), isHost, ...room.hostExtras(isHost) });
        case "POST join":
          return json(room.join(body.name, body.seat));
        case "POST seat":
          return json(room.claimSeat(token, body.seat));
        case "POST leave":
          return json(room.leave(token));
        case "GET state":
          return json({ ...room.state(token), isHost, ...room.hostExtras(isHost) });
        case "POST act":
          return json(room.act(token, body.turnId, body.decision));
        case "GET spectate":
          return json({ ...room.spectate(req.headers.get("x-spectator-id")), isHost, ...room.hostExtras(isHost) });
        case "GET stream": {
          const spectatorId = req.headers.get("x-spectator-id");
          const mode: WatchMode = token
            ? { kind: "player", token }
            : url.searchParams.has("spectate")
              ? { kind: "spectator", id: spectatorId && /^[\w-]{8,64}$/.test(spectatorId) ? spectatorId : undefined }
              : { kind: "lobby" };
          return room.stream(mode, req.signal, isHost);
        }
        case "POST settings":
          host();
          return json(room.configure(body));
        case "POST kick":
          host();
          return json(room.kick(body.member));
        case "POST start":
          host();
          room.start(body.language);
          return json({ ok: true });
        case "POST stop":
          host();
          room.stop();
          return json({ ok: true });
        case "POST failure":
          host();
          return json(room.answerFailure(body.id, body.choice));
      }
      throw new HttpError(404, "Not found");
    } catch (e) {
      return errorResponse(e);
    }
  }

  /** Full handler for `werewolf serve`: the API. The pages are routes of the web server (see src/pages.ts). */
  async handle(req: Request): Promise<Response> {
    const api = await this.handleApi(req);
    if (api) return api;
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    return new Response("Not found", { status: 404 });
  }

  shutdown() {
    for (const r of this.rooms.values()) r.shutdown();
  }
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

export function errorResponse(e: unknown): Response {
  const status = e instanceof HttpError ? e.status : 500;
  return json({ error: e instanceof Error ? e.message : String(e) }, status);
}
