import { DEFAULT_RULES, languageName, sheriffVotesAnonymous, totalPlayers, validateSetup } from "./config.ts";
import { translator } from "./i18n.ts";
import { normalizeMentions } from "./mentions.ts";
import { normalizeGlossary } from "./glossary.ts";
import { EventLog, MODERATOR, PUBLIC, WOLVES, only } from "./log.ts";
import { ROLES, ROLE_NAMES, SHOOTER_ROLES, channelTeam, seerSeesWolf } from "./roles.ts";
import { Rng } from "./rng.ts";
import { NAME_SETS, pickNames } from "./names.ts";
import type { TokenUsage } from "../providers/pricing.ts";
import type {
  BrainEntry,
  Decision,
  DecisionKind,
  DecisionRequest,
  Phase,
  PlayerId,
  PlayerInfo,
  PlayerView,
  PublicPlayer,
  RoleCounts,
  RoleName,
  Rules,
  Team,
  Visibility,
  Winner,
  SayTokens,
} from "./types.ts";

/** Anything that can play a seat: an LLM agent, a scripted bot, a test double. */

/** One conversation: a day's discussion or a night's wolf chat. Say tokens live here. */
/** The prompt's note on passing a speech. */
function passText(limited: boolean): string {
  return limited
    ? ' Or set "pass" to true to say nothing: a pass costs no tokens and does not raise the price of your next speech.'
    : ' If you have nothing useful to add, you may set "pass" to true to say nothing.';
}

/** When a conversation's say tokens reset, for prompts. */
function resetText(channel: "day" | "wolves"): string {
  return channel === "wolves" ? "Wolf chat tokens reset every night." : "Say tokens reset every day.";
}

/** "N say token(s)". */
function tokensWord(n: number): string {
  return `${n} say token${n === 1 ? "" : "s"}`;
}

interface Conversation {
  order: PlayerState[];
  channel: "day" | "wolves";
  limited: boolean;
  tokens: Map<PlayerId, number>;
  /** Speeches each player has made so far in this conversation. The next one costs one more. */
  spoken: Map<PlayerId, number>;
  /** Extra say tokens the current turn costs on top of the speech itself (an interrupt's surcharge). */
  surcharge: number;
  /** Follow-up rounds have begun. Without a token limit, interrupts are only offered from then on. */
  followUp: boolean;
  /** Without a token limit: who has interrupted in the current follow-up round (one interrupt each per round, so it always ends). */
  interrupted: Set<PlayerId>;
}

export interface Agent {
  /** Label for logs, e.g. "anthropic/claude-opus-5-5". Never shown to other players. */
  readonly label: string;
  /** hooks.onSpeech, when given, may be called with the speech written so far while the agent is still deciding. */
  decide(view: PlayerView, request: DecisionRequest, hooks?: DecideHooks): Promise<AgentResult>;
}

export interface DecideHooks {
  /** The speech so far (the whole text, not a delta). "" means start over, e.g. on a retry. */
  onSpeech?: (textSoFar: string) => void;
  /** Moderator view only: the whole reply so far and the model's own thinking summary so far. */
  onDraft?: (draft: { text: string; thinking: string }) => void;
  /**
   * A model request still fails after the automatic retries (or failed in a way retrying can't fix).
   * Resolves to what the host wants: try again, skip (the engine's default move), or stop the game.
   * Without it the agent skips.
   */
  onFailure?: (failure: RequestFailure) => Promise<FailureChoice>;
  /** A retry is about to happen after a failed request (for logs and live views). */
  onRetry?: (info: { attempt: number; of: number; delayMs: number; error: string }) => void;
}

export type FailureChoice = "retry" | "skip" | "stop";

/** What an agent reports when its model request keeps failing. */
export interface RequestFailure {
  error: string;
  /** Requests made, including the first. */
  attempts: number;
  /** False for errors a retry won't fix on its own (bad request, auth). */
  retryable: boolean;
}

/** A failure as the host sees it: who, which decision, and what went wrong. */
export interface HostFailure extends RequestFailure {
  id: number;
  player: PlayerId;
  name: string;
  kind: DecisionKind;
  day: number;
  model: string;
}

/** A decision in progress, for the moderator view only: who is deciding what, and the raw reply as it arrives. */
export interface DraftStream {
  actor: PlayerId;
  speaker: string;
  kind: DecisionKind;
  day: number;
  /** The raw reply so far (JSON with assessment, notes and the move). */
  text: string;
  /** The model's own thinking summary so far, when the model returns one. */
  thinking: string;
  done: boolean;
}

/** A speech being written right now. Seen by the same players who will see the finished speech. */
export interface SpeechStream {
  actor: PlayerId;
  /** Display label, e.g. "Alex (P2)". */
  speaker: string;
  kind: DecisionKind;
  day: number;
  visibility: Visibility;
  text: string;
  done: boolean;
}

const SPEECH_KINDS: DecisionKind[] = ["speak", "last_words", "wolf_chat"];

export interface AgentResult {
  decision: Decision;
  /** Extra brain-log fields: model, usage, retries, errors. */
  meta?: Partial<BrainEntry>;
}

interface PlayerState extends PlayerInfo {
  /** A light speaking style for this game, so the table doesn't all sound alike. */
  style?: string;
  role: RoleName;
  team: Team;
  alive: boolean;
  canVote: boolean;
  idiotRevealed: boolean;
  /** A role the whole table has seen, e.g. a Knight who dueled or a White Wolf King who self-destructed. */
  shownRole?: RoleName;
  /** Died last night, but the deaths are not announced yet (the sheriff election comes first). Looks alive to everyone. */
  hiddenDeath?: boolean;
  agent: Agent;
}

/** How a player died. Poisoned and heartbroken shooters (Hunter, Wolf King) cannot shoot. */
type DeathCause = "wolves" | "poison" | "vote" | "shot" | "duel" | "explode" | "selfdestruct" | "heartbreak";
interface Death {
  id: PlayerId;
  cause: DeathCause;
}

export interface GameOptions {
  roles: RoleCounts;
  rules?: Partial<Rules>;
  /** One agent per seat, in seat order. Length must equal the total role count. */
  agents: Agent[];
  /** Player display names in seat order. Defaults to a neutral name list. */
  names?: string[];
  seed?: number;
  /** Fixed role per seat instead of a random deal (tests, custom setups). Must match the role counts. */
  deal?: RoleName[];
  /** Memories from past games given to some seats (seat index -> memories), recorded in the result. */
  memories?: Map<number, { id: string; lesson: string }[]>;
  /**
   * Speaking style per seat, in seat order: a string to use it, null for none (people's seats),
   * undefined for a random pick from stylePool. Styles only shape how a player talks.
   */
  styles?: (string | null | undefined)[];
  /** Styles to pick from at random. Defaults to SPEAKING_STYLES. */
  stylePool?: readonly string[];
}

export interface GameResult {
  winner: Winner;
  days: number;
  seed: number;
  roles: RoleCounts;
  rules: Rules;
  /** side: who this player wins with, when it is not their team (lovers on opposite teams, and their Cupid). */
  players: { id: PlayerId; name: string; seat: number; role: RoleName; team: Team; alive: boolean; agent: string; style?: string; side?: Winner }[];
  /** Who held the sheriff's badge at the end, if anyone. */
  sheriff?: PlayerId;
  /** The two players Cupid linked, if any. */
  lovers?: [PlayerId, PlayerId];
  events: EventLog["events"];
  brains: Record<PlayerId, { notebook: string; entries: BrainEntry[] }>;
  /** Live only: say tokens left in the conversation in progress (moderator view). */
  sayTokens?: SayTokens | null;
  /**
   * Say tokens over time (moderator view), for replays: each entry holds the counts from the event
   * with that seq on, until the next entry. null = no conversation with a token limit in progress.
   * Set only when the game had a token limit.
   */
  sayTokenLog?: { seq: number; tokens: SayTokens | null }[];
  /** Memories from past games that some players started with. Set only when memories were handed out. */
  memoriesGiven?: Record<PlayerId, { id: string; lesson: string }[]>;
  /** Lessons written after the game (added by the host once the game is over). */
  reflections?: { player: PlayerId; model: string; pickedAs: "winner" | "random"; lesson?: string; error?: string; usage?: TokenUsage }[];
}

/** Light speaking styles, one per player per game. They flavor how an agent talks, not how it plays. */
export const SPEAKING_STYLES = [
  "laid-back and dry, short sentences, a bit of deadpan humor",
  "chatty and warm, thinks out loud, a little scattered",
  "blunt and impatient, gets straight to the point",
  "cautious and hedging, often unsure, asks a lot of questions",
  "playful teaser, jokes around even when accused",
  "intense and suspicious of everyone, easily fired up",
  "calm and friendly, tries to keep the peace",
  "confident, a bit cocky, likes to lead the table",
  "quiet, speaks briefly, but notices small details",
  "dramatic and expressive, big reactions",
  "earnest newcomer energy, honest about being confused",
  "sarcastic and sharp, quick comebacks",
  "methodical but casual, likes to point at who voted for whom",
  "easygoing, uses lots of casual filler and slang",
  "gruff and stubborn, sticks to a read once made",
  "upbeat and encouraging, cheers good plays",
  "habitual liar: bluffs and tells small lies even when on the good side, says them with a straight face, and changes the story when caught",
  "furious and hot-tempered: loves to argue, needles people over their votes and claims, and tries to get them riled up (table banter only, never insults about real life)",
] as const;

/** Most characters a speaking style may have. */
export const MAX_STYLE_CHARS = 200;

/** One line of plain text, so a custom style can't add structure to the prompt. */
export function cleanStyle(s: string): string {
  return String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_STYLE_CHARS);
}

/** The English name list. Games pick names with the playerNames rule (see names.ts). */
export const DEFAULT_NAMES: readonly string[] = NAME_SETS.en;

export class Game {
  readonly rules: Rules;
  readonly roles: RoleCounts;
  readonly log = new EventLog();
  readonly seed: number;
  private rng: Rng;
  private players: PlayerState[] = [];
  private day = 0;
  private phase: Phase = "setup";
  private t: ReturnType<typeof translator>;
  private brains: Record<PlayerId, { notebook: string; entries: BrainEntry[] }> = {};
  /** The conversation in progress (day discussion or wolf chat), for say tokens; null between them. */
  private currentConv: Conversation | null = null;
  /** Say tokens as they stood after each event that changed them (see GameResult.sayTokenLog). */
  private tokenLog: { seq: number; tokens: SayTokens | null }[] = [];
  private lastTokens = "null";
  private failureHandler?: (f: HostFailure) => Promise<FailureChoice>;
  private failureSeq = 0;
  // Private role state
  private witch: Record<PlayerId, { save: boolean; poison: boolean }> = {};
  private guardLast: Record<PlayerId, PlayerId | null> = {};
  private seerResults: Record<PlayerId, { day: number; target: PlayerId; wolf: boolean }[]> = {};
  private knightUsed: Record<PlayerId, boolean> = {};
  private graveResults: Record<PlayerId, { day: number; target: PlayerId; wolf: boolean }[]> = {};
  /** Cupid's lovers, once linked. */
  private lovers: [PlayerId, PlayerId] | null = null;
  /** Who was voted out on the most recent day, for the Gravekeeper. */
  private lastVotedOut: PlayerId | null = null;
  /** Who holds the sheriff's badge. */
  private sheriff: PlayerId | null = null;
  /** The day the sheriff election is held (1, or 2 after a self-destruct postponed it); 0 once it is over. */
  private electionDay = 1;
  /** Last night's deaths, announced at dawn (after the sheriff election, if one is held that day). */
  private pendingDawn: Death[] = [];
  /** Who reads the wolves' channel tonight: the whole team, or just the hunting wolves when a Hidden Wolf hunts. */
  private wolfVis: Visibility = WOLVES;
  private winner: Winner | null = null;
  private memoriesGiven?: Record<PlayerId, { id: string; lesson: string }[]>;

  constructor(opts: GameOptions) {
    this.rules = { ...DEFAULT_RULES, ...opts.rules };
    this.roles = { ...opts.roles };
    const errors = validateSetup(this.roles);
    if (errors.length) throw new Error(`Invalid setup: ${errors.join("; ")}`);
    const n = totalPlayers(this.roles);
    if (opts.agents.length !== n) {
      throw new Error(`Setup has ${n} roles but ${opts.agents.length} agents were given`);
    }
    this.seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
    this.rng = new Rng(this.seed);
    this.t = translator(this.rules.language);
    // Record say tokens whenever an event finds them changed, so replays can show them at any point.
    if (this.rules.sayTokens > 0)
      this.log.onEvent((e) => {
        const tokens = this.sayTokensFor("moderator");
        const key = JSON.stringify(tokens);
        if (key === this.lastTokens) return;
        this.lastTokens = key;
        this.tokenLog.push({ seq: e.seq, tokens });
      });

    const deck: RoleName[] = [];
    for (const r of ROLE_NAMES) for (let i = 0; i < (this.roles[r] ?? 0); i++) deck.push(r);
    let dealt = this.rng.shuffle(deck);
    if (opts.deal) {
      if ([...opts.deal].sort().join() !== [...deck].sort().join()) throw new Error("deal does not match role counts");
      dealt = [...opts.deal];
    }
    const names = opts.names ?? pickNames(this.rules.playerNames, this.rules.language, this.rng);

    this.players = opts.agents.map((agent, i) => {
      const role = dealt[i] as RoleName;
      const id = `P${i + 1}`;
      return {
        id,
        name: names[i] ?? id,
        seat: i + 1,
        role,
        team: ROLES[role].team,
        alive: true,
        canVote: true,
        idiotRevealed: false,
        agent,
      };
    });
    // Speaking styles come from their own random stream, so seeded games still deal and play the same.
    // Random picks skip styles already chosen for other seats where the pool allows it.
    const chosen = opts.styles ?? [];
    const pool = (opts.stylePool ?? SPEAKING_STYLES).map(cleanStyle).filter(Boolean);
    const taken = new Set(chosen.filter((x): x is string => typeof x === "string").map(cleanStyle));
    const fresh = new Rng(this.seed ^ 0x51ed5).shuffle(pool);
    const order = [...fresh.filter((x) => !taken.has(x)), ...fresh.filter((x) => taken.has(x))];
    let k = 0;
    this.players.forEach((p, i) => {
      const c = chosen[i];
      if (c === null) return;
      const own = typeof c === "string" ? cleanStyle(c) : "";
      if (own) p.style = own;
      else if (order.length) p.style = order[k++ % order.length];
    });
    if (opts.memories?.size) {
      this.memoriesGiven = {};
      for (const [i, list] of opts.memories) {
        const p = this.players[i];
        if (p && list.length) this.memoriesGiven[p.id] = list.map((m) => ({ id: m.id, lesson: m.lesson }));
      }
    }
    for (const p of this.players) {
      this.brains[p.id] = { notebook: "", entries: [] };
      if (p.role === "witch") this.witch[p.id] = { save: true, poison: true };
      if (p.role === "guard") this.guardLast[p.id] = null;
      if (p.role === "seer") this.seerResults[p.id] = [];
      if (p.role === "knight") this.knightUsed[p.id] = false;
      if (p.role === "gravekeeper") this.graveResults[p.id] = [];
    }
  }

  // ---------- helpers ----------

  private label(id: PlayerId | null | undefined): string {
    if (!id) return this.t("none");
    const p = this.get(id);
    return `${p.name} (${p.id})`;
  }
  /** The agent playing a seat (used after the game, e.g. to ask for lessons). */
  agentOf(id: PlayerId): Agent {
    return this.get(id).agent;
  }
  private get(id: PlayerId): PlayerState {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new Error(`No player ${id}`);
    return p;
  }
  private alive(): PlayerState[] {
    return this.players.filter((p) => p.alive);
  }
  /** Alive as far as the table knows: really alive, or killed last night with the deaths not announced yet. */
  private present(p: PlayerState): boolean {
    return p.alive || !!p.hiddenDeath;
  }
  private inPlay(): PlayerState[] {
    return this.players.filter((p) => this.present(p));
  }
  private aliveWith(role: RoleName): PlayerState[] {
    return this.alive().filter((p) => p.role === role);
  }
  private roleLabel(r: RoleName): string {
    return this.t(`role_${r}`);
  }
  private emit(
    type: Parameters<EventLog["append"]>[0]["type"],
    visibility: Parameters<EventLog["append"]>[0]["visibility"],
    text: string,
    extra: { actor?: PlayerId; data?: Record<string, unknown> } = {},
  ) {
    return this.log.append({ day: this.day, phase: this.phase, type, visibility, text, ...extra });
  }

  /** Build the view for one player: only what their role is allowed to know. */
  viewFor(id: PlayerId): PlayerView {
    const me = this.get(id);
    const priv: Record<string, unknown> = {};
    if (me.role === "witch") priv.potions = { ...this.witch[id] };
    if (me.role === "guard") priv.lastProtected = this.guardLast[id] ?? null;
    if (me.role === "seer") priv.checks = structuredClone(this.seerResults[id] ?? []);
    if (me.role === "idiot") priv.revealed = me.idiotRevealed;
    if (me.role === "knight") priv.duelUsed = this.knightUsed[id] ?? false;
    if (me.role === "gravekeeper") priv.graves = structuredClone(this.graveResults[id] ?? []);
    if (this.lovers?.includes(id)) {
      const partner = this.lovers[0] === id ? this.lovers[1] : this.lovers[0];
      priv.lover = { partner, partnerRole: this.get(partner).role, thirdSide: this.loversThirdSide() };
    }
    if (me.role === "cupid" && this.lovers) priv.linked = { lovers: [...this.lovers], thirdSide: this.loversThirdSide() };
    const players: PublicPlayer[] = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      alive: this.present(p),
      canVote: p.canVote,
      revealed: this.publicRevealOf(p),
      ...(this.sheriff === p.id ? { sheriff: true } : {}),
    }));
    return {
      me: { id: me.id, name: me.name, seat: me.seat, role: me.role, team: me.team, alive: this.present(me), style: me.style },
      teammates: this.teammatesOf(me),
      players,
      rules: { ...this.rules },
      roleCounts: { ...this.roles },
      events: this.log.visibleTo(id, channelTeam(me.role)),
      private: priv,
      notebook: this.brains[id]?.notebook ?? "",
      sayTokens: this.sayTokensFor(id),
    };
  }

  /**
   * Remaining say tokens a viewer may see. A player sees their own count; with showSayTokens on,
   * everyone's in that conversation. The wolves' chat is visible to wolves only. "moderator" sees
   * all; "public" (spectators) sees the day's counts only when showSayTokens is on.
   */
  sayTokensFor(viewer: PlayerId | "public" | "moderator"): SayTokens | null {
    const conv = this.currentConv;
    if (!conv || !conv.limited) return null;
    const inConv = (id: string) => conv.order.some((p) => p.id === id);
    let ids: PlayerId[];
    if (viewer === "moderator") ids = [...conv.tokens.keys()];
    else if (viewer === "public") ids = conv.channel === "day" && this.rules.showSayTokens ? [...conv.tokens.keys()] : [];
    else if (!inConv(viewer) && (conv.channel === "wolves" || !this.rules.showSayTokens)) ids = [];
    else ids = this.rules.showSayTokens ? [...conv.tokens.keys()] : [viewer];
    ids = ids.filter((id) => id === viewer || this.present(this.get(id)));
    if (!ids.length) return null;
    return {
      channel: conv.channel,
      max: this.rules.sayTokens,
      left: Object.fromEntries(ids.map((id) => [id, conv.tokens.get(id) ?? 0])),
      next: Object.fromEntries(ids.map((id) => [id, this.nextCost(conv, id)])),
    };
  }

  /**
   * Wolves a player knows. Hunting wolves know each other but not the Hidden Wolf;
   * the Hidden Wolf knows them all.
   */
  private teammatesOf(me: PlayerState): PlayerId[] {
    if (me.team !== "wolves") return [];
    const wolves = this.players.filter((p) => p.team === "wolves" && p.id !== me.id);
    return (me.role === "hidden_wolf" ? wolves : wolves.filter((p) => p.role !== "hidden_wolf")).map((p) => p.id);
  }

  /** The wolves who hunt tonight: every living wolf but the Hidden Wolf, who hunts only once the rest are dead. */
  private pack(): PlayerState[] {
    const wolves = this.alive().filter((p) => p.team === "wolves");
    const hunters = wolves.filter((p) => p.role !== "hidden_wolf");
    return hunters.length ? hunters : wolves;
  }

  /** True when Cupid linked a wolf and a non-wolf: the lovers (and Cupid) then form their own side. */
  private loversThirdSide(): boolean {
    if (!this.lovers) return false;
    const [a, b] = this.lovers.map((id) => this.get(id).team === "wolves");
    return a !== b;
  }

  /** Players on the lovers' side (both lovers and Cupid), when the lovers form a third side. */
  private loversSide(): Set<PlayerId> {
    if (!this.lovers || !this.loversThirdSide()) return new Set();
    return new Set([...this.lovers, ...this.players.filter((p) => p.role === "cupid").map((p) => p.id)]);
  }

  /** Who a player wins with. */
  sideOf(id: PlayerId): Winner {
    const p = this.get(id);
    // A voted-out Jester wins alone, even when Cupid made them a lover.
    if (p.role === "jester" && this.winner === "jester") return "jester";
    if (this.loversSide().has(id)) return "lovers";
    return p.team === "neutral" ? "jester" : p.team;
  }

  private publicRevealOf(p: PlayerState): string | undefined {
    if (this.phase === "end") return this.roleLabel(p.role);
    if (p.idiotRevealed) return this.roleLabel("idiot");
    if (p.shownRole) return this.roleLabel(p.shownRole);
    if (this.present(p)) return undefined;
    if (this.rules.deathReveal === "role") return this.roleLabel(p.role);
    if (this.rules.deathReveal === "team") return this.t(`team_${p.team}`);
    return undefined;
  }

  /** Longest a speech may be: doubled when the request offers a long speech and the player takes it. */
  private speechLimit(req: DecisionRequest, long: boolean): number {
    const max = req.maxChars ?? this.rules.maxSpeechChars;
    return req.longSpeechCost && long ? max * 2 : max;
  }

  /** Ask one player for a decision, validate it, record the brain entry. */
  private async ask(id: PlayerId, req: DecisionRequest): Promise<Decision> {
    if (this.stopped) throw new Error("The game was stopped.");
    const p = this.get(id);
    const view = this.viewFor(id);
    let decision: Decision;
    let meta: Partial<BrainEntry> = {};
    let fallback = false;
    let error: string | undefined;
    let streamed = false;
    const visibility = req.kind === "wolf_chat" ? this.wolfVis : PUBLIC;
    const stream = (text: string, done: boolean) => {
      const s: SpeechStream = { actor: id, speaker: this.label(id), kind: req.kind, day: this.day, visibility, text: text.slice(0, this.speechLimit(req, true)), done };
      for (const l of this.streamListeners) l(s);
    };
    const draft = (text: string, thinking: string, done: boolean) => {
      const d: DraftStream = { actor: id, speaker: this.label(id), kind: req.kind, day: this.day, text, thinking, done };
      for (const l of this.draftListeners) l(d);
    };
    const hooks: DecideHooks = {};
    if (SPEECH_KINDS.includes(req.kind) && this.streamListeners.length) hooks.onSpeech = (text) => { streamed = true; stream(text, false); };
    if (this.draftListeners.length) {
      hooks.onDraft = (d) => draft(d.text, d.thinking, false);
      // Show who is deciding what right away, even for people and bots that don't stream.
      draft("", "", false);
    }
    const failureHandler = this.failureHandler;
    if (failureHandler) {
      hooks.onFailure = async (f) => {
        if (this.stopped) return "stop";
        const choice = await failureHandler({ ...f, id: ++this.failureSeq, player: id, name: p.name, kind: req.kind, day: this.day, model: p.agent.label });
        if (choice === "stop") this.stop();
        return choice;
      };
    }
    try {
      const res = await p.agent.decide(view, req, hooks.onSpeech || hooks.onDraft || hooks.onFailure ? hooks : undefined);
      decision = res.decision ?? {};
      meta = res.meta ?? {};
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      decision = {};
    } finally {
      if (streamed) stream("", true);
      if (this.draftListeners.length) draft("", "", true);
    }
    const problem = this.checkDecision(req, decision);
    if (problem) {
      error = error ?? meta.error ?? problem;
      decision = { ...this.defaultDecision(req), thinking: decision.thinking, nativeThinking: decision.nativeThinking, notes: decision.notes };
      fallback = true;
    }
    // Mentions become @P3 everywhere, so every view can show them as name chips.
    const roster = this.players.map((x) => ({ id: x.id, name: x.name }));
    if (decision.speech !== undefined) {
      decision.speech = normalizeGlossary(normalizeMentions(String(decision.speech), roster), this.rules.language).slice(0, this.speechLimit(req, decision.longSpeech === true)).trim();
    }
    if (typeof decision.thinking === "string") decision.thinking = normalizeGlossary(normalizeMentions(decision.thinking, roster), this.rules.language);
    if (typeof decision.notes === "string") decision.notes = normalizeGlossary(normalizeMentions(decision.notes, roster), this.rules.language);
    const brain = this.brains[id]!;
    if (typeof decision.notes === "string" && decision.notes.trim()) brain.notebook = decision.notes.slice(0, 4000);
    brain.entries.push({
      day: this.day,
      phase: this.phase,
      kind: req.kind,
      thinking: decision.thinking,
      nativeThinking: decision.nativeThinking,
      notes: decision.notes,
      output: { speech: decision.speech, target: decision.target, ...(decision.target2 ? { target2: decision.target2 } : {}), ...(decision.run !== undefined ? { run: decision.run } : {}), ...(decision.destruct !== undefined ? { destruct: decision.destruct } : {}), ...(decision.withdraw !== undefined ? { withdraw: decision.withdraw } : {}), ...(decision.direction ? { direction: decision.direction } : {}), action: decision.action, raiseHand: decision.raiseHand, interrupt: decision.interrupt, longSpeech: decision.longSpeech, ...(decision.pass ? { pass: true } : {}) },
      fallback: fallback || meta.fallback || undefined,
      error: error ?? meta.error,
      model: meta.model ?? p.agent.label,
      usage: meta.usage,
      ...(meta.standIn ? { standIn: true } : {}),
    });
    return decision;
  }

  /** Returns a problem description, or null if the decision is legal. */
  checkDecision(req: DecisionRequest, d: Decision): string | null {
    const needsSpeech: DecisionKind[] = ["speak", "last_words", "wolf_chat"];
    if (needsSpeech.includes(req.kind)) {
      if (req.canPass && d.pass === true) return null;
      if (typeof d.speech !== "string" || !d.speech.trim()) return "missing speech";
      return null;
    }
    if (req.kind === "raise_hand") {
      return typeof d.raiseHand === "boolean" ? null : "missing raise_hand";
    }
    if (req.kind === "interrupt") {
      return typeof d.interrupt === "boolean" ? null : "missing interrupt";
    }
    if (req.kind === "wolf_self_destruct") return typeof d.destruct === "boolean" ? null : "missing destruct";
    if (req.kind === "sheriff_run") return typeof d.run === "boolean" ? null : "missing run";
    if (req.kind === "sheriff_withdraw") return typeof d.withdraw === "boolean" ? null : "missing withdraw";
    if (req.kind === "sheriff_order") return d.direction === "clockwise" || d.direction === "counterclockwise" ? null : "missing direction";
    if (req.kind === "cupid_link") {
      if (!d.target || !d.target2) return "pick two players";
      if (d.target === d.target2) return "pick two different players";
      if (!req.options?.includes(d.target) || !req.options.includes(d.target2)) return "illegal lover";
      return null;
    }
    if (req.kind === "witch_act") {
      const w = req.witch!;
      const action = d.action ?? "none";
      if (action === "save" && !w.canSave) return "cannot save";
      if (action === "poison") {
        if (!w.canPoison) return "cannot poison";
        if (!d.target || !req.options?.includes(d.target)) return "illegal poison target";
      }
      if (!["save", "poison", "none"].includes(action)) return "bad witch action";
      return null;
    }
    if (d.target === null || d.target === undefined) return req.allowNone ? null : "missing target";
    if (!req.options?.includes(d.target)) return `illegal target ${d.target}`;
    return null;
  }

  private defaultDecision(req: DecisionRequest): Decision {
    switch (req.kind) {
      case "speak":
      case "last_words":
      case "wolf_chat":
        return { speech: "..." };
      case "witch_act":
        return { action: "none" };
      case "raise_hand":
        return { raiseHand: false };
      case "interrupt":
        return { interrupt: false };
      case "wolf_self_destruct":
        return { destruct: false };
      case "sheriff_run":
        return { run: false };
      case "sheriff_withdraw":
        return { withdraw: false };
      case "sheriff_order":
        return { direction: "clockwise" };
      case "cupid_link": {
        const [a, b] = this.rng.shuffle(req.options ?? []);
        return { target: a ?? null, target2: b ?? null };
      }
      case "wolf_kill": {
        // A wolf whose reply failed attacks a non-wolf; it does not skip the kill or attack its own team.
        const others = (req.options ?? []).filter((id) => this.get(id).team !== "wolves");
        return { target: this.rng.pick(others.length ? others : (req.options ?? [])) };
      }
      default:
        return { target: req.allowNone ? null : this.rng.pick(req.options ?? []) };
    }
  }

  // ---------- main loop ----------

  private stopped = false;
  private streamListeners: ((s: SpeechStream) => void)[] = [];
  private roundEndHandlers: (() => void | Promise<void>)[] = [];
  private draftListeners: ((d: DraftStream) => void)[] = [];

  /** Listen to every decision as it is made, including private replies. Moderator view only. */
  /**
   * Ask the host what to do when a model request keeps failing after the automatic retries.
   * One handler per game; without one, failing seats make the default move.
   */
  onFailure(handler: (f: HostFailure) => Promise<FailureChoice>): void {
    this.failureHandler = handler;
  }

  onDraft(listener: (d: DraftStream) => void): void {
    this.draftListeners.push(listener);
  }

  /** Listen to speeches as they are written. Check s.visibility before showing one to a player. */
  onStream(listener: (s: SpeechStream) => void): void {
    this.streamListeners.push(listener);
  }

  /**
   * Tell the table that an AI now plays a person's seat (they left or lost their connection),
   * or that the person is back. Public: everyone sees who is playing, never anything private.
   */
  noteStandIn(id: PlayerId, on: boolean): void {
    if (this.winner) return;
    const p = this.get(id);
    this.emit("stand_in", PUBLIC, this.t(on ? "stand_in_start" : "stand_in_end", { name: this.label(id) }), { actor: id, data: { standIn: on, name: p.name } });
  }

  /**
   * Called between rounds (before each night and each day), when no move is pending: the only safe
   * moment to change who plays a seat.
   */
  onRoundEnd(handler: () => void | Promise<void>): void {
    this.roundEndHandlers.push(handler);
  }

  private async roundEnd() {
    for (const h of this.roundEndHandlers) await h();
  }

  /** Is this seat still in the game (alive, or killed last night but not yet announced)? */
  inGame(id: PlayerId): boolean {
    const p = this.players.find((x) => x.id === id);
    return !!p && this.present(p);
  }

  /** Hand a seat to a new player (a person taking over an AI seat). Only between rounds: see onRoundEnd. */
  replaceAgent(id: PlayerId, agent: Agent, byName: string): void {
    const p = this.get(id);
    p.agent = agent;
    this.emit("seat_handover", PUBLIC, this.t("seat_handover", { name: this.label(id), by: byName }), { actor: id, data: { by: byName } });
  }

  /** Stop the game before its next move. run() then rejects. */
  stop(): void {
    this.stopped = true;
  }

  async run(): Promise<GameResult> {
    this.setup();
    while (!this.winner) {
      this.day += 1;
      await this.roundEnd();
      await this.night();
      await this.roundEnd();
      await this.dayPhase();
      if (this.checkWin()) break;
      if (this.day >= this.rules.maxDays) {
        this.winner = "draw";
        break;
      }
    }
    this.finish();
    return this.result();
  }

  private setup() {
    this.phase = "setup";
    const roleList = ROLE_NAMES.filter((r) => this.roles[r])
      .map((r) => `${this.roleLabel(r)} x${this.roles[r]}`)
      .join(", ");
    this.emit("game_start", PUBLIC, this.t("game_start", {
      n: this.players.length,
      names: this.players.map((p) => this.label(p.id)).join(", "),
      roles: roleList,
    }), { data: { language: this.rules.language, languageName: languageName(this.rules.language) } });
    for (const p of this.players) {
      this.emit("role_assigned", only(p.id), this.t("role_assigned", { name: p.name, id: p.id, role: this.roleLabel(p.role) }), {
        actor: p.id,
        data: { role: p.role },
      });
    }
    // The hunting wolves know each other. A Hidden Wolf knows them too, but they don't know the Hidden Wolf.
    const wolves = this.players.filter((p) => p.team === "wolves" && p.role !== "hidden_wolf");
    if (wolves.length) {
      this.emit("wolf_roster", WOLVES, this.t("wolf_roster", { wolves: wolves.map((w) => this.label(w.id)).join(", ") }), {
        data: { wolves: wolves.map((w) => w.id) },
      });
    }
    for (const h of this.players.filter((p) => p.role === "hidden_wolf")) {
      this.emit("wolf_roster", only(h.id), this.t("hidden_wolf_roster", { wolves: wolves.map((w) => this.label(w.id)).join(", ") || this.t("none") }), {
        actor: h.id,
        data: { wolves: wolves.map((w) => w.id), hidden: true },
      });
    }
  }

  private async night() {
    this.phase = "night";
    this.emit("phase", PUBLIC, this.t("night_falls", { day: this.day }));

    // 0. Gravekeeper: learns about the player voted out on the day before.
    if (this.lastVotedOut) {
      const out = this.lastVotedOut;
      const wolf = this.get(out).team === "wolves";
      for (const g of this.aliveWith("gravekeeper")) {
        this.graveResults[g.id]!.push({ day: this.day, target: out, wolf });
        this.emit("gravekeeper_result", only(g.id), this.t(wolf ? "grave_result_wolf" : "grave_result_good", { target: this.label(out) }), {
          actor: g.id,
          data: { target: out, wolf },
        });
      }
      this.lastVotedOut = null;
    }

    // 0b. Cupid links two lovers on the first night.
    if (this.day === 1 && !this.lovers) {
      const cupid = this.aliveWith("cupid")[0];
      if (cupid) await this.cupidLink(cupid);
    }

    // 1. Guard
    const guarded = new Set<PlayerId>();
    for (const g of this.aliveWith("guard")) {
      const last = this.guardLast[g.id] ?? null;
      const options = this.alive()
        .filter((p) => (this.rules.guardCanSelf || p.id !== g.id) && (this.rules.guardCanRepeat || p.id !== last))
        .map((p) => p.id);
      const d = await this.ask(g.id, {
        kind: "guard_protect",
        day: this.day,
        prompt: "Choose one player to protect from the wolves tonight, or nobody.",
        promptKey: "prompt_guard",
        options,
        allowNone: true,
      });
      this.guardLast[g.id] = d.target ?? null;
      if (d.target) guarded.add(d.target);
      this.emit("guard_protect", only(g.id), d.target ? this.t("guard_protect", { target: this.label(d.target) }) : this.t("guard_skip"), {
        actor: g.id,
        data: { target: d.target ?? null },
      });
    }

    // 2. Wolves: private chat, then each hunting wolf votes. A Hidden Wolf hunts only once every other wolf is dead,
    // and then the night's wolf events go to the hunting wolves by seat instead of the whole team.
    const wolves = this.pack();
    this.wolfVis = wolves.some((w) => w.role === "hidden_wolf") ? only(...wolves.map((w) => w.id)) : WOLVES;
    const wolfVis = this.wolfVis;
    if (wolves.length > 1) {
      const conv = this.conversation(wolves, "wolves");
      for (let round = 0; round < this.rules.wolfChatRounds; round++) {
        for (const w of wolves) {
          await this.say(conv, w.id, () => this.wolfSpeech(w.id, "Talk privately with your fellow wolves about who to kill tonight and your plan for the day. Only wolves see this.", "prompt_wolf_chat"));
        }
      }
      if (this.rules.wolfChatRounds > 0) {
        await this.followUps(conv, (id) =>
          this.wolfSpeech(id, "You asked to add something in the wolves' private chat. Say it now. Only wolves see this.", "prompt_wolf_followup"),
        );
      }
      this.currentConv = null;
    }
    const packIds = new Set(wolves.map((w) => w.id));
    // Fellow wolves come last, so a "first option" default still attacks a non-wolf.
    const killOptions = [
      ...this.alive().filter((p) => !packIds.has(p.id)).map((p) => p.id),
      ...(this.rules.wolfSelfKnife ? wolves.map((w) => w.id) : []),
    ];
    const canSkip = this.rules.wolfSkipKill;
    const wolfVotes = await Promise.all(
      wolves.map(async (w) => {
        const d = await this.ask(w.id, {
          kind: "wolf_kill",
          day: this.day,
          prompt:
            "Vote for the player the wolves should kill tonight." +
            (this.rules.wolfSelfKnife ? " You may also choose a fellow wolf or yourself." : "") +
            (canSkip ? ' Or vote "none" to kill nobody tonight.' : ""),
          promptKey: "prompt_wolf_vote",
          options: killOptions,
          allowNone: canSkip,
        });
        return { wolf: w.id, target: d.target ?? null };
      }),
    );
    for (const v of wolfVotes) {
      const text = v.target ? this.t("wolf_vote", { voter: this.label(v.wolf), target: this.label(v.target) }) : this.t("wolf_vote_none", { voter: this.label(v.wolf) });
      this.emit("wolf_vote", wolfVis, text, {
        actor: v.wolf,
        data: { target: v.target },
      });
    }
    // A "none" vote counts as a choice of its own when wolves may skip the kill; a tie is broken at random.
    const NOBODY = "__nobody__" as PlayerId;
    const picked = this.plurality(canSkip ? wolfVotes.map((v) => v.target ?? NOBODY) : wolfVotes.map((v) => v.target).filter((x): x is PlayerId => !!x));
    const wolfTarget = picked === NOBODY ? null : picked;
    this.emit("wolf_target", wolfVis, wolfTarget ? this.t("wolf_target", { target: this.label(wolfTarget) }) : this.t("wolf_no_target"), {
      data: { target: wolfTarget },
    });

    // 3. Witch
    let saved = false;
    const poisoned = new Set<PlayerId>();
    for (const w of this.aliveWith("witch")) {
      const potions = this.witch[w.id]!;
      const toldVictim = potions.save ? wolfTarget : null;
      this.emit("witch_info", only(w.id), toldVictim ? this.t("witch_info_victim", { victim: this.label(toldVictim) }) : this.t("witch_info_none"), {
        actor: w.id,
        data: { victim: toldVictim },
      });
      const selfSaveOk =
        this.rules.witchSelfSave === "always" || (this.rules.witchSelfSave === "first_night" && this.day === 1);
      const canSave = potions.save && !!toldVictim && (toldVictim !== w.id || selfSaveOk);
      const canPoison = potions.poison;
      if (!canSave && !canPoison) continue;
      const d = await this.ask(w.id, {
        kind: "witch_act",
        day: this.day,
        prompt: this.rules.witchOnePotionPerNight
          ? "Decide whether to use your save potion on the victim, poison someone, or do nothing. At most one potion per night."
          : "Decide whether to use your save potion on the victim, poison someone, or do nothing.",
        promptKey: this.rules.witchOnePotionPerNight ? "prompt_witch_one" : "prompt_witch",
        options: this.alive().filter((p) => p.id !== w.id).map((p) => p.id),
        allowNone: true,
        witch: { victim: toldVictim, canSave, canPoison },
      });
      const action = d.action ?? "none";
      if (action === "save" && toldVictim) {
        potions.save = false;
        saved = true;
        this.emit("witch_action", only(w.id), this.t("witch_save", { target: this.label(toldVictim) }), { actor: w.id, data: { action, target: toldVictim } });
      } else if (action === "poison" && d.target) {
        potions.poison = false;
        poisoned.add(d.target);
        this.emit("witch_action", only(w.id), this.t("witch_poison", { target: this.label(d.target) }), { actor: w.id, data: { action, target: d.target } });
      } else {
        this.emit("witch_action", only(w.id), this.t("witch_none"), { actor: w.id, data: { action: "none" } });
      }
    }

    // 4. Seer
    for (const s of this.aliveWith("seer")) {
      const checked = new Set((this.seerResults[s.id] ?? []).map((r) => r.target));
      const options = this.alive().filter((p) => p.id !== s.id && !checked.has(p.id)).map((p) => p.id);
      if (options.length === 0) continue;
      const d = await this.ask(s.id, {
        kind: "seer_check",
        day: this.day,
        prompt: "Choose one player to check. You will privately learn if they are a wolf.",
        promptKey: "prompt_seer",
        options,
        allowNone: false,
      });
      if (!d.target) continue;
      const wolf = seerSeesWolf(this.get(d.target).role);
      this.seerResults[s.id]!.push({ day: this.day, target: d.target, wolf });
      this.emit("seer_result", only(s.id), this.t(wolf ? "seer_result_wolf" : "seer_result_good", { target: this.label(d.target) }), {
        actor: s.id,
        data: { target: d.target, wolf },
      });
    }

    // 5. Resolve
    const killed: Death[] = [];
    if (wolfTarget) {
      const isGuarded = guarded.has(wolfTarget);
      const dies = isGuarded && saved ? this.rules.guardAndSaveKills : !isGuarded && !saved;
      if (dies) killed.push({ id: wolfTarget, cause: "wolves" });
    }
    for (const id of poisoned) if (!killed.some((d) => d.id === id)) killed.push({ id, cause: "poison" });
    // A lover dies with their partner; at night that is announced with the other deaths, without saying why.
    const deaths = this.markDead(killed);
    this.emit("night_resolution", MODERATOR, this.t("night_resolved", { day: this.day }), {
      data: { wolfTarget, guarded: [...guarded], saved, poisoned: [...poisoned], deaths },
    });

    // Dawn comes in dayPhase: the deaths stay hidden until announced (after a sheriff election, if one is held).
    for (const d of deaths) this.get(d.id).hiddenDeath = true;
    this.pendingDawn = deaths;
  }

  /** Announce last night's deaths, then last words and death triggers (badge, shots). */
  private async announceDawn() {
    const deaths = this.pendingDawn;
    this.pendingDawn = [];
    for (const d of deaths) this.get(d.id).hiddenDeath = false;
    if (deaths.length === 0) {
      this.emit("death", PUBLIC, this.t("peaceful_night"), { data: { ids: [] } });
      return;
    }
    const order = this.rng.shuffle(deaths); // don't leak cause by order
    this.emit("death", PUBLIC, this.t("deaths", { names: order.map((d) => this.label(d.id)).join(", ") }), {
      data: { ids: order.map((d) => d.id) },
    });
    this.revealDeaths(order.map((d) => d.id));
    if (this.checkWin()) return;
    const lastWordsOk =
      this.rules.nightLastWords === "always" || (this.rules.nightLastWords === "first_night" && this.day === 1);
    for (const d of order) {
      if (lastWordsOk) await this.lastWords(d.id);
      await this.deathTriggers([d]);
      if (this.checkWin()) return;
    }
  }

  /** Cupid picks two lovers. Each lover learns their partner and the partner's role; Cupid learns if they now form a third side. */
  private async cupidLink(cupid: PlayerState) {
    const d = await this.ask(cupid.id, {
      kind: "cupid_link",
      day: this.day,
      prompt: "You are Cupid. Choose two different players to become lovers (you may choose yourself).",
      promptKey: "prompt_cupid",
      options: this.alive().map((p) => p.id),
      allowNone: false,
      picks: 2,
    });
    const a = d.target!;
    const b = d.target2!;
    this.lovers = [a, b];
    const third = this.loversThirdSide();
    this.emit("lovers", only(cupid.id), this.t(third ? "cupid_linked_third" : "cupid_linked", { a: this.label(a), b: this.label(b) }), {
      actor: cupid.id,
      data: { lovers: [a, b], thirdSide: third },
    });
    for (const [me, partner] of [[a, b], [b, a]] as const) {
      this.emit("lovers", only(me), this.t(third ? "lover_info_third" : "lover_info", { partner: this.label(partner), role: this.roleLabel(this.get(partner).role) }), {
        data: { partner, partnerRole: this.get(partner).role, thirdSide: third },
      });
    }
  }

  /**
   * Mark players dead. A lover whose partner dies here dies too (heartbreak).
   * Returns everyone who died, in order; players already dead are skipped.
   */
  private markDead(list: Death[]): Death[] {
    const out: Death[] = [];
    const kill = (d: Death) => {
      const p = this.get(d.id);
      if (!p.alive) return;
      p.alive = false;
      out.push(d);
      if (this.lovers?.includes(d.id)) {
        const partner = this.lovers[0] === d.id ? this.lovers[1] : this.lovers[0];
        kill({ id: partner, cause: "heartbreak" });
      }
    };
    for (const d of list) kill(d);
    return out;
  }

  /** Daytime deaths: announce heartbreaks and reveal roles if the rules say so. */
  private announceDayDeaths(deaths: Death[]) {
    for (const d of deaths) {
      if (d.cause === "heartbreak") {
        this.emit("heartbreak", PUBLIC, this.t("heartbreak", { name: this.label(d.id) }), { actor: d.id, data: { id: d.id, dead: d.id } });
      }
    }
    this.revealDeaths(deaths.map((d) => d.id));
  }

  /** Hunters and Wolf Kings shoot when they die, unless they were poisoned, died of heartbreak or self-destructed. */
  private async deathTriggers(deaths: Death[]) {
    await this.passBadge(deaths);
    for (const d of deaths) {
      if (this.checkWin()) return;
      const p = this.get(d.id);
      if (SHOOTER_ROLES.includes(p.role) && d.cause !== "poison" && d.cause !== "heartbreak" && d.cause !== "selfdestruct") await this.shoot(d.id);
    }
  }

  private revealDeaths(ids: PlayerId[]) {
    for (const id of ids) {
      const p = this.get(id);
      if (this.rules.deathReveal === "role") {
        this.emit("note", PUBLIC, this.t("death_reveal_role", { name: this.label(id), role: this.roleLabel(p.role) }), { data: { id, role: p.role } });
      } else if (this.rules.deathReveal === "team") {
        this.emit("note", PUBLIC, this.t("death_reveal_team", { name: this.label(id), team: this.t(`team_${p.team}`) }), { data: { id, team: p.team } });
      }
    }
  }

  private async lastWords(id: PlayerId) {
    const d = await this.ask(id, {
      kind: "last_words",
      day: this.day,
      prompt: "You have died. Give your last words to the players still alive." + passText(false),
      promptKey: "prompt_last_words",
      canPass: true,
    });
    if (d.pass === true) {
      this.emit("speech_pass", PUBLIC, this.t("last_words_pass", { name: this.label(id) }), { actor: id, data: { lastWords: true } });
      return;
    }
    this.emit("last_words", PUBLIC, this.t("last_words", { speaker: this.label(id), text: d.speech ?? "" }), {
      actor: id,
      data: { speech: d.speech },
    });
  }

  /** A dead Hunter or Wolf King may shoot one living player. Shooting shows their role to everyone. */
  private async shoot(id: PlayerId) {
    const shooter = this.get(id);
    const wolfKing = shooter.role === "wolf_king";
    const d = await this.ask(id, {
      kind: wolfKing ? "wolf_king_shoot" : "hunter_shoot",
      day: this.day,
      prompt: wolfKing
        ? "You are the Wolf King and you have died. You may shoot one living player, who dies with you, or shoot no one."
        : "You are the Hunter and you have died. You may shoot one living player, who dies with you, or shoot no one.",
      promptKey: wolfKing ? "prompt_wolf_king" : "prompt_hunter",
      options: this.alive().map((p) => p.id),
      allowNone: true,
    });
    if (!d.target) {
      this.emit("hunter_shot", PUBLIC, this.t("hunter_no_shot", { hunter: this.label(id) }), { actor: id, data: { target: null, role: shooter.role } });
      return;
    }
    shooter.shownRole = shooter.role;
    const deaths = this.markDead([{ id: d.target, cause: "shot" }]);
    this.emit("hunter_shot", PUBLIC, this.t(wolfKing ? "wolf_king_shot" : "hunter_shot", { hunter: this.label(id), target: this.label(d.target) }), {
      actor: id,
      data: { target: d.target, role: shooter.role },
    });
    this.announceDayDeaths(deaths);
    // A player who is shot can shoot too, if they are a Hunter or Wolf King.
    await this.deathTriggers(deaths);
  }

  /** One public speech, or a pass. Returns true if the player spoke. */
  private async daySpeech(id: PlayerId, prompt: string, promptKey: string, extra: Record<string, unknown> = {}): Promise<boolean> {
    const { speech, long, passed } = await this.speech("speak", id, prompt, promptKey);
    if (passed) return false;
    this.emit("speech", PUBLIC, this.t("speech", { speaker: this.label(id), text: speech }), {
      actor: id,
      data: { speech, ...(long ? { long: true } : {}), ...extra },
    });
    return true;
  }

  /** One speech in the wolves' chat, or a pass. Returns true if the wolf spoke. */
  private async wolfSpeech(id: PlayerId, prompt: string, promptKey: string, extra: Record<string, unknown> = {}): Promise<boolean> {
    const { speech, long, passed } = await this.speech("wolf_chat", id, prompt, promptKey);
    if (passed) return false;
    this.emit("wolf_chat", WOLVES, this.t("wolf_chat", { speaker: this.label(id), text: speech }), {
      actor: id,
      data: { speech, ...(long ? { long: true } : {}), ...extra },
    });
    return true;
  }

  /**
   * Ask for one speech in the current conversation. With say tokens limited, each speech a player
   * makes in a conversation costs one more token than their last (1, 2, 3, ...), plus the turn's
   * surcharge (an interrupt). Tokens are paid when the player actually speaks. A player who can't
   * afford it passes without being asked. A player who can afford `longSpeechCost` more may make
   * this a long speech: double the length limit. Any speech may be passed; a pass costs nothing and
   * doesn't raise the price of the next speech. The pass is announced to the speech's audience.
   */
  private async speech(kind: "speak" | "wolf_chat", id: PlayerId, prompt: string, promptKey: string): Promise<{ speech: string; long: boolean; passed: boolean }> {
    const conv = this.currentConv;
    const longCost = this.rules.longSpeechCost;
    const max = this.rules.maxSpeechChars;
    const limited = conv !== null && conv.limited;
    const left = limited ? (conv.tokens.get(id) ?? 0) : null;
    const cost = limited ? this.nextCost(conv, id) + conv.surcharge : 0;
    const wolves = kind === "wolf_chat";
    const pass = (key: string, data: Record<string, unknown> = {}) => {
      this.emit("speech_pass", wolves ? WOLVES : PUBLIC, this.t(key, { name: this.label(id) }), {
        actor: id,
        data: { channel: wolves ? "wolves" : "day", ...data },
      });
      return { speech: "", long: false, passed: true };
    };
    if (left !== null && left < cost) return pass("speech_pass_broke", { broke: true });
    const canLong = left !== null && longCost > 0 && left - cost >= longCost;
    const d = await this.ask(id, {
      kind,
      day: this.day,
      prompt:
        prompt +
        ` Keep it under ${max} characters.` +
        (left !== null
          ? ` Speaking now costs ${tokensWord(cost)} of your ${left}; each speech you make costs one more than your last. ${resetText(conv!.channel)} Decide whether this is worth spending on or whether to save your tokens for later.`
          : "") +
        (canLong ? ` Set "long_speech" to true to spend ${longCost} more and use up to ${max * 2} characters.` : "") +
        passText(left !== null),
      promptKey,
      maxChars: max,
      canPass: true,
      ...(left !== null ? { tokensLeft: left, speechCost: cost } : {}),
      ...(canLong ? { longSpeechCost: longCost } : {}),
    });
    if (d.pass === true) return pass("speech_pass");
    const long = canLong && d.longSpeech === true;
    if (left !== null) {
      conv!.tokens.set(id, left - cost - (long ? longCost : 0));
      conv!.spoken.set(id, (conv!.spoken.get(id) ?? 0) + 1);
    }
    return { speech: d.speech ?? "", long, passed: false };
  }

  /**
   * Follow-up rounds for one conversation. After the set rounds, every player who can
   * speak here (and, with say tokens limited, afford their next speech) is asked (all at once)
   * whether they want to add something. Those who raise a hand speak in seat order, paying
   * the escalating speech cost. A player who can afford `interruptCost` more may interrupt
   * instead and speak before everyone who only raised a hand. Repeats until nobody raises a hand or the round cap is reached.
   * Tokens are per conversation (see conversation()); interrupts after speeches draw on the same tokens.
   */
  private async followUps(conv: Conversation, speak: (id: PlayerId) => Promise<boolean>) {
    if (!this.rules.followUps) return;
    const { order, channel, tokens, limited } = conv;
    const visibility = channel === "wolves" ? WOLVES : PUBLIC;
    conv.followUp = true;
    for (let round = 0; round < this.rules.maxFollowUpRounds; round++) {
      conv.interrupted.clear();
      const eligible = order.filter((p) => this.present(p) && (!limited || (tokens.get(p.id) ?? 0) >= this.nextCost(conv, p.id)));
      if (!eligible.length) break;
      const answers = await Promise.all(
        eligible.map(async (p) => {
          const left = limited ? tokens.get(p.id)! : null;
          const next = this.nextCost(conv, p.id);
          const cost = next + this.rules.interruptCost;
          // Without a token limit, interrupting is free in follow-up rounds.
          const canInterrupt = this.rules.interruptCost > 0 && (left === null || left >= cost);
          const d = await this.ask(p.id, {
            kind: "raise_hand",
            day: this.day,
            prompt:
              (channel === "wolves"
                ? "The wolves' chat round is over. Do you want to add something before the wolves vote?"
                : "The discussion round is over. Do you want to add something before the vote?") +
              " Only ask if you have something new to say." +
              (left !== null
                ? ` Your next speech costs ${tokensWord(next)} of your ${left}; each speech costs one more than your last. ${resetText(channel)} Decide whether to spend them now or save them.`
                : "") +
              (canInterrupt
                ? left !== null
                  ? ` Or set "interrupt" to true to spend ${cost} instead and speak before everyone else who asks.`
                  : ` Or set "interrupt" to true to speak before everyone else who asks.`
                : ""),
            promptKey: channel === "wolves" ? "prompt_raise_hand_wolves" : "prompt_raise_hand_day",
            tokensLeft: left,
            ...(left !== null ? { speechCost: next } : {}),
            ...(canInterrupt ? { canInterrupt: true, ...(left !== null ? { interruptCost: cost } : {}) } : {}),
          });
          const interrupt = canInterrupt && d.interrupt === true;
          if (interrupt) conv.interrupted.add(p.id);
          return { id: p.id, raise: d.raiseHand === true || interrupt, interrupt };
        }),
      );
      // Interrupters skip the queue: they speak first (in seat order), then everyone else who asked.
      const interrupters = answers.filter((a) => a.interrupt).map((a) => a.id);
      const queue = answers.filter((a) => a.raise && !a.interrupt).map((a) => a.id);
      const hands = [...interrupters, ...queue];
      const names = (ids: PlayerId[]) => ids.map((id) => this.label(id)).join(", ");
      const text = !hands.length
        ? this.t("no_hands")
        : [interrupters.length ? this.t("interrupting", { names: names(interrupters) }) : "", queue.length ? this.t("hands_raised", { names: names(queue) }) : ""]
            .filter(Boolean)
            .join(" ");
      this.emit("hands_raised", visibility, text, { data: { ids: hands, interrupters, channel, round: round + 1 } });
      if (!hands.length) break;
      for (const id of hands) {
        if (!this.present(this.get(id))) continue;
        conv.surcharge = interrupters.includes(id) ? this.rules.interruptCost : 0;
        await this.say(conv, id, () => speak(id));
        conv.surcharge = 0;
      }
    }
  }

  /** Start a conversation (one day's discussion or one night's wolf chat). Say tokens reset here. */
  private conversation(order: PlayerState[], channel: "day" | "wolves"): Conversation {
    return (this.currentConv = {
      order,
      channel,
      limited: this.rules.sayTokens > 0,
      tokens: new Map(order.map((p) => [p.id, this.rules.sayTokens])),
      spoken: new Map(),
      surcharge: 0,
      followUp: false,
      interrupted: new Set(),
    });
  }

  /** What a player's next speech in this conversation costs: 1 for the first, 2 for the second, and so on. */
  private nextCost(conv: Conversation, id: PlayerId): number {
    return (conv.spoken.get(id) ?? 0) + 1;
  }

  /**
   * One speech, then the chance to interrupt. After every speech, each other player in the
   * conversation who can afford their next speech plus `interruptCost` tokens is asked (all at once, so it adds one
   * round-trip of latency, not one per player) whether they want to speak next. Those who do
   * pay the cost and speak in seat order; after them, the others get the same chance again.
   * Runs only when interruptCost > 0. With say tokens limited, interrupts cost tokens, so it always
   * ends. Without a limit, interrupts are free but only offered in follow-up rounds, once per player
   * per round, so it ends too.
   */
  private async say(conv: Conversation, id: PlayerId, speech: () => Promise<boolean>) {
    // A pass adds nothing to react to, so nobody is asked whether to interrupt it.
    if (!(await speech())) return;
    const extra = this.rules.interruptCost;
    if (extra <= 0 || (!conv.limited && !conv.followUp)) return;
    const costOf = (pid: PlayerId) => this.nextCost(conv, pid) + extra;
    const canAfford = (pid: PlayerId) => (conv.limited ? (conv.tokens.get(pid) ?? 0) >= costOf(pid) : !conv.interrupted.has(pid));
    let last = id;
    for (;;) {
      if (this.checkWin()) return;
      const eligible = conv.order.filter((p) => this.present(p) && p.id !== last && canAfford(p.id));
      if (!eligible.length) return;
      const lastName = this.label(last);
      const answers = await Promise.all(
        eligible.map(async (p) => {
          const left = conv.limited ? conv.tokens.get(p.id)! : null;
          const cost = costOf(p.id);
          const d = await this.ask(p.id, {
            kind: "interrupt",
            day: this.day,
            prompt:
              `${lastName} just finished speaking${conv.channel === "wolves" ? " in the wolves' private chat" : ""}. ` +
              "Bring your plan up to date with what was just said: refresh your assessment and notes (claims, suspicions, who you now intend to vote for, your next night action if you have one). " +
              "Then choose whether to interrupt and speak next, before anyone else. " +
              (left !== null
                ? `It costs ${tokensWord(cost)} of your ${left} (your next speech's price plus ${extra} for cutting in). ${resetText(conv.channel)} `
                : "It is free, but you can interrupt only once per follow-up round. ") +
              "Only interrupt if it cannot wait; otherwise set interrupt to false.",
            promptKey: conv.channel === "wolves" ? "prompt_interrupt_wolves" : "prompt_interrupt_day",
            tokensLeft: left,
            canInterrupt: true,
            ...(left !== null ? { interruptCost: cost } : {}),
          });
          return d.interrupt === true ? p.id : null;
        }),
      );
      const ids = answers.filter((x): x is PlayerId => x !== null);
      if (!ids.length) return;
      for (const x of ids) conv.interrupted.add(x);
      this.emit("interrupted", conv.channel === "wolves" ? WOLVES : PUBLIC, this.t("interrupting", { names: ids.map((x) => this.label(x)).join(", ") }), {
        data: { ids, after: last, channel: conv.channel },
      });
      let spoke = false;
      for (const x of ids) {
        if (!this.present(this.get(x))) continue;
        conv.surcharge = extra;
        const said =
          conv.channel === "wolves"
            ? await this.wolfSpeech(x, "You interrupted in the wolves' private chat. Say it now. Only wolves see this.", "prompt_interrupt_speak_wolves", { interrupt: true })
            : await this.daySpeech(x, "You interrupted the day discussion. Say it now. Everyone alive will hear you.", "prompt_interrupt_speak_day", { interrupt: true });
        conv.surcharge = 0;
        if (said) {
          last = x;
          spoke = true;
        }
      }
      if (!spoke) return;
    }
  }

  // ---------- sheriff ----------

  /**
   * Day 1 sheriff election. Everyone alive decides at once whether to run. Candidates give
   * campaign speeches (a conversation of their own, so say tokens, interrupts and long speeches
   * work as usual), then wolves may self-destruct, then each candidate may withdraw. Players who never ran vote among the
   * candidates left; a tie means the tied candidates speak again and the same voters revote, and a
   * second tie loses the badge. Held before last night's deaths are announced. A self-destruct
   * after the speeches postpones it to the next day once; a second one loses the badge.
   * Returns true if the day ended during the election.
   */
  private async sheriffElection(): Promise<boolean> {
    const postponed = this.day > 1;
    this.emit("phase", PUBLIC, this.t(postponed ? "sheriff_begins_again" : "sheriff_begins"));
    // Last night's victims don't know yet that they died, so they take part like everyone else.
    const living = this.inPlay();
    const answers = await Promise.all(
      living.map(async (p) => {
        const d = await this.ask(p.id, {
          kind: "sheriff_run",
          day: this.day,
          prompt:
            "The sheriff election begins. Do you run for sheriff? The sheriff's day vote counts as 1.5 votes, they choose which way the discussion goes and speak last, and they pass the badge on when they die. Candidates give a campaign speech; players who don't run vote.",
          promptKey: "prompt_sheriff_run",
        });
        return d.run === true ? p : null;
      }),
    );
    let candidates = answers.filter((p): p is PlayerState => !!p);
    this.emit("sheriff_candidates", PUBLIC, candidates.length ? this.t("sheriff_candidates", { names: candidates.map((p) => this.label(p.id)).join(", ") }) : this.t("sheriff_no_candidates"), {
      data: { ids: candidates.map((p) => p.id) },
    });
    const noSheriff = (key = "sheriff_none") => {
      this.electionDay = 0;
      this.emit("sheriff_result", PUBLIC, this.t(key), { data: { sheriff: null } });
      return false;
    };
    if (!candidates.length) {
      this.electionDay = 0;
      return false;
    }
    const ranIds = new Set(candidates.map((p) => p.id));
    if (candidates.length === living.length) return noSheriff(); // nobody is left to vote

    // Campaign speeches.
    const conv = this.conversation(candidates, "day");
    for (const c of candidates) {
      if (!this.present(c)) continue;
      await this.say(conv, c.id, () =>
        this.daySpeech(c.id, "Give your campaign speech for sheriff. Everyone alive will hear you.", "prompt_sheriff_speech", { sheriff: true }),
      );
    }
    this.currentConv = null;

    // Wolves may self-destruct now. The first time, the election moves to the next day; the second time, the badge is lost.
    if ((await this.dayActions("election")) === "selfdestruct") {
      if (postponed) {
        this.electionDay = 0;
        this.emit("sheriff_result", PUBLIC, this.t("sheriff_lost_explode"), { data: { sheriff: null } });
      } else {
        this.electionDay = this.day + 1;
        this.emit("sheriff_result", PUBLIC, this.t("sheriff_postponed"), { data: { sheriff: null, postponed: true } });
      }
      return true;
    }
    if (this.checkWin()) return true;

    // Withdrawals.
    candidates = candidates.filter((c) => this.present(c));
    if (candidates.length > 1) {
      const stays = await Promise.all(
        candidates.map(async (c) => {
          const d = await this.ask(c.id, {
            kind: "sheriff_withdraw",
            day: this.day,
            prompt: "Campaign speeches are over. Do you stay in the sheriff race or withdraw? A player who withdraws cannot vote for sheriff.",
            promptKey: "prompt_sheriff_withdraw",
          });
          return { c, withdraw: d.withdraw === true };
        }),
      );
      for (const s of stays.filter((x) => x.withdraw)) {
        this.emit("sheriff_withdraw", PUBLIC, this.t("sheriff_withdraw", { name: this.label(s.c.id) }), { actor: s.c.id });
      }
      candidates = stays.filter((x) => !x.withdraw).map((x) => x.c);
    }
    if (!candidates.length) return noSheriff();
    this.electionDay = 0;
    if (candidates.length === 1) {
      this.setSheriff(candidates[0]!.id);
      this.emit("sheriff_result", PUBLIC, this.t("sheriff_unopposed", { name: this.label(candidates[0]!.id) }), { data: { sheriff: candidates[0]!.id } });
      return false;
    }

    const voters = this.inPlay().filter((p) => !ranIds.has(p.id) && p.canVote);
    let ids = candidates.map((c) => c.id);
    let tied = await this.sheriffVote(voters, ids);
    if (tied.length > 1) {
      this.emit("phase", PUBLIC, this.t("sheriff_tie", { names: tied.map((id) => this.label(id)).join(", ") }));
      for (const id of tied) {
        await this.daySpeech(id, "You are tied in the sheriff vote. Make your case again before the revote.", "prompt_sheriff_tie", { sheriff: true, tie: true });
      }
      ids = tied;
      tied = await this.sheriffVote(voters, ids);
    }
    if (tied.length !== 1) return noSheriff();
    this.setSheriff(tied[0]!);
    this.emit("sheriff_result", PUBLIC, this.t("sheriff_elected", { name: this.label(tied[0]!) }), { data: { sheriff: tied[0] } });
    return false;
  }

  /** One round of sheriff voting (one vote each). Secret when sheriffVotesAnonymous (the anonymous-votes rule unless overridden). Returns the leaders. */
  private async sheriffVote(voters: PlayerState[], candidates: PlayerId[]): Promise<PlayerId[]> {
    const ballots = await Promise.all(
      voters.map(async (v) => {
        const d = await this.ask(v.id, {
          kind: "sheriff_vote",
          day: this.day,
          prompt: "Vote for the candidate you want as sheriff, or abstain.",
          promptKey: "prompt_sheriff_vote",
          options: this.rng.shuffle(candidates),
          allowNone: true,
        });
        return { voter: v.id, target: d.target ?? null };
      }),
    );
    const anonymous = sheriffVotesAnonymous(this.rules);
    for (const b of ballots) {
      const text = b.target
        ? this.t("sheriff_vote_cast", { voter: this.label(b.voter), target: this.label(b.target) })
        : this.t("vote_abstain", { voter: this.label(b.voter) });
      this.emit("sheriff_vote", anonymous ? only(b.voter) : PUBLIC, text, { actor: b.voter, data: { target: b.target, ...(anonymous ? { secret: true } : {}) } });
    }
    const counts = new Map<PlayerId, number>();
    for (const b of ballots) if (b.target) counts.set(b.target, (counts.get(b.target) ?? 0) + 1);
    const tally = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const abstained = ballots.filter((b) => !b.target).length;
    const tallyText = tally.length ? tally.map(([id, n]) => `${this.label(id)} ${n}`).join(", ") : this.t("none");
    this.emit("sheriff_vote", PUBLIC, this.t(anonymous ? "sheriff_tally_anon" : "sheriff_tally", { tally: tallyText, abstained }), {
      data: { tally: Object.fromEntries(tally), ...(anonymous ? { anonymous: true, abstained } : {}) },
    });
    if (!tally.length) return [];
    const top = tally[0]![1];
    return tally.filter(([, n]) => n === top).map(([id]) => id);
  }

  private setSheriff(id: PlayerId | null) {
    this.sheriff = id;
  }

  /**
   * The sheriff chooses which way the day discussion goes. It starts next to the sheriff and
   * the sheriff speaks last. Without a living sheriff, a random seat starts and it goes clockwise.
   */
  private async speakingOrder(): Promise<PlayerState[]> {
    const living = this.alive();
    const sheriff = this.sheriff ? this.get(this.sheriff) : null;
    if (!sheriff?.alive) {
      const start = this.rng.int(living.length);
      const order = [...living.slice(start), ...living.slice(0, start)];
      // Say who starts, so every view can show the speaking order.
      if (order.length) {
        this.emit("speaking_order", PUBLIC, this.t("speaking_order", { name: this.label(order[0]!.id) }), {
          data: { direction: "clockwise", order: order.map((p) => p.id) },
        });
      }
      return order;
    }
    const d = await this.ask(sheriff.id, {
      kind: "sheriff_order",
      day: this.day,
      prompt: "You are the sheriff. Choose which way today's discussion goes round the table: clockwise (up the seat numbers) or counterclockwise. It starts next to you and you speak last.",
      promptKey: "prompt_sheriff_order",
    });
    const dir = d.direction === "counterclockwise" ? "counterclockwise" : "clockwise";
    const ring = dir === "clockwise" ? living : [...living].reverse();
    const i = ring.findIndex((p) => p.id === sheriff.id);
    const order = [...ring.slice(i + 1), ...ring.slice(0, i), sheriff];
    this.emit("sheriff_order", PUBLIC, this.t("sheriff_order", { name: this.label(sheriff.id), dir: this.t(`dir_${dir}`) }), {
      actor: sheriff.id,
      data: { direction: dir, order: order.map((p) => p.id) },
    });
    return order;
  }

  /** A sheriff who died passes the badge to a living player or tears it up. A self-destructing sheriff loses it. */
  private async passBadge(deaths: Death[]) {
    const d = deaths.find((x) => x.id === this.sheriff);
    if (!d) return;
    const from = d.id;
    if (d.cause === "selfdestruct" || !this.alive().length) {
      this.setSheriff(null);
      this.emit("badge", PUBLIC, this.t("badge_lost", { name: this.label(from) }), { actor: from, data: { from, to: null } });
      return;
    }
    const choice = await this.ask(from, {
      kind: "sheriff_pass",
      day: this.day,
      prompt: "You were the sheriff and you have died. Pass the sheriff's badge to a living player, or choose none to tear it up.",
      promptKey: "prompt_sheriff_pass",
      options: this.alive().map((p) => p.id),
      allowNone: true,
    });
    const to = choice.target ?? null;
    this.setSheriff(to);
    this.emit("badge", PUBLIC, to ? this.t("badge_passed", { from: this.label(from), to: this.label(to) }) : this.t("badge_torn", { name: this.label(from) }), {
      actor: from,
      data: { from, to },
    });
  }

  private async dayPhase() {
    this.phase = "dawn";
    this.emit("phase", PUBLIC, this.t("day_breaks", { day: this.day }));
    // The sheriff election comes before last night's deaths are announced, so the night's victims
    // can still run and vote. A self-destruct during it ends the day after the announcement.
    let ended = false;
    if (this.rules.sheriff && this.electionDay === this.day && !this.checkWin()) ended = await this.sheriffElection();
    await this.announceDawn();
    if (ended || this.checkWin()) return;
    this.phase = "day";
    // Speaking order: the sheriff's choice, or a random living seat going clockwise.
    const order = await this.speakingOrder();
    const conv = this.conversation(order, "day");
    for (let round = 0; round < this.rules.speechRounds; round++) {
      for (const p of order) {
        if (!p.alive) continue;
        await this.say(conv, p.id, () =>
          this.daySpeech(
            p.id,
            round === 0
              ? "It is your turn to speak in the day discussion. Everyone alive will hear you."
              : "Another round of discussion. Respond to what others said.",
            round === 0 ? "prompt_speak" : "prompt_speak_again",
          ),
        );
      }
    }
    if (this.rules.speechRounds > 0) {
      await this.followUps(conv, (id) =>
        this.daySpeech(id, "You asked to add something to the day discussion. Say it now. Everyone alive will hear you.", "prompt_day_followup"),
      );
    }
    this.currentConv = null;

    // Knights may duel and White Wolf Kings may self-destruct before the vote. Either can end the day.
    if (await this.dayActions("day")) return;
    if (this.checkWin()) return;

    this.phase = "vote";
    this.emit("phase", PUBLIC, this.t("vote_begins"));
    let candidates = this.alive().map((p) => p.id);
    let outcome = await this.vote(candidates);
    if (outcome.tied.length > 1) {
      this.emit("phase", PUBLIC, this.t("revote_begins", { names: outcome.tied.map((id) => this.label(id)).join(", ") }));
      for (const id of outcome.tied) {
        await this.daySpeech(id, "You are tied in the vote. Make your case before the revote.", "prompt_speak_tie", { tie: true });
      }
      candidates = outcome.tied;
      outcome = await this.vote(candidates);
    }
    const out = outcome.tied.length === 1 ? outcome.tied[0]! : null;
    if (!out) {
      this.emit("vote_result", PUBLIC, this.t("no_elimination"), { data: { eliminated: null } });
      return;
    }
    const p = this.get(out);
    if (p.role === "idiot" && !p.idiotRevealed) {
      p.idiotRevealed = true;
      p.canVote = false;
      this.emit("idiot_revealed", PUBLIC, this.t("idiot_revealed", { name: this.label(out) }), { actor: out });
      if (this.sheriff === out) {
        // A revealed Idiot can't vote, so the badge is lost.
        this.setSheriff(null);
        this.emit("badge", PUBLIC, this.t("badge_lost", { name: this.label(out) }), { actor: out, data: { from: out, to: null } });
      }
      return;
    }
    const deaths = this.markDead([{ id: out, cause: "vote" }]);
    this.lastVotedOut = out;
    this.emit("vote_result", PUBLIC, this.t("eliminated", { name: this.label(out) }), { data: { eliminated: out } });
    // Announce first: a Jester's lover dies of heartbreak even though the game ends at once.
    this.announceDayDeaths(deaths);
    if (p.role === "jester") {
      // The Jester wins alone the moment the village votes them out.
      this.winner = "jester";
      return;
    }
    if (this.checkWin()) return;
    await this.lastWords(out);
    await this.deathTriggers(deaths);
  }

  /**
   * Daytime actions, asked of everyone who can take one (all at once) and resolved in seat order.
   * "day" (after the discussion, before the vote): Knights with an unused duel, White Wolf Kings
   * (self-destruct taking a player) and any other wolf except the Hidden Wolf (self-destruct alone).
   * "election" (after the campaign speeches): the self-destructs only.
   * Returns "selfdestruct" or "duel" if the day ends now with no vote, otherwise null.
   */
  private async dayActions(when: "day" | "election"): Promise<"selfdestruct" | "duel" | null> {
    const canDestruct = (p: PlayerState) => this.rules.selfDestruct && p.team === "wolves" && p.role !== "hidden_wolf" && p.role !== "white_wolf_king";
    const actors = this.alive().filter(
      (p) => p.role === "white_wolf_king" || canDestruct(p) || (when === "day" && p.role === "knight" && !this.knightUsed[p.id]),
    );
    if (!actors.length) return null;
    const others = (p: PlayerState) => this.inPlay().filter((x) => x.id !== p.id).map((x) => x.id);
    const answers = await Promise.all(
      actors.map(async (p) => {
        if (p.role === "knight") {
          const d = await this.ask(p.id, {
            kind: "knight_duel",
            day: this.day,
            prompt:
              "You are the Knight. Before the vote you may reveal yourself and duel one player. If they are a wolf, they die and the day ends with no vote. If not, you die. You can duel only once per game. Choose a player, or none to wait.",
            promptKey: "prompt_knight",
            options: others(p),
            allowNone: true,
          });
          return { p, target: d.target ?? null, destruct: false };
        }
        if (p.role === "white_wolf_king") {
          const d = await this.ask(p.id, {
            kind: "white_wolf_explode",
            day: this.day,
            prompt:
              (when === "election"
                ? "You are the White Wolf King. The campaign speeches are over. You may self-destruct now: you reveal yourself and die, and you may take one player with you. The election moves to tomorrow (or the badge is lost if it was already moved) and the day ends."
                : "You are the White Wolf King. Before the vote you may self-destruct: you reveal yourself and die, and you may take one player with you. The day then ends with no vote.") +
              " Decide whether to self-destruct now. If you do, you may take one player with you, or take no one.",
            promptKey: when === "election" ? "prompt_white_wolf_election" : "prompt_white_wolf",
            options: others(p),
            allowNone: true,
          });
          // Older replies carry only a target: a target means self-destruct and take them.
          const destruct = d.destruct ?? !!d.target;
          return { p, target: destruct ? (d.target ?? null) : null, destruct };
        }
        const d = await this.ask(p.id, {
          kind: "wolf_self_destruct",
          day: this.day,
          prompt:
            when === "election"
              ? "You are a wolf. The campaign speeches are over. You may self-destruct now: you reveal yourself as a wolf and die at once, with no last words. The election moves to tomorrow (or the badge is lost if it was already moved) and the day ends. Do you self-destruct?"
              : "You are a wolf. Before the vote you may self-destruct: you reveal yourself as a wolf and die at once, with no last words, and the day ends with no vote. Do you self-destruct?",
          promptKey: when === "election" ? "prompt_self_destruct_election" : "prompt_self_destruct",
        });
        return { p, target: null, destruct: d.destruct === true };
      }),
    );
    for (const { p, target, destruct } of answers) {
      if (!p.alive) continue;
      if (destruct) {
        await this.selfDestruct(p, target);
        return "selfdestruct";
      }
      if (p.role !== "knight" || !target || !this.get(target).alive) continue;
      this.knightUsed[p.id] = true;
      p.shownRole = "knight";
      const wolf = this.get(target).team === "wolves";
      const deaths = this.markDead([{ id: wolf ? target : p.id, cause: "duel" }]);
      this.emit("knight_duel", PUBLIC, this.t(wolf ? "knight_duel_wolf" : "knight_duel_good", { knight: this.label(p.id), target: this.label(target) }), {
        actor: p.id,
        data: { target, wolf, dead: wolf ? target : p.id },
      });
      this.announceDayDeaths(deaths);
      if (this.checkWin()) return "duel";
      await this.deathTriggers(deaths);
      if (this.checkWin() || wolf) return "duel";
    }
    return null;
  }

  /**
   * A wolf self-destructs: they reveal themself and die at once with no last words (a Wolf King
   * can't shoot, a sheriff's badge is lost). A White Wolf King may take one player with them, who
   * gets their death triggers as usual. The caller ends the day.
   */
  private async selfDestruct(p: PlayerState, target: PlayerId | null) {
    p.shownRole = p.role;
    const list: Death[] = [{ id: p.id, cause: "selfdestruct" }];
    if (target) list.push({ id: target, cause: "explode" });
    const deaths = this.markDead(list);
    if (target) {
      this.emit("white_wolf_explode", PUBLIC, this.t("white_wolf_explode", { name: this.label(p.id), target: this.label(target) }), {
        actor: p.id,
        data: { target, dead: [p.id, target] },
      });
    } else {
      this.emit("self_destruct", PUBLIC, this.t("self_destruct", { name: this.label(p.id), role: this.roleLabel(p.role) }), {
        actor: p.id,
        data: { dead: p.id, role: p.role },
      });
    }
    this.announceDayDeaths(deaths);
    if (this.checkWin()) return;
    await this.deathTriggers(deaths);
  }

  /** Simultaneous vote. Returns the players with the most votes (empty if nobody voted). */
  private async vote(candidates: PlayerId[]): Promise<{ tied: PlayerId[] }> {
    const voters = this.alive().filter((p) => p.canVote);
    const ballots = await Promise.all(
      voters.map(async (v) => {
        const d = await this.ask(v.id, {
          kind: "vote",
          day: this.day,
          prompt: "Vote for one player to eliminate, or abstain.",
          promptKey: "prompt_vote",
          options: this.rng.shuffle(candidates.filter((c) => c !== v.id)),
          allowNone: true,
        });
        return { voter: v.id, target: d.target ?? null };
      }),
    );
    // With anonymous votes each ballot is visible only to its voter (the moderator log and the
    // replay still have every ballot); everyone else learns only the tally below.
    const anonymous = this.rules.anonymousVotes;
    for (const b of ballots) {
      const text = b.target
        ? this.t("vote_cast", { voter: this.label(b.voter), target: this.label(b.target) })
        : this.t("vote_abstain", { voter: this.label(b.voter) });
      this.emit("vote_cast", anonymous ? only(b.voter) : PUBLIC, text, { actor: b.voter, data: { target: b.target, ...(anonymous ? { secret: true } : {}) } });
    }
    // The sheriff's vote counts 1.5.
    const counts = new Map<PlayerId, number>();
    for (const b of ballots) if (b.target) counts.set(b.target, (counts.get(b.target) ?? 0) + (b.voter === this.sheriff ? 1.5 : 1));
    const tally = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const abstained = ballots.filter((b) => !b.target).length;
    const tallyText = tally.length ? tally.map(([id, n]) => `${this.label(id)} ${n}`).join(", ") : this.t("none");
    this.emit(
      "vote_result",
      PUBLIC,
      anonymous ? this.t("vote_result_anon", { tally: tallyText, abstained }) : this.t("vote_result", { tally: tallyText }),
      { data: { tally: Object.fromEntries(tally), ...(anonymous ? { anonymous: true, abstained } : {}) } },
    );
    if (!tally.length) return { tied: [] };
    const top = tally[0]![1];
    return { tied: tally.filter(([, n]) => n === top).map(([id]) => id) };
  }

  private plurality(targets: PlayerId[]): PlayerId | null {
    if (!targets.length) return null;
    const counts = new Map<PlayerId, number>();
    for (const t of targets) counts.set(t, (counts.get(t) ?? 0) + 1);
    const max = Math.max(...counts.values());
    return this.rng.pick([...counts.entries()].filter(([, n]) => n === max).map(([id]) => id));
  }

  /** Sets this.winner and returns true if the game is over. */
  checkWin(): boolean {
    if (this.winner) return true;
    const living = this.alive();
    // Lovers on opposite teams (with their Cupid) win once nobody else is left.
    const loversSide = this.loversSide();
    if (loversSide.size && this.lovers!.every((id) => this.get(id).alive) && living.every((p) => loversSide.has(p.id))) {
      this.winner = "lovers";
      return true;
    }
    const allWolves = living.filter((p) => p.team === "wolves").length;
    if (allWolves === 0) {
      this.winner = "village";
      return true;
    }
    // A wolf in love with a non-wolf plays for the lovers now, so the wolves' count leaves them out.
    const wolves = living.filter((p) => p.team === "wolves" && !loversSide.has(p.id)).length;
    const others = living.length - wolves;
    if (wolves > 0 && wolves >= others) {
      // Parity: the wolves control every vote from here.
      this.winner = "wolves";
      return true;
    }
    if (wolves > 0 && this.rules.winCondition === "side") {
      const villagersAlive = living.filter((p) => p.role === "villager").length;
      const powersAlive = living.filter((p) => ROLES[p.role].power).length;
      const hadVillagers = (this.roles.villager ?? 0) > 0;
      const hadPowers = ROLE_NAMES.some((r) => ROLES[r].power && (this.roles[r] ?? 0) > 0);
      if ((hadVillagers && villagersAlive === 0) || (hadPowers && powersAlive === 0)) {
        this.winner = "wolves";
        return true;
      }
    }
    return false;
  }

  private finish() {
    this.phase = "end";
    const winText =
      this.winner === "village"
        ? this.t("win_village")
        : this.winner === "wolves"
          ? this.t("win_wolves")
          : this.winner === "lovers"
            ? this.t("win_lovers")
            : this.winner === "jester"
              ? this.t("win_jester")
              : this.t("win_draw", { days: this.day });
    this.emit("game_over", PUBLIC, this.t("game_over", { winner: winText }), { data: { winner: this.winner } });
    this.emit("note", PUBLIC, this.t("roles_were", {
      roles: this.players.map((p) => `${this.label(p.id)} ${this.roleLabel(p.role)}`).join(", "),
    }), { data: { roles: Object.fromEntries(this.players.map((p) => [p.id, p.role])) } });
  }

  result(): GameResult {
    return {
      winner: this.winner ?? "draw",
      days: this.day,
      seed: this.seed,
      roles: { ...this.roles },
      rules: { ...this.rules },
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        role: p.role,
        team: p.team,
        alive: p.alive,
        agent: p.agent.label,
        ...(p.style ? { style: p.style } : {}),
        ...(this.sideOf(p.id) !== p.team ? { side: this.sideOf(p.id) } : {}),
      })),
      ...(this.lovers ? { lovers: [...this.lovers] as [PlayerId, PlayerId] } : {}),
      ...(this.sheriff ? { sheriff: this.sheriff } : {}),
      events: this.log.events,
      brains: this.brains,
      ...(this.currentConv?.limited ? { sayTokens: this.sayTokensFor("moderator") } : {}),
      ...(this.tokenLog.length ? { sayTokenLog: this.tokenLog.map((x) => ({ ...x })) } : {}),
      ...(this.memoriesGiven ? { memoriesGiven: this.memoriesGiven } : {}),
    };
  }
}
