// What one player knows about the others, worked out only from the events that player can see.
// Pass a player's own filtered log (their view, or a replay seen as them): nothing here reads hidden
// state, so whatever comes out was already in front of that player.
import type { GameEvent, PlayerId, RoleName, Team } from "./types.ts";

export interface Known {
  /** Their exact role: your own, a lover's partner as Cupid revealed it, or a public reveal. */
  role?: RoleName;
  /** Their side, when only that is known (fellow wolves, a death that reveals the team). */
  team?: Team;
  /** A check on them came back good or bad: a Seer's check, the Gravekeeper's result, a Knight's duel. */
  check?: "good" | "bad";
  /** One of the lovers Cupid linked (Cupid and the lovers know). */
  lover?: boolean;
}

const str = (x: unknown) => (typeof x === "string" ? x : undefined);

/** Everything these events tell their reader about each player, by id. Later events refine earlier ones. */
export function knowledgeOf(events: GameEvent[]): Map<PlayerId, Known> {
  const out = new Map<PlayerId, Known>();
  const at = (id: string | undefined) => {
    if (!id) return null;
    let k = out.get(id);
    if (!k) out.set(id, (k = {}));
    return k;
  };
  const role = (id: string | undefined, r: unknown) => {
    const k = at(id);
    if (k && typeof r === "string") k.role = r as RoleName;
  };
  for (const e of events) {
    const d = e.data ?? {};
    switch (e.type) {
      case "role_assigned":
        role(e.actor, d.role);
        break;
      case "wolf_roster":
        for (const id of (d.wolves as string[] | undefined) ?? []) {
          const k = at(id)!;
          k.team = "wolves";
        }
        break;
      case "seer_result":
      case "gravekeeper_result": {
        const k = at(str(d.target));
        if (k) k.check = d.wolf ? "bad" : "good";
        break;
      }
      case "knight_duel": {
        // The Knight reveals themselves; a wolf target is shown to be one.
        role(e.actor, "knight");
        const k = at(str(d.target));
        if (k) k.check = d.wolf ? "bad" : "good";
        break;
      }
      case "lovers": {
        for (const id of (d.lovers as string[] | undefined) ?? []) at(id)!.lover = true;
        const partner = str(d.partner);
        if (partner) {
          role(partner, d.partnerRole);
          at(partner)!.lover = true;
          if (e.visibility.kind === "players") for (const id of e.visibility.ids) at(id)!.lover = true;
        }
        break;
      }
      case "hunter_shot":
        role(e.actor, d.role);
        break;
      case "idiot_revealed":
        role(e.actor, "idiot");
        break;
      case "white_wolf_explode":
        role(e.actor, "white_wolf_king");
        break;
      case "self_destruct":
        role(str(d.dead) ?? e.actor, d.role);
        break;
      case "note": {
        // A death that reveals the role or the side.
        const id = str(d.id);
        if (id && d.role) role(id, d.role);
        else if (id && d.team) at(id)!.team = d.team as Team;
        break;
      }
    }
  }
  return out;
}
