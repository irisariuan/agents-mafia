// Core types shared by the engine, agents and UI.

import type { TokenUsage } from "../providers/pricing.ts";

export type PlayerId = string; // "P1", "P2", ...

/** "neutral" is for solo roles (the Jester) who are on nobody's side. */
export type Team = "wolves" | "village" | "neutral";

export type RoleName =
  | "werewolf"
  | "villager"
  | "seer"
  | "witch"
  | "hunter"
  | "guard"
  | "idiot"
  | "wolf_king"
  | "white_wolf_king"
  | "hidden_wolf"
  | "knight"
  | "gravekeeper"
  | "cupid"
  | "jester";

/** How many of each role are in the game. Every count is adjustable. */
export type RoleCounts = Partial<Record<RoleName, number>>;

export type WinCondition = "parity" | "side";
export type DeathReveal = "none" | "team" | "role";
export type WitchSelfSave = "never" | "first_night" | "always";
export type LastWords = "never" | "first_night" | "always";

/** Whether sheriff election votes are secret: follow the anonymous-votes rule, or always on / off. */
export type SheriffVoteSecrecy = "follow" | "on" | "off";

export interface Rules {
  /** parity: wolves win when wolves >= other living players. side: wolves win when all plain villagers or all power roles are dead. */
  winCondition: WinCondition;
  /** What the moderator says about a dead player's role. */
  deathReveal: DeathReveal;
  /** Can the guard protect the same player two nights in a row? */
  guardCanRepeat: boolean;
  /** Can the guard protect themself? */
  guardCanSelf: boolean;
  /** If the guard protects and the witch saves the same victim, the victim dies anyway. */
  guardAndSaveKills: boolean;
  witchSelfSave: WitchSelfSave;
  /** Witch may use at most one potion per night. */
  witchOnePotionPerNight: boolean;
  /** Last words for players killed at night. Voted-out players always get last words. */
  nightLastWords: LastWords;
  /** Rounds of private wolf chat before the wolves vote on a victim. */
  wolfChatRounds: number;
  /** Rounds of public speeches per day (each living player speaks once per round). */
  speechRounds: number;
  /** After the set rounds of a conversation (day discussion or wolf chat), ask who wants to say more; repeat until nobody does. */
  followUps: boolean;
  /** Say tokens each player gets per conversation (0 = no limit). A player's 1st speech costs 1, the 2nd 2, and so on; passing is free. Resets every conversation (every day, every night's wolf chat). */
  sayTokens: number;
  /** Safety cap on follow-up rounds per conversation. */
  maxFollowUpRounds: number;
  /** Day votes are secret: everyone sees only the tally; each voter sees their own vote. The moderator and the replay see all. */
  anonymousVotes: boolean;
  /** Secret sheriff election votes: "follow" uses anonymousVotes, "on"/"off" override it. */
  anonymousSheriffVotes: SheriffVoteSecrecy;
  /** Sheriff election on day 1: candidates campaign, may withdraw, the others vote. The sheriff's day vote counts 1.5, they pick the speaking direction and speak last, and they pass or tear up the badge when they die. */
  sheriff: boolean;
  /** Wolves (all but the Hidden Wolf) may self-destruct during the day: after the sheriff campaign speeches or after the discussion. They die with no last words and the day ends; during the election it moves to the next day (a second time loses the badge). */
  selfDestruct: boolean;
  /** Wolves may vote "none" at night; if "none" gets the most wolf votes, nobody is attacked (空刀). */
  wolfSkipKill: boolean;
  /** Wolves may attack a fellow wolf or themselves at night (自刀). It is a normal wolf kill: the Witch may save and the Guard may protect. */
  wolfSelfKnife: boolean;
  /** Show every player's remaining say tokens to everyone in the conversation. Off: each player sees only their own. */
  showSayTokens: boolean;
  /** Extra say tokens for a long speech (double maxSpeechChars). 0 = no long speeches. Needs sayTokens > 0. */
  longSpeechCost: number;
  /** Extra say tokens an interrupt costs on top of the speech's own cost. 0 = no interrupts. With sayTokens 0, interrupts are free but only offered in follow-up rounds, once per player per round. */
  interruptCost: number;
  /** Max characters per speech; longer speeches are cut. */
  maxSpeechChars: number;
  /** Game is a draw after this many days. */
  maxDays: number;
  /** Language the agents speak and write notes in, e.g. "en", "zh", "Japanese". */
  language: string;
  /** Which name list players get: "auto" (follows the language), "en", "zh", "zh-TW", "ja", "ko" or "mixed". */
  playerNames: string;
}

export type Phase =
  | "setup"
  | "night"
  | "dawn"
  | "day"
  | "vote"
  | "end";

/** Who can see an event. The engine filters each player's view by this field. */
export type Visibility =
  | { kind: "public" }
  | { kind: "team"; team: Team }
  | { kind: "players"; ids: PlayerId[] }
  | { kind: "moderator" };

export type EventType =
  | "game_start"
  | "role_assigned"
  | "wolf_roster"
  | "phase"
  | "wolf_chat"
  | "wolf_vote"
  | "wolf_target"
  | "guard_protect"
  | "witch_info"
  | "witch_action"
  | "seer_result"
  | "night_resolution"
  | "death"
  | "speech"
  | "last_words"
  | "vote_cast"
  | "vote_result"
  | "idiot_revealed"
  | "hunter_shot"
  | "lovers"
  | "heartbreak"
  | "knight_duel"
  | "white_wolf_explode"
  | "gravekeeper_result"
  | "self_destruct"
  | "sheriff_candidates"
  | "sheriff_withdraw"
  | "sheriff_vote"
  | "sheriff_result"
  | "sheriff_order"
  | "speaking_order"
  | "badge"
  | "interrupted"
  | "speech_pass"
  | "hands_raised"
  | "game_over"
  | "stand_in"
  | "seat_handover"
  | "note";

export interface GameEvent {
  seq: number;
  day: number;
  phase: Phase;
  type: EventType;
  visibility: Visibility;
  /** The speaker or actor, if any. */
  actor?: PlayerId;
  /** Human-readable text, as the players who can see it will read it. */
  text: string;
  data?: Record<string, unknown>;
}

export interface PlayerInfo {
  id: PlayerId;
  name: string;
  seat: number;
}

/** What a player may know about the table: names and who is alive. Never roles. */
export interface PublicPlayer extends PlayerInfo {
  alive: boolean;
  /** Set only when deathReveal shows it, or for a revealed idiot. */
  revealed?: string;
  canVote: boolean;
  /** Holds the sheriff's badge. */
  sheriff?: boolean;
}

export type DecisionKind =
  | "wolf_chat"
  | "wolf_kill"
  | "guard_protect"
  | "witch_act"
  | "seer_check"
  | "speak"
  | "raise_hand"
  | "interrupt"
  | "vote"
  | "hunter_shoot"
  | "wolf_king_shoot"
  | "cupid_link"
  | "knight_duel"
  | "white_wolf_explode"
  | "wolf_self_destruct"
  | "sheriff_run"
  | "sheriff_withdraw"
  | "sheriff_vote"
  | "sheriff_order"
  | "sheriff_pass"
  | "last_words";

/** A request from the moderator to one player. */
export interface DecisionRequest {
  kind: DecisionKind;
  day: number;
  /** Plain-language instructions for this decision. */
  prompt: string;
  /** Stable id for `prompt`, so interfaces can show it in their own language. */
  promptKey?: string;
  /** Legal targets, if the decision has a target. */
  options?: PlayerId[];
  /** True if the player may choose no target (abstain / skip). */
  allowNone?: boolean;
  /** How many different targets to pick from `options` (Cupid picks 2). Default 1. */
  picks?: number;
  /** Say tokens this player has left in this conversation; null = no limit. */
  tokensLeft?: number | null;
  /** Speech requests: the normal length limit in characters. */
  maxChars?: number;
  /** Speech requests: extra say tokens a long speech (double maxChars) costs, when this player can afford it. */
  longSpeechCost?: number;
  /** The player may interrupt now (raise_hand: skip the queue; interrupt: speak next). */
  canInterrupt?: boolean;
  /** With say tokens limited: what an interrupt would cost in all (next speech + surcharge). Absent when interrupting is free or not offered. */
  interruptCost?: number;
  /** Speech requests: the player may pass (say nothing this turn). */
  canPass?: boolean;
  /** Say tokens this speech costs (speech requests) or the next speech would cost (raise_hand), when tokens are limited. */
  speechCost?: number;
  /** Extra fields for the witch. */
  witch?: {
    victim: PlayerId | null;
    canSave: boolean;
    canPoison: boolean;
  };
}

export interface Decision {
  /** The agent's private assessment (asked for as `assessment`). Goes to the brain log only. */
  thinking?: string;
  /** The API's own thinking summary, if the seat asked for it. Brain log only. */
  nativeThinking?: string;
  /** Updated private notebook. Replaces the previous notebook. */
  notes?: string;
  /** Words said to the audience of this decision (public chat or wolf channel). */
  speech?: string;
  /** Chosen target, or null for none. */
  target?: PlayerId | null;
  /** wolf_self_destruct and white_wolf_explode: true to self-destruct now. */
  destruct?: boolean;
  /** sheriff_run: true to run for sheriff. */
  run?: boolean;
  /** sheriff_withdraw: true to drop out of the race. */
  withdraw?: boolean;
  /** sheriff_order: which way the day discussion goes round the table. */
  direction?: "clockwise" | "counterclockwise";
  /** Cupid only: the second lover. */
  target2?: PlayerId | null;
  /** Witch only. */
  action?: "save" | "poison" | "none";
  /** raise_hand only: true to ask for another turn to speak. */
  raiseHand?: boolean;
  /** raise_hand: spend extra say tokens to speak before everyone else who asked.
   *  interrupt: spend them to speak right after the current speaker. */
  /** Speech only: spend longSpeechCost tokens for double the length limit. */
  longSpeech?: boolean;
  interrupt?: boolean;
  /** Speech only: say nothing this turn. */
  pass?: boolean;
}

/**
 * Everything one player is allowed to know when making a decision.
 * Built fresh from the event log for each request.
 */
export interface PlayerView {
  me: PlayerInfo & { role: RoleName; team: Team; alive: boolean; style?: string };
  /** Fellow wolves, for wolves only. */
  teammates: PlayerId[];
  players: PublicPlayer[];
  rules: Rules;
  roleCounts: RoleCounts;
  /** Events this player can see, in order. */
  events: GameEvent[];
  /** Private role state, e.g. witch potions left, seer results. */
  private: Record<string, unknown>;
  /** This player's own notebook from earlier decisions. */
  notebook: string;
  /** Say tokens left in the conversation in progress, if tokens are limited and this player can see them. */
  sayTokens?: SayTokens | null;
}

/** Remaining say tokens in the current conversation (day discussion or wolf chat). */
export interface SayTokens {
  channel: "day" | "wolves";
  /** Tokens each player starts the conversation with. */
  max: number;
  /** Tokens left, for the players this viewer may see: only themself unless showSayTokens is on. */
  left: Record<PlayerId, number>;
  /** What each of those players' next speech costs (it goes up by one with every speech). */
  next?: Record<PlayerId, number>;
}

export interface BrainEntry {
  day: number;
  phase: Phase;
  kind: DecisionKind;
  thinking?: string;
  /** The API's own thinking summary, when the seat has showThinking on. Brain views only. */
  nativeThinking?: string;
  notes?: string;
  output: Decision;
  fallback?: boolean;
  error?: string;
  model?: string;
  /** Tokens this decision used and what they cost (see src/providers/pricing.ts). */
  usage?: TokenUsage;
  /** An AI made this move for a person who left or lost their connection. */
  standIn?: boolean;
}

/** Who won. "lovers": a wolf and a non-wolf linked by Cupid outlived everyone else. "jester": the Jester was voted out. */
export type Winner = "wolves" | "village" | "lovers" | "jester" | "draw";
