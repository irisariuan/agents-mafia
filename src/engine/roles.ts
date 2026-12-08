import type { RoleName, Team } from "./types.ts";

export interface RoleDef {
  name: RoleName;
  team: Team;
  /** A "power role" for the side-kill win condition. */
  power: boolean;
  summary: string;
}

export const ROLES: Record<RoleName, RoleDef> = {
  werewolf: {
    name: "werewolf",
    team: "wolves",
    power: false,
    summary:
      "You are a Werewolf. You know the other wolves. Each night the wolves talk privately and choose one player to kill. By day, hide your identity and mislead the village.",
  },
  villager: {
    name: "villager",
    team: "village",
    power: false,
    summary:
      "You are a Villager. You have no night action. Use discussion and your vote to find and eliminate the wolves.",
  },
  seer: {
    name: "seer",
    team: "village",
    power: true,
    summary:
      "You are the Seer. Each night you check one player and privately learn whether they are a wolf or good. Decide carefully when and how to share what you know.",
  },
  witch: {
    name: "witch",
    team: "village",
    power: true,
    summary:
      "You are the Witch. You have one save potion and one poison potion, each usable once per game. At night you may be told who the wolves attacked and may save them, or poison any player.",
  },
  hunter: {
    name: "hunter",
    team: "village",
    power: true,
    summary:
      "You are the Hunter. When you die you may shoot one player, who dies with you. You cannot shoot if you were poisoned by the Witch.",
  },
  guard: {
    name: "guard",
    team: "village",
    power: true,
    summary:
      "You are the Guard. Each night you protect one player from the wolves' attack. Protection does not stop the Witch's poison.",
  },
  idiot: {
    name: "idiot",
    team: "village",
    power: true,
    summary:
      "You are the Idiot. If the village votes you out, your role is revealed and you survive, but you can no longer vote.",
  },
  wolf_king: {
    name: "wolf_king",
    team: "wolves",
    power: false,
    summary:
      "You are the Wolf King, a werewolf. You know the other wolves and kill with them at night. When you die you may shoot one player, who dies with you, unless you were poisoned by the Witch.",
  },
  white_wolf_king: {
    name: "white_wolf_king",
    team: "wolves",
    power: false,
    summary:
      "You are the White Wolf King, a werewolf. You know the other wolves and kill with them at night. Once per game, after the day discussion and before the vote, you may self-destruct: you reveal yourself, die, and take one player with you. The day then ends at once with no vote.",
  },
  hidden_wolf: {
    name: "hidden_wolf",
    team: "wolves",
    power: false,
    summary:
      "You are the Hidden Wolf, on the wolves' team. You know who the wolves are, but they do not know you, and you do not join their chat or their kill. The Seer sees you as good. If every other wolf dies, you start choosing the wolves' victim each night. Help the wolves win without being caught.",
  },
  knight: {
    name: "knight",
    team: "village",
    power: true,
    summary:
      "You are the Knight. Once per game, after the day discussion and before the vote, you may reveal yourself and duel one player. If they are a wolf, they die and the day ends at once with no vote. If they are not a wolf, you die instead and the day goes on.",
  },
  gravekeeper: {
    name: "gravekeeper",
    team: "village",
    power: true,
    summary:
      "You are the Gravekeeper. Each night after a player was voted out, you privately learn whether that player was a wolf or good.",
  },
  cupid: {
    name: "cupid",
    team: "village",
    power: false,
    summary:
      "You are Cupid. On the first night you link two players as lovers (you may pick yourself). The lovers learn who each other are. If one lover dies, the other dies of a broken heart. If the lovers are a wolf and a non-wolf, they and you form a third side that wins only if the lovers outlive everyone else (you may be dead or alive); otherwise you play for the village.",
  },
  jester: {
    name: "jester",
    team: "neutral",
    power: false,
    summary:
      "You are the Jester, on nobody's side. You win alone, and the game ends at once, if the village votes you out. Dying any other way loses. Act suspicious enough to get voted out without being obvious about it.",
  },
};

export const ROLE_NAMES = Object.keys(ROLES) as RoleName[];

export function isRoleName(s: string): s is RoleName {
  return (ROLE_NAMES as string[]).includes(s);
}

/** Night action order. Cupid acts on the first night only; the Gravekeeper learns their result as night falls. */
export const NIGHT_ORDER: RoleName[] = ["gravekeeper", "cupid", "guard", "werewolf", "witch", "seer"];

/** Roles that can shoot a player when they die (not when poisoned or heartbroken). */
export const SHOOTER_ROLES: RoleName[] = ["hunter", "wolf_king"];

/** Number of wolf-team players in a setup. */
export function wolfCount(roles: Partial<Record<RoleName, number>>): number {
  return ROLE_NAMES.filter((r) => ROLES[r].team === "wolves").reduce((a, r) => a + (roles[r] ?? 0), 0);
}

/**
 * The team whose private channel a player can read. The Hidden Wolf is on the wolves' team
 * but is never let into their chat, so for visibility they count as village.
 */
export function channelTeam(role: RoleName): Team {
  return role === "hidden_wolf" ? "village" : ROLES[role].team;
}

/** What the Seer sees: the Hidden Wolf looks good. */
export function seerSeesWolf(role: RoleName): boolean {
  return ROLES[role].team === "wolves" && role !== "hidden_wolf";
}
