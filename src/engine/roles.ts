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
};

export const ROLE_NAMES = Object.keys(ROLES) as RoleName[];

export function isRoleName(s: string): s is RoleName {
  return (ROLE_NAMES as string[]).includes(s);
}

/** Night action order. */
export const NIGHT_ORDER: RoleName[] = ["guard", "werewolf", "witch", "seer"];
