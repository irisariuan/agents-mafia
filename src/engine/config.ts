import { ROLES, ROLE_NAMES, isRoleName, wolfCount } from "./roles.ts";
import type { RoleCounts, RoleName, Rules } from "./types.ts";

export const DEFAULT_RULES: Rules = {
  winCondition: "side",
  deathReveal: "none",
  guardCanRepeat: false,
  guardCanSelf: true,
  guardAndSaveKills: true,
  witchSelfSave: "first_night",
  witchOnePotionPerNight: true,
  nightLastWords: "first_night",
  wolfChatRounds: 1,
  speechRounds: 1,
  followUps: true,
  sayTokens: 6,
  maxFollowUpRounds: 5,
  interruptCost: 1,
  longSpeechCost: 1,
  showSayTokens: false,
  anonymousVotes: false,
  anonymousSheriffVotes: "follow",
  sheriff: false,
  selfDestruct: true,
  wolfSkipKill: true,
  wolfSelfKnife: true,
  maxSpeechChars: 800,
  maxDays: 20,
  language: "en",
  playerNames: "auto",
};

export const SHERIFF_VOTE_SECRECY = ["follow", "on", "off"] as const;

/** Whether this game's sheriff election votes are secret ("follow" uses anonymousVotes). Also accepts true/false from hand-written config files. */
export function sheriffVotesAnonymous(rules: Pick<Rules, "anonymousVotes" | "anonymousSheriffVotes">): boolean {
  const v = rules.anonymousSheriffVotes as unknown;
  if (v === "on" || v === true) return true;
  if (v === "off" || v === false) return false;
  return !!rules.anonymousVotes;
}

/** Common language codes. Any other value is passed to the agents as written. */
export const LANGUAGES: Record<string, string> = {
  en: "English",
  zh: "Simplified Chinese (简体中文)",
  "zh-TW": "Traditional Chinese, Taiwan (繁體中文・台灣)",
  yue: "Cantonese (廣東話)",
  ja: "Japanese (日本語)",
  ko: "Korean (한국어)",
  es: "Spanish (Español)",
  fr: "French (Français)",
  de: "German (Deutsch)",
  pt: "Portuguese (Português)",
  ru: "Russian (Русский)",
};

export function languageName(code: string): string {
  return LANGUAGES[code] ?? code;
}

export interface Preset {
  name: string;
  description: string;
  roles: RoleCounts;
  rules?: Partial<Rules>;
}

/** Recommended setups by player count. Any count can be changed with --roles or the config file. */
export const PRESETS: Record<string, Preset> = {
  "6": {
    name: "6 players",
    description: "Fast test game: 2 wolves, 2 villagers, Seer, Guard.",
    roles: { werewolf: 2, villager: 2, seer: 1, guard: 1 },
    rules: { winCondition: "parity" },
  },
  "8": {
    name: "8 players",
    description: "Research setup (Werewolf Arena, WOLF): 2 wolves, 4 villagers, Seer, Guard as Doctor.",
    roles: { werewolf: 2, villager: 4, seer: 1, guard: 1 },
    rules: { winCondition: "parity", guardCanRepeat: true },
  },
  "9": {
    name: "9 players",
    description: "3 wolves, 3 villagers, Seer, Witch, Hunter.",
    roles: { werewolf: 3, villager: 3, seer: 1, witch: 1, hunter: 1 },
  },
  "10": {
    name: "10 players",
    description: "3 wolves, 4 villagers, Seer, Witch, Hunter.",
    roles: { werewolf: 3, villager: 4, seer: 1, witch: 1, hunter: 1 },
  },
  "12": {
    name: "12 players (standard)",
    description: "4 wolves, 4 villagers, Seer, Witch, Hunter, Guard.",
    roles: { werewolf: 4, villager: 4, seer: 1, witch: 1, hunter: 1, guard: 1 },
  },
  "10-cupid": {
    name: "10 players, Cupid",
    description: "3 wolves, 3 villagers, Seer, Witch, Hunter, Cupid. Cupid's lovers can form a third side.",
    roles: { werewolf: 3, villager: 3, seer: 1, witch: 1, hunter: 1, cupid: 1 },
  },
  "12-wolf-king": {
    name: "12 players, Wolf King and Guard",
    description: "3 wolves and a Wolf King, 4 villagers, Seer, Witch, Hunter, Guard.",
    roles: { werewolf: 3, wolf_king: 1, villager: 4, seer: 1, witch: 1, hunter: 1, guard: 1 },
  },
  "12-white-wolf-king": {
    name: "12 players, White Wolf King and Knight",
    description: "3 wolves and a White Wolf King, 4 villagers, Seer, Witch, Guard, Knight.",
    roles: { werewolf: 3, white_wolf_king: 1, villager: 4, seer: 1, witch: 1, guard: 1, knight: 1 },
  },
  "12-hidden-wolf": {
    name: "12 players, Hidden Wolf and Gravekeeper",
    description: "3 wolves and a Hidden Wolf, 4 villagers, Seer, Witch, Hunter, Gravekeeper.",
    roles: { werewolf: 3, hidden_wolf: 1, villager: 4, seer: 1, witch: 1, hunter: 1, gravekeeper: 1 },
  },
  "9-jester": {
    name: "9 players, Jester",
    description: "2 wolves, 3 villagers, Seer, Witch, Guard, Jester. The Jester wins alone if voted out.",
    roles: { werewolf: 2, villager: 3, seer: 1, witch: 1, guard: 1, jester: 1 },
  },
};

export const DEFAULT_PRESET = "12";

export function totalPlayers(roles: RoleCounts): number {
  return Object.values(roles).reduce((a, b) => a + (b ?? 0), 0);
}

/** Parse "werewolf=3,seer=1,villager=4" into counts. */
export function parseRoleCounts(spec: string): RoleCounts {
  const out: RoleCounts = {};
  for (const part of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [rawName, rawCount] = part.split("=").map((s) => s.trim());
    const name = (rawName ?? "").toLowerCase();
    if (!isRoleName(name)) {
      throw new Error(`Unknown role "${rawName}". Known roles: ${ROLE_NAMES.join(", ")}`);
    }
    const count = Number(rawCount);
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`Role count for ${name} must be a whole number >= 0, got "${rawCount}"`);
    }
    out[name] = count;
  }
  return out;
}

/** Merge role overrides onto a base set. A count of 0 removes the role. */
export function mergeRoleCounts(base: RoleCounts, override: RoleCounts): RoleCounts {
  const out: RoleCounts = { ...base, ...override };
  for (const k of Object.keys(out) as RoleName[]) if (!out[k]) delete out[k];
  return out;
}

/** Returns a list of problems; empty means the setup is playable. */
export function validateSetup(roles: RoleCounts): string[] {
  const errors: string[] = [];
  for (const [name, count] of Object.entries(roles)) {
    if (!isRoleName(name)) errors.push(`Unknown role "${name}"`);
    else if (!Number.isInteger(count) || (count ?? 0) < 0) errors.push(`Bad count for ${name}: ${count}`);
  }
  const wolves = wolfCount(roles);
  const total = totalPlayers(roles);
  const good = total - wolves;
  if (total < 4) errors.push(`Need at least 4 players, got ${total}`);
  if (wolves < 1) errors.push("Need at least 1 werewolf");
  if (wolves >= good) errors.push(`Wolves (${wolves}) must be fewer than the other players (${good})`);
  if ((roles.cupid ?? 0) > 1) errors.push("At most 1 Cupid");
  return errors;
}

/** Warnings about balance that don't block the game. */
export function balanceWarnings(roles: RoleCounts, rules: Rules): string[] {
  const warnings: string[] = [];
  const wolves = wolfCount(roles);
  const total = totalPlayers(roles);
  const ratio = wolves / total;
  if (ratio > 0.35) warnings.push(`High wolf ratio (${wolves}/${total}); wolves are favoured.`);
  if (ratio < 0.15) warnings.push(`Low wolf ratio (${wolves}/${total}); the village is favoured.`);
  if (rules.winCondition === "side") {
    const villagers = roles.villager ?? 0;
    const powers = ROLE_NAMES.filter((r) => ROLES[r].power).reduce((a, r) => a + (roles[r] ?? 0), 0);
    if (villagers === 0 || powers === 0) {
      warnings.push("Side-kill win needs both villagers and power roles; wolves will also win at parity.");
    }
  }
  if ((roles.cupid ?? 0) > 0 && total < 8) warnings.push("Cupid works best with 8 or more players.");
  if ((roles.hidden_wolf ?? 0) > 0 && wolves - (roles.hidden_wolf ?? 0) === 0) warnings.push("Only Hidden Wolves on the wolves' team; they kill on their own from the first night.");
  for (const r of ROLE_NAMES.filter((r) => r !== "werewolf" && r !== "villager")) {
    if ((roles[r] ?? 0) > 1) warnings.push(`${roles[r]} ${r}s in play; each acts on their own.`);
  }
  return warnings;
}

export function presetForPlayerCount(n: number): Preset | undefined {
  return PRESETS[String(n)];
}
