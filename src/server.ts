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
import { LANGUAGES, PRESETS, SHERIFF_VOTE_SECRECY, totalPlayers } from "./engine/config.ts";
import { MAX_STYLE_CHARS, SPEAKING_STYLES, cleanStyle, type DraftStream, type FailureChoice, type Game, type GameResult, type HostFailure, type SpeechStream } from "./engine/game.ts";
import { canSee } from "./engine/log.ts";
import { channelTeam } from "./engine/roles.ts";
import type { SheriffVoteSecrecy, Team } from "./engine/types.ts";
import { basename } from "node:path";
import { ALL_WRITERS, DEFAULT_MEMORY_WRITERS, collectReflections, type MemorySettings, type MemoryStore } from "./memory.ts";
import { STAND_IN_BOT, activePool, buildGame, poolTotal, resolveRoles, type PoolEntry, standInAgent, standInModels, type GameConfig, type Overrides } from "./setup.ts";
import { NAME_CHOICES, isNameChoice } from "./engine/names.ts";
import { resultCost } from "./providers/pricing.ts";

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
  /** Which name list AI players get: "auto" (follows the language), a language code, or "mixed". */
  playerNames: string;
  /** How many seats are open to people. */
  humanSeats: number;
  /** Seconds a person has for each move; null for no limit. */
  turnSeconds: number | null;
  /** Start as soon as every seat for people is filled. */
  autoStart: boolean;
  /** Let anyone with the room code watch the public side of the game. */
  allowSpectators: boolean;
  /** Secret day votes: only the tally is public. */
  anonymousVotes: boolean;
  /** Day 1 sheriff election. */
  sheriff: boolean;
  /** Secret sheriff election votes: "follow" uses anonymousVotes, "on"/"off" override it. */
  anonymousSheriffVotes: SheriffVoteSecrecy;
  /** Wolves may kill nobody at night (空刀). */
  wolfSkipKill: boolean;
  /** Wolves may attack a fellow wolf or themselves (自刀). */
  wolfSelfKnife: boolean;
  /** How many AI players write lessons when the game ends (0 = none; the winners' MVP comes first, the rest are random). */
  memoryWriters: number;
  /** Personality per AI player, in AI-player order ("" = a random preset). Only the first (seats - humanSeats) are used. */
  personalities: string[];
  /** When a person leaves or loses their connection mid-game, an AI plays their seat until they come back. */
  aiTakeover: boolean;
  /** Seconds a person may be disconnected before the AI takes over (leaving takes effect at once). */
  takeoverSeconds: number;
  /** Model for the stand-in ("provider/model", or "bot"); "" picks the model most AI seats use. */
  takeoverModel: string;
  /** People without a seat may take over a seat an AI is playing; the handover happens when the round ends. */
  seatTakeover: boolean;
  /**
   * Model pool for the AI seats: each model fills as many seats as its count, shuffled at game start.
   * Seats beyond the counts draw from the pool at random. null: the AI seats use the models from the setup.
   */
  modelPool: { model: string; count: number }[] | null;
}

/** Defaults for AI stand-ins. */
export const DEFAULT_TAKEOVER_SECONDS = 60;
export const MAX_TAKEOVER_SECONDS = 600;
const PRESENCE_CHECK_MS = 1000;

export interface StandInOptions {
  enabled?: boolean;
  seconds?: number;
  model?: string;
}

export interface RoomOptions {
  config: GameConfig;
  overrides: Overrides;
  humanSeats: number;
  turnSeconds?: number | null;
  autoStart?: boolean;
  allowSpectators?: boolean;
  anonymousVotes?: boolean;
  sheriff?: boolean;
  anonymousSheriffVotes?: SheriffVoteSecrecy;
  /** Where to save the finished game log. */
  outDir?: string;
  /** Fixed room code (tests). Random by default. */
  code?: string;
  /** Experience memories: hand saved lessons to some AI players, and ask for new ones when the game ends. */
  memory?: RoomMemory;
  /** AI stand-ins for people who leave mid-game. On by default. */
  standIn?: StandInOptions;
  /** Let people without a seat take over AI seats between rounds. On by default. */
  seatTakeover?: boolean;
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
  /** Why an AI plays this seat now: they left ("quit") or their connection dropped. Null while they play. */
  away: null | "quit" | "disconnected";
  /** An AI seat this person asked to take over; theirs when the round ends. */
  pendingSeat: string | null;
  /** Ever had a seat in this game. Such a person has seen that seat's secrets, so may not take another. */
  seated: boolean;
  /** Their seat went to someone else while an AI was playing it. */
  lostSeat: boolean;
}

/** Someone counts as connected if their page polled within this many ms. */
export const CONNECTED_MS = 8000;
const MAX_MEMBERS_NAME = 20;
// No 0/O, 1/I/L: codes are read aloud and typed on phones.
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;

function clampTakeover(n: number): number {
  return Number.isFinite(n) ? Math.min(MAX_TAKEOVER_SECONDS, Math.max(0, Math.trunc(n))) : DEFAULT_TAKEOVER_SECONDS;
}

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
      playerNames: isNameChoice(rules.playerNames) ? rules.playerNames : "auto",
      humanSeats: opts.humanSeats,
      turnSeconds: opts.turnSeconds === undefined ? 300 : opts.turnSeconds,
      autoStart: !!opts.autoStart,
      allowSpectators: opts.allowSpectators !== false,
      anonymousVotes: opts.anonymousVotes ?? rules.anonymousVotes ?? false,
      sheriff: opts.sheriff ?? rules.sheriff ?? false,
      anonymousSheriffVotes: sheriffSecrecy(opts.anonymousSheriffVotes ?? rules.anonymousSheriffVotes) ?? "follow",
      wolfSkipKill: rules.wolfSkipKill ?? true,
      wolfSelfKnife: rules.wolfSelfKnife ?? true,
      memoryWriters: opts.memory ? Math.min(opts.memory.writers ?? DEFAULT_MEMORY_WRITERS, ALL_WRITERS) : 0,
      personalities: Array.from({ length: this.totalSeats }, (_, i) => cleanStyle(opts.overrides.personalities?.[i] ?? opts.config.players?.[i]?.personality ?? "")),
      aiTakeover: opts.standIn?.enabled !== false,
      takeoverSeconds: clampTakeover(opts.standIn?.seconds ?? DEFAULT_TAKEOVER_SECONDS),
      takeoverModel: "",
      seatTakeover: opts.seatTakeover !== false,
      modelPool: null,
    };
    const pool = activePool(opts.config, opts.overrides);
    if (pool.length) this.settings.modelPool = this.poolModels().map((model) => ({ model, count: pool.filter((e) => e.model === model).reduce((a, e) => a + e.count, 0) }));
    // The server's own choice (CLI flag or admin setup) is trusted and joins the list.
    if (opts.standIn?.model) this.settings.takeoverModel = opts.standIn.model.trim();
  }

  /** Models the host can pick for stand-ins, most used first; the scripted bot is always last. */
  takeoverModels(): string[] {
    const list = standInModels(this.opts.config, this.opts.overrides);
    const own = this.opts.standIn?.model?.trim();
    return own && !list.includes(own) ? [own, ...list] : list;
  }

  /** Models the host can put in the model pool: the room's own AI models (pool first) and the scripted bot. */
  poolModels(): string[] {
    const pool = activePool(this.opts.config, this.opts.overrides).map((e) => e.model);
    return [...new Set([...pool, ...this.takeoverModels()])];
  }

  /** The pool for buildGame: the host's counts, with each model's effort and fast mode from the setup. */
  private poolForGame(): PoolEntry[] | null {
    if (!this.settings.modelPool) return null;
    const setup = activePool(this.opts.config, this.opts.overrides);
    const out: PoolEntry[] = [];
    for (const { model, count } of this.settings.modelPool) {
      if (count <= 0) continue;
      const own = setup.filter((e) => e.model === model);
      if (!own.length) {
        const p = (this.opts.config.players ?? []).find((x) => x.model === model);
        out.push({ model, count, ...(p?.effort ? { effort: p.effort } : {}), ...(p?.fast ? { fast: true } : {}) });
        continue;
      }
      // The setup may list a model twice (say, at two efforts): share the host's count out in the same proportion.
      const total = own.reduce((a, e) => a + e.count, 0);
      let left = count;
      own.forEach((e, k) => {
        const c = k === own.length - 1 ? left : Math.round((count * e.count) / total);
        left -= c;
        if (c > 0) out.push({ ...e, count: c });
      });
    }
    return out;
  }

  private checkPool(raw: unknown, aiSeats: number): { model: string; count: number }[] | null {
    if (raw === null || raw === false) return null;
    if (!Array.isArray(raw)) throw new HttpError(400, "modelPool must be a list of {model, count}, or null.");
    const allowed = this.poolModels();
    const counts = new Map<string, number>();
    for (const item of raw.slice(0, 50)) {
      const e = (item ?? {}) as Record<string, unknown>;
      const model = String(e.model ?? "").trim();
      if (!allowed.includes(model)) throw new HttpError(400, "Pick pool models from this room's AI models, or the scripted bot.");
      const n = Number(e.count);
      if (!Number.isInteger(n) || n < 0) throw new HttpError(400, `The count for ${model} must be a whole number of 0 or more.`);
      counts.set(model, (counts.get(model) ?? 0) + n);
    }
    const list = allowed.map((model) => ({ model, count: counts.get(model) ?? 0 }));
    const total = poolTotal(list);
    if (total > aiSeats) throw new HttpError(400, `The model pool has ${total} models for ${aiSeats} AI seats.`);
    if (total === 0) throw new HttpError(400, "Put at least one model in the pool, or turn the pool off.");
    return list;
  }

  private checkTakeoverModel(raw: unknown): string {
    const m = String(raw ?? "").trim();
    if (!m) return "";
    if (!this.takeoverModels().includes(m)) throw new HttpError(400, "Pick a stand-in model from this room's AI models, or the scripted bot.");
    return m;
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

  private checkName(rawName: unknown): string {
    const name = String(rawName ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_MEMBERS_NAME);
    if (!name || !/^[\p{L}\p{N} _.-]+$/u.test(name)) throw new HttpError(400, "Pick a name of letters, numbers, spaces, dots or dashes.");
    if (this.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, "That name is taken.");
    // Mid-game a newcomer may not take the name of a seat at the table either.
    if (this.game && this.game.result().players.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, "That name is taken.");
    return name;
  }

  join(rawName: unknown, rawSeat?: unknown): { token: string; id: string; name: string } {
    this.requireLobby();
    if (this.members.length >= this.settings.humanSeats) throw new HttpError(409, "All seats for people are taken.");
    const name = this.checkName(rawName);
    const seat = this.parseSeat(rawSeat);
    this.ensureSeatFree(seat);
    const token = randomBytes(16).toString("hex");
    const id = `m${++this.memberCounter}`;
    this.members.push({ id, token, name, seat, agent: this.newAgent(name), lastSeen: Date.now(), away: null, pendingSeat: null, seated: false, lostSeat: false });
    this.touch();
    if (this.settings.autoStart && this.members.length === this.settings.humanSeats) this.start();
    return { token, id, name };
  }

  private member(token: unknown): Member {
    const m = typeof token === "string" && token ? this.members.find((x) => x.token === token) : undefined;
    if (!m) throw new HttpError(401, "Unknown player. Join the room first.");
    m.lastSeen = Date.now();
    // Back after a dropped connection: the seat is theirs again. Someone who chose to leave presses "take my seat back".
    if (m.away === "disconnected") this.handBack(m);
    return m;
  }

  // ---------- AI stand-ins for people who leave ----------

  private presenceTimer?: ReturnType<typeof setInterval>;

  private connected(m: Member, now = Date.now()): boolean {
    return now - m.lastSeen < CONNECTED_MS || this.streaming(m.token);
  }

  /** Every second while a game runs: hand the seats of people gone too long to an AI. */
  private checkPresence() {
    if (this.status !== "running" || !this.game) return;
    const now = Date.now();
    for (const m of this.members) {
      if (!m.seatId || m.away || this.connected(m, now)) continue;
      if (now - m.lastSeen >= Math.max(this.settings.takeoverSeconds * 1000, CONNECTED_MS)) this.takeOver(m, "disconnected");
    }
  }

  private takeOver(m: Member, why: "quit" | "disconnected") {
    if (!this.game || !m.seatId || this.status !== "running") return;
    if (m.away) {
      m.away = why === "quit" ? "quit" : m.away;
      return;
    }
    if (!this.settings.aiTakeover) {
      // No stand-in: the seat's moves time out to the safe default, as before.
      if (why === "quit") m.away = "quit";
      return;
    }
    const models = this.takeoverModels();
    const model = this.settings.takeoverModel || models[0] || STAND_IN_BOT;
    const seed = (this.game.result().seed ?? 0) + Number(m.seatId.slice(1)) * 7919;
    m.away = why;
    m.agent.takeOver(standInAgent(this.opts.config, this.opts.overrides, model, seed));
    this.game.noteStandIn(m.seatId, true);
    this.touch();
  }

  private handBack(m: Member) {
    const wasPlaying = m.agent.away;
    m.away = null;
    if (!wasPlaying) return;
    m.agent.handBack();
    if (this.status === "running" && this.game && m.seatId) this.game.noteStandIn(m.seatId, false);
    this.touch();
  }

  // ---------- people taking over AI seats ----------

  /** Seats an AI plays that a person could take over now: original AI seats and stand-ins, still in the game, not yet asked for. */
  openSeats(): { id: string; name: string }[] {
    if (this.status !== "running" || !this.game || !this.settings.seatTakeover) return [];
    const requested = new Set(this.members.map((m) => m.pendingSeat).filter(Boolean));
    const ai = this.aiSeats();
    return this.game
      .result()
      .players.filter((p) => ai.has(p.id) && !requested.has(p.id))
      .map((p) => ({ id: p.id, name: p.name }));
  }

  /** Seats in the game that an AI plays right now. */
  private aiSeats(): Set<string> {
    const game = this.game;
    if (!game) return new Set();
    const owners = new Map(this.members.filter((m) => m.seatId).map((m) => [m.seatId!, m]));
    return new Set(
      game
        .result()
        .players.filter((p) => game.inGame(p.id))
        .filter((p) => {
          const owner = owners.get(p.id);
          return !owner || owner.agent.away;
        })
        .map((p) => p.id),
    );
  }

  /**
   * Ask to take over an AI seat. Someone new gives a name and gets a player token; nobody who has had a
   * seat in this game may (they know that seat's secrets). The seat changes hands when the round ends.
   */
  requestSeat(token: unknown, body: Record<string, unknown>) {
    if (this.status !== "running" || !this.game) throw new HttpError(409, "Seats can only be taken over while a game runs.");
    let m = typeof token === "string" && token ? this.member(token) : undefined;
    if (m && body.cancel) {
      m.pendingSeat = null;
      this.touch();
      return { ok: true, id: m.id, seat: null };
    }
    if (!this.settings.seatTakeover) throw new HttpError(403, "The host has not allowed taking over AI seats in this room.");
    if (m && (m.seated || m.seatId)) throw new HttpError(409, "You have already played a seat in this game, so you can't take over another.");
    const seat = String(body.seat ?? "");
    const open = this.openSeats();
    if (!open.some((x) => x.id === seat) && m?.pendingSeat !== seat) throw new HttpError(409, "That seat can't be taken over now. Pick another.");
    let out: { token?: string; id: string; seat: string } ;
    if (!m) {
      if (this.members.length >= 100) throw new HttpError(409, "This room is full.");
      const name = this.checkName(body.name);
      const newToken = randomBytes(16).toString("hex");
      m = { id: `m${++this.memberCounter}`, token: newToken, name, seat: null, agent: this.newAgent(name), lastSeen: Date.now(), away: null, pendingSeat: seat, seated: false, lostSeat: false };
      this.members.push(m);
      out = { token: newToken, id: m.id, seat };
    } else {
      m.pendingSeat = seat;
      out = { id: m.id, seat };
    }
    this.touch();
    return { ok: true, ...out };
  }

  /** Between rounds: hand requested AI seats to the people who asked for them. */
  private handOverSeats() {
    const game = this.game;
    if (!game || this.status !== "running") return;
    const ai = this.aiSeats();
    let changed = false;
    for (const m of this.members) {
      const seat = m.pendingSeat;
      if (!seat) continue;
      m.pendingSeat = null;
      changed = true;
      // The seat left the game meanwhile, or its person came back: no handover; they may ask for another.
      if (!ai.has(seat) || !this.settings.seatTakeover) continue;
      const prev = this.members.find((x) => x.seatId === seat);
      if (prev) {
        // Its person was away; the seat is no longer theirs. They keep watching the public table.
        prev.agent.cancel();
        prev.agent = this.newAgent(prev.name);
        prev.seatId = undefined;
        prev.away = null;
        prev.lostSeat = true;
      }
      const agent = this.newAgent(m.name);
      // The seat's notebook comes with it, so the new player starts from what the AI knew and noted.
      agent.notes = game.viewFor(seat).notebook;
      m.agent = agent;
      m.seatId = seat;
      m.seated = true;
      game.replaceAgent(seat, agent, m.name);
    }
    if (changed) this.touch();
  }

  /** A person who left the game takes their seat back. */
  reclaim(token: unknown) {
    const m = this.member(token);
    if (this.status !== "running") throw new HttpError(409, "The game is not running.");
    this.handBack(m);
    return { ok: true };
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
    if (this.status === "running" && !m.seatId) {
      // Waiting for an AI seat (or watching after losing one): stop waiting.
      m.pendingSeat = null;
      this.touch();
      return { ok: true };
    }
    if (this.status === "running" && m.seatId) {
      // Mid-game the seat stays in play: an AI takes it over (if the host allows), and the person may come back.
      this.takeOver(m, "quit");
      return { ok: true, standIn: m.agent.away };
    }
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
    if (patch.playerNames !== undefined) {
      if (!isNameChoice(patch.playerNames)) throw new HttpError(400, `Player names must be one of: ${NAME_CHOICES.join(", ")}.`);
      s.playerNames = patch.playerNames;
    }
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
    if (patch.anonymousVotes !== undefined) s.anonymousVotes = !!patch.anonymousVotes;
    if (patch.sheriff !== undefined) s.sheriff = !!patch.sheriff;
    if (patch.anonymousSheriffVotes !== undefined) {
      const v = sheriffSecrecy(patch.anonymousSheriffVotes);
      if (!v) throw new HttpError(400, `Anonymous sheriff votes must be one of: ${SHERIFF_VOTE_SECRECY.join(", ")}.`);
      s.anonymousSheriffVotes = v;
    }
    if (patch.wolfSkipKill !== undefined) s.wolfSkipKill = !!patch.wolfSkipKill;
    if (patch.wolfSelfKnife !== undefined) s.wolfSelfKnife = !!patch.wolfSelfKnife;
    if (patch.memoryWriters !== undefined) {
      if (!this.opts.memory) throw new HttpError(400, "Memories are not set up on this server.");
      const n = Number(patch.memoryWriters);
      if (!Number.isInteger(n) || n < 0) throw new HttpError(400, "The number of AI players who write lessons must be a whole number from 0.");
      s.memoryWriters = Math.min(n, ALL_WRITERS);
    }
    if (patch.personalities !== undefined) {
      if (!Array.isArray(patch.personalities)) throw new HttpError(400, "personalities must be a list, one per AI player.");
      const list = patch.personalities.slice(0, this.totalSeats).map((v, i) => {
        if (v === null || v === undefined || v === "") return "";
        if (typeof v !== "string") throw new HttpError(400, `AI player ${i + 1}: a personality must be text.`);
        if (v.trim().length > MAX_STYLE_CHARS) throw new HttpError(400, `AI player ${i + 1}: a personality can be at most ${MAX_STYLE_CHARS} characters.`);
        return cleanStyle(v);
      });
      s.personalities = Array.from({ length: this.totalSeats }, (_, i) => list[i] ?? "");
    }
    if (patch.aiTakeover !== undefined) s.aiTakeover = !!patch.aiTakeover;
    if (patch.seatTakeover !== undefined) s.seatTakeover = !!patch.seatTakeover;
    if (patch.takeoverSeconds !== undefined) {
      const n = Math.trunc(Number(patch.takeoverSeconds));
      if (!Number.isFinite(n) || n < 0 || n > MAX_TAKEOVER_SECONDS) throw new HttpError(400, `Seconds before an AI takes over must be from 0 to ${MAX_TAKEOVER_SECONDS}.`);
      s.takeoverSeconds = n;
    }
    if (patch.takeoverModel !== undefined) s.takeoverModel = this.checkTakeoverModel(patch.takeoverModel);
    if (patch.modelPool !== undefined) s.modelPool = this.checkPool(patch.modelPool, this.totalSeats - s.humanSeats);
    else if (s.modelPool && poolTotal(s.modelPool) > this.totalSeats - s.humanSeats) {
      // More seats for people leave fewer AI seats: take the extra models off the biggest counts.
      const list = s.modelPool.map((e) => ({ ...e }));
      let extra = poolTotal(list) - (this.totalSeats - s.humanSeats);
      while (extra > 0) {
        const top = list.reduce((a, b) => (b.count > a.count ? b : a));
        top.count--;
        extra--;
      }
      s.modelPool = list;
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
      rules: { ...this.opts.overrides?.rules, anonymousVotes: this.settings.anonymousVotes, sheriff: this.settings.sheriff, anonymousSheriffVotes: this.settings.anonymousSheriffVotes, wolfSkipKill: this.settings.wolfSkipKill, wolfSelfKnife: this.settings.wolfSelfKnife, playerNames: this.settings.playerNames },
      language: this.settings.language,
      personalities: this.settings.personalities,
      modelPool: this.poolForGame(),
      humans: this.members.map((m) => ({ agent: m.agent, name: m.name, seat: m.seat })),
      ...(this.opts.memory && this.opts.memory.settings.agents > 0 ? { memories: { pool: this.opts.memory.store.list(), settings: this.opts.memory.settings } } : {}),
    });
    this.game = game;
    const view = game.result();
    for (const m of this.members) {
      m.seatId = view.players.find((p) => p.agent === m.agent.label)?.id;
      m.seated = !!m.seatId;
    }
    for (const p of view.players) this.teams.set(p.id, channelTeam(p.role));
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
    game.onRoundEnd(() => this.handOverSeats());
    this.presenceTimer = setInterval(() => this.checkPresence(), PRESENCE_CHECK_MS);
    this.presenceTimer.unref?.();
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
            // Another process (the admin app, another game) may have changed the file since this room began.
            await this.opts.memory.store.reload();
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
    if (this.presenceTimer) clearInterval(this.presenceTimer);
    this.presenceTimer = undefined;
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
      nameChoices: NAME_CHOICES,
      status: this.status,
      totalSeats: this.totalSeats,
      humanSeats: this.settings.humanSeats,
      settings: this.settings,
      /** Whether this server keeps memories, so the host can choose who writes lessons. */
      memories: !!this.opts.memory,
      /** Presets the host can pick from for each AI player's personality. */
      personalityPresets: this.opts.overrides.personalityPool?.length ? this.opts.overrides.personalityPool : [...SPEAKING_STYLES],
      members: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        seat: m.seat === null ? null : m.seat + 1,
        connected: this.connected(m, now),
        /** An AI is playing this person's seat right now. */
        standIn: m.agent.away,
        seatId: m.seatId ?? null,
        /** The AI seat this person takes over when the round ends. */
        pendingSeat: m.pendingSeat,
      })),
      /** Seats an AI plays for a person who is away, so every view can say so. */
      standIns: this.members.filter((m) => m.seatId && m.agent.away).map((m) => m.seatId!),
      /** AI seats a person without a seat may ask to take over; they change hands when the round ends. */
      openSeats: this.openSeats(),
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
    const base = {
      ...this.lobby(),
      you: {
        id: m.id,
        name: m.name,
        seat: m.seatId ?? null,
        claimedSeat: m.seat === null ? null : m.seat + 1,
        away: m.agent.away ? m.away : null,
        pendingSeat: m.pendingSeat,
        lostSeat: m.lostSeat,
        canTakeOver: !m.seated,
      },
    };
    if (this.status === "lobby" || !this.game) return base;
    if (!m.seatId) {
      // No seat (waiting to take over an AI seat, or theirs went to someone else): the public table only.
      if (this.status === "over" && this.result) return { ...base, result: this.result };
      return { ...base, ...this.publicTable() };
    }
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
    return { ...this.lobby(), ...this.publicTable() };
  }

  private publicTable() {
    const r = this.game!.result();
    return {
      players: r.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, alive: p.alive })),
      events: r.events.filter((e) => e.visibility.kind === "public"),
      sayTokens: this.game!.sayTokensFor("public"),
    };
  }

  /** The room's own facts: its lobby, plus what the server needs to list and expire it. */
  info(): RoomInfo {
    const r = this.result ?? this.game?.result();
    const cost = r ? resultCost(r) : null;
    return {
      ...this.lobby(),
      // What the game has spent so far (admin only): USD for priced calls, plus tokens with no known price.
      cost: cost ? { usd: cost.usd, unpricedTokens: cost.unpricedTokens, inputTokens: cost.inputTokens, outputTokens: cost.outputTokens } : null,
      hostKey: this.hostKey,
      savedFile: this.savedFile ?? null,
      createdAt: this.createdAt,
      endedAt: this.endedAt ?? null,
      lastActivity: this.lastActivity,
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
    if (!isHost) return {};
    return { takeoverModels: this.takeoverModels(), poolModels: this.poolModels(), ...(this.failures.size ? { failures: this.failureList() } : {}) };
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
    if (!m) return false;
    if (!m.seatId) return st.visibility.kind === "public";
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
      channel: st.visibility.kind === "team" || st.kind === "wolf_chat" ? "wolves" : "public",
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

/** A room's own facts, for the server and the admin app. */
export type RoomInfo = ReturnType<Room["lobby"]> & {
  hostKey: string;
  savedFile: string | null;
  createdAt: number;
  endedAt: number | null;
  lastActivity: number;
  cost: { usd: number; unpricedTokens: number; inputTokens: number; outputTokens: number } | null;
};

/** One request to a room: what a route needs, without the URL. */
export interface RoomCall {
  method: string;
  /** The part after /api/rooms/CODE/ ("" for the room itself). Names starting with "_" are server-only. */
  sub: string;
  headers?: Headers;
  query?: URLSearchParams;
  body?: Record<string, unknown>;
  signal?: AbortSignal;
  /** Sent by this server itself (admin app, room list, shutdown), never straight from a browser. */
  trusted?: boolean;
}

/**
 * Every room route, in one place. Rooms in this process call it directly; game worker processes
 * (src/worker.ts) call it for the requests the web server passes on to them.
 */
export function roomCall(room: Room, c: RoomCall): Response {
  try {
    const headers = c.headers ?? new Headers();
    const body = c.body ?? {};
    const token = headers.get("x-player-token");
    const isHost = headers.get("x-host-key") === room.hostKey;
    const host = () => {
      if (!isHost) throw new HttpError(403, "Only the host can do that.");
    };
    if (c.sub.startsWith("_") && !c.trusted) throw new HttpError(404, "Not found");
    switch (`${c.method} ${c.sub}`) {
      case "GET ":
        return json({ ...room.lobby(), isHost, ...room.hostExtras(isHost) });
      case "POST join":
        return json(room.join(body.name, body.seat));
      case "POST seat":
        return json(room.claimSeat(token, body.seat));
      case "POST leave":
        return json(room.leave(token));
      case "POST takeover":
        return json(room.requestSeat(token, body));
      case "POST reclaim":
        return json(room.reclaim(token));
      case "GET state":
        return json({ ...room.state(token), isHost, ...room.hostExtras(isHost) });
      case "POST act":
        return json(room.act(token, body.turnId, body.decision));
      case "GET spectate":
        return json({ ...room.spectate(headers.get("x-spectator-id")), isHost, ...room.hostExtras(isHost) });
      case "GET stream": {
        const spectatorId = headers.get("x-spectator-id");
        const mode: WatchMode = token
          ? { kind: "player", token }
          : c.query?.has("spectate")
            ? { kind: "spectator", id: spectatorId && /^[\w-]{8,64}$/.test(spectatorId) ? spectatorId : undefined }
            : { kind: "lobby" };
        return room.stream(mode, c.signal, isHost);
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
      // ---- server-only ----
      case "GET _info":
        return json(room.info());
      case "GET _moderate":
        return json(room.moderate());
      case "GET _watch":
        return room.stream({ kind: "moderator" }, c.signal);
      case "POST _start":
        room.start(body.language);
        return json({ ok: true });
      case "POST _stop":
        room.stop();
        return json({ ok: true });
      case "POST _failure":
        return json(room.answerFailure(body.id, body.choice));
      case "POST _close":
        room.stop();
        room.closeStreams();
        return json({ ok: true });
    }
    throw new HttpError(404, "Not found");
  } catch (e) {
    return errorResponse(e);
  }
}

/** Reads a JSON request body, with a size limit. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (req.method !== "POST") return {};
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) throw new HttpError(413, "Request too large.");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, "Request too large.");
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "Bad JSON.");
  }
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

/**
 * A room as the web server sees it: either a Room in this process, or a game worker process that
 * runs one (see src/workers.ts). Everything goes through call(), so both work the same way.
 */
export interface RoomHandle {
  readonly code: string;
  readonly hostKey: string;
  readonly createdAt: number;
  /** The worker's process id; undefined for a room in this process. */
  readonly pid?: number;
  call(c: RoomCall): Promise<Response>;
}

class LocalRoom implements RoomHandle {
  constructor(readonly room: Room) {}
  get code() {
    return this.room.code;
  }
  get hostKey() {
    return this.room.hostKey;
  }
  get createdAt() {
    return this.room.createdAt;
  }
  async call(c: RoomCall) {
    return roomCall(this.room, c);
  }
}

/** Sends a server-only request to a room and reads the JSON answer, turning errors into HttpError. */
export async function callJson<T = any>(h: RoomHandle, method: string, sub: string, body?: Record<string, unknown>): Promise<T> {
  const res = await h.call({ method, sub, body, trusted: true });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new HttpError(res.status, data?.error ?? `Room request failed (${res.status}).`);
  return data as T;
}

export interface WorkerSettings {
  /** Folder for the workers' sockets, keys and logs. Created with owner-only access. */
  runDir: string;
  /** How long a finished room, or an untouched lobby, stays open (ms). */
  ttlMs?: number;
  /** A worker that hears nothing from any web server for this long closes once its game isn't running (ms). */
  orphanMs?: number;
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
  /** AI stand-in defaults for rooms people create from the start page. */
  standIn?: StandInOptions;
  /** Let people without a seat take over AI seats between rounds. On by default. */
  seatTakeover?: boolean;
  /**
   * Run each room's game in its own process. Games then keep running when this server restarts,
   * and a new server on the same runDir picks them up again (see attach()).
   */
  workers?: WorkerSettings;
}

/** How long a finished room, or a lobby nobody touches, stays around. */
export const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_BODY = 64 * 1024;
/** How often the server checks on its worker processes. Each check also tells them a server is still there. */
const CHECK_MS = 30_000;

export class RoomServer {
  readonly createKey: string;
  private rooms = new Map<string, RoomHandle>();
  private checkTimer?: ReturnType<typeof setInterval>;

  constructor(private opts: RoomServerOptions = {}) {
    this.createKey = opts.createKey ?? randomBytes(12).toString("hex");
  }

  get size() {
    return this.rooms.size;
  }

  get usesWorkers() {
    return !!this.opts.workers;
  }

  /** A room in this process (tests and in-process servers). Rooms in worker processes are reached with handle(). */
  get(code: unknown): Room | undefined {
    const h = this.rooms.get(normalizeCode(code));
    return h instanceof LocalRoom ? h.room : undefined;
  }

  roomHandle(code: unknown): RoomHandle | undefined {
    return this.rooms.get(normalizeCode(code));
  }

  handles(): RoomHandle[] {
    return [...this.rooms.values()];
  }

  /** Rooms in this process. */
  list(): Room[] {
    return this.handles().flatMap((h) => (h instanceof LocalRoom ? [h.room] : []));
  }

  private newCode(code?: string) {
    this.sweep();
    if (this.rooms.size >= (this.opts.maxRooms ?? 50)) throw new HttpError(503, "This server has too many rooms open. Try again later.");
    while (!code || this.rooms.has(code)) code = newRoomCode();
    return code;
  }

  /** Create a room in this process. */
  create(opts: Omit<RoomOptions, "code" | "outDir"> & { code?: string }): Room {
    const room = new Room({ ...opts, code: this.newCode(opts.code), outDir: this.opts.outDir });
    this.rooms.set(room.code, new LocalRoom(room));
    return room;
  }

  /** Create a room: in its own worker process when this server uses them, else in this process. */
  async open(opts: Omit<RoomOptions, "code" | "outDir"> & { code?: string }): Promise<RoomHandle> {
    if (!this.opts.workers) return this.roomHandle(this.create(opts).code)!;
    const code = this.newCode(opts.code);
    // Check the settings here, so mistakes come back as a plain error instead of a failed process.
    new Room({ ...opts, code });
    const { spawnWorker } = await import("./workers.ts");
    const h = await spawnWorker(this.opts.workers, { ...opts, code, outDir: this.opts.outDir }, () => this.rooms.delete(code));
    this.rooms.set(code, h);
    return h;
  }

  /**
   * Pick up the game workers a previous server on the same runDir left running: their rooms, seats,
   * tokens and turns are all still there. Then keep checking on them. Does nothing without workers.
   */
  async attach(): Promise<number> {
    if (!this.opts.workers) return 0;
    const { findWorkers } = await import("./workers.ts");
    const found = await findWorkers(this.opts.workers, (code) => this.rooms.delete(code));
    for (const h of found) if (!this.rooms.has(h.code)) this.rooms.set(h.code, h);
    clearInterval(this.checkTimer);
    this.checkTimer = setInterval(() => void this.check(), CHECK_MS);
    this.checkTimer.unref?.();
    return found.length;
  }

  /** Ask each worker how it is. Workers that are gone are dropped; the rest know a server is still there. */
  async check() {
    await Promise.all(
      this.handles()
        .filter((h) => !(h instanceof LocalRoom))
        .map((h) => callJson(h, "GET", "_info").catch(() => {})),
    );
  }

  /** Stop checking on workers, and leave them running for the next server (tests, restarts). */
  detach() {
    clearInterval(this.checkTimer);
    this.checkTimer = undefined;
  }

  /** Room created by a person from the home page. */
  private async createFromRequest(body: Record<string, unknown>) {
    if (!this.opts.open && body.createKey !== this.createKey) throw new HttpError(403, "Creating rooms on this server needs the create link from whoever runs it.");
    const preset = String(body.preset ?? "");
    if (!PRESETS[preset]) throw new HttpError(400, `Pick a table size: ${Object.keys(PRESETS).join(", ")}.`);
    const humanSeats = Math.trunc(Number(body.humanSeats ?? 1));
    if (!Number.isInteger(humanSeats) || humanSeats < 1) throw new HttpError(400, "A room needs at least one seat for people.");
    const turn = body.turnSeconds === undefined ? 300 : Math.trunc(Number(body.turnSeconds));
    if (!Number.isFinite(turn) || turn < 0 || turn > 3600) throw new HttpError(400, "Seconds per move must be from 0 (no limit) to 3600.");
    const language = typeof body.language === "string" && body.language.trim() ? body.language.trim().slice(0, 40) : "en";
    const room = await this.open({
      config: { ...(this.opts.config ?? {}), preset, roles: undefined },
      overrides: { ...(this.opts.overrides ?? {}), preset, language },
      humanSeats,
      turnSeconds: turn > 0 ? turn : null,
      allowSpectators: body.allowSpectators !== false,
      ...(typeof body.anonymousVotes === "boolean" ? { anonymousVotes: body.anonymousVotes } : {}),
      ...(typeof body.sheriff === "boolean" ? { sheriff: body.sheriff } : {}),
      ...(sheriffSecrecy(body.anonymousSheriffVotes) ? { anonymousSheriffVotes: sheriffSecrecy(body.anonymousSheriffVotes) } : {}),
      memory: this.opts.memory,
      standIn: { ...this.opts.standIn, ...(typeof body.aiTakeover === "boolean" ? { enabled: body.aiTakeover } : {}) },
      seatTakeover: typeof body.seatTakeover === "boolean" ? body.seatTakeover : this.opts.seatTakeover,
    });
    const out: { code: string; hostKey: string; token?: string; id?: string } = { code: room.code, hostKey: room.hostKey };
    if (typeof body.name === "string" && body.name.trim()) {
      try {
        Object.assign(out, await callJson(room, "POST", "join", { name: body.name }));
      } catch (e) {
        await this.remove(room.code);
        throw e;
      }
    }
    return out;
  }

  /** Drop finished rooms and abandoned lobbies in this process. Running games are never dropped. Workers do this themselves. */
  sweep(now = Date.now()) {
    for (const [code, h] of this.rooms) {
      if (!(h instanceof LocalRoom)) continue;
      const r = h.room;
      if (isStale(r.info(), now)) {
        r.shutdown();
        r.closeStreams();
        this.rooms.delete(code);
      }
    }
  }

  /** Close a room: stop its game, end its streams, and (for a worker) end the process. */
  async remove(code: string) {
    const h = this.rooms.get(code);
    if (!h) return;
    this.rooms.delete(code);
    await h.call({ method: "POST", sub: "_close", trusted: true }).catch(() => {});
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
      presets: Object.entries(PRESETS).map(([key, p]) => ({ key, name: p.name, players: totalPlayers(p.roles), roles: p.roles })),
      languages: LANGUAGES,
    };
  }

  private room(code: string): RoomHandle {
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
      const body = await readBody(req);
      if (req.method === "GET" && path === "/api/server") return json(this.serverInfo(req));
      if (req.method === "POST" && path === "/api/rooms") return json(await this.createFromRequest(body));
      const m = path.match(/^\/api\/rooms\/([A-Za-z0-9]{1,12})(?:\/([a-z]+))?$/);
      if (!m) throw new HttpError(404, "Not found");
      const room = this.room(normalizeCode(m[1]));
      return await room.call({ method: req.method, sub: m[2] ?? "", headers: req.headers, query: url.searchParams, body, signal: req.signal });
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

  /** Close every room, worker processes included. To restart without closing games, use detach() and exit instead. */
  async shutdown() {
    this.detach();
    const all = this.handles();
    this.rooms.clear();
    await Promise.all(
      all.map((h) => {
        if (h instanceof LocalRoom) {
          h.room.shutdown();
          return;
        }
        return h.call({ method: "POST", sub: "_close", trusted: true }).catch(() => {});
      }),
    );
  }
}

/** A finished room, or a lobby nobody has touched, past its time. Running games are never stale. */
export function isStale(r: Pick<RoomInfo, "status" | "endedAt" | "lastActivity">, now = Date.now(), ttl = ROOM_TTL_MS): boolean {
  if (r.status === "over") return now - (r.endedAt ?? r.lastActivity) > ttl;
  return r.status === "lobby" && now - r.lastActivity > ttl;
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

/** A sheriff vote secrecy setting from a request or config ("follow", "on", "off", or true/false), or undefined if it is none of those. */
export function sheriffSecrecy(v: unknown): SheriffVoteSecrecy | undefined {
  if (v === true) return "on";
  if (v === false) return "off";
  return typeof v === "string" && (SHERIFF_VOTE_SECRECY as readonly string[]).includes(v) ? (v as SheriffVoteSecrecy) : undefined;
}
