import type { EventType, GameEvent, Phase, PlayerId, Team, Visibility } from "./types.ts";

export const PUBLIC: Visibility = { kind: "public" };
export const MODERATOR: Visibility = { kind: "moderator" };
export const WOLVES: Visibility = { kind: "team", team: "wolves" };
export const only = (...ids: PlayerId[]): Visibility => ({ kind: "players", ids });

/** Can a player with this id and team see an event with this visibility? */
export function canSee(v: Visibility, id: PlayerId, team: Team): boolean {
  switch (v.kind) {
    case "public":
      return true;
    case "team":
      return v.team === team;
    case "players":
      return v.ids.includes(id);
    case "moderator":
      return false;
  }
}

/** Append-only event log. The single source of truth for views, replays and stats. */
export class EventLog {
  readonly events: GameEvent[] = [];
  private listeners: ((e: GameEvent) => void)[] = [];

  append(e: {
    day: number;
    phase: Phase;
    type: EventType;
    visibility: Visibility;
    text: string;
    actor?: PlayerId;
    data?: Record<string, unknown>;
  }): GameEvent {
    const event: GameEvent = { seq: this.events.length, ...e };
    this.events.push(event);
    for (const l of this.listeners) l(event);
    return event;
  }

  onEvent(listener: (e: GameEvent) => void): void {
    this.listeners.push(listener);
  }

  /** Events visible to one player. Returns copies so agents can't mutate the log. */
  visibleTo(id: PlayerId, team: Team): GameEvent[] {
    return this.events
      .filter((e) => canSee(e.visibility, id, team))
      .map((e) => structuredClone(e));
  }
}
