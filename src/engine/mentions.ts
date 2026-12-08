// Player mentions. Players (agents and people) mention each other as @P3. The engine normalizes the
// forms people and models tend to write, so every view can render a mention as a name chip.
import type { PlayerId } from "./types.ts";
import { isCjkName } from "./names.ts";

export interface Mentionable {
  id: PlayerId;
  name: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Rewrite mentions to the one form, @P3:
 * - `@p3`, `[[P3]]`, `@[P3]`, `@{P3}`, `<@P3>` become `@P3`
 * - `@Alex` (a player's name) becomes `@P3`
 * - `Alex (P3)` (the moderator's way of naming a player) becomes `@P3`, only when the name matches that seat
 * - `@P9` for a seat that isn't in the game loses its `@`, so it doesn't render as a player
 */
export function normalizeMentions(text: string, players: Mentionable[]): string {
  if (!text) return text;
  const ids = new Map(players.map((p) => [p.id.toUpperCase(), p.id]));
  const seat = (raw: string) => ids.get(raw.toUpperCase());
  let out = text;
  // Bracketed forms.
  out = out.replace(/\[\[\s*(P\d+)\s*\]\]|<@\s*(P\d+)\s*>|@\[\s*(P\d+)\s*\]|@\{\s*(P\d+)\s*\}/gi, (m, a, b, c, d) => {
    const id = seat(a ?? b ?? c ?? d);
    return id ? `@${id}` : (a ?? b ?? c ?? d);
  });
  // "Alex (P3)" with the matching name.
  for (const p of players) {
    out = out.replace(new RegExp(`@?${escapeRe(p.name)}\\s*[(（]\\s*${escapeRe(p.id)}\\s*[)）]`, "gi"), `@${p.id}`);
  }
  // "@Alex". Longest names first, so "@Ann Marie" wins over "@Ann".
  for (const p of [...players].sort((a, b) => b.name.length - a.name.length)) {
    // CJK text has no spaces, so "@美咲さん" names 美咲 too.
    const end = isCjkName(p.name) ? "" : "(?![\\p{L}\\p{N}_])";
    out = out.replace(new RegExp(`@${escapeRe(p.name)}${end}`, "giu"), `@${p.id}`);
  }
  // "@p3" and seats that don't exist.
  out = out.replace(/@(P\d+)(?!\d)/gi, (m, raw) => {
    const id = seat(raw);
    return id ? `@${id}` : raw;
  });
  return out;
}

/** Seat ids mentioned in normalized text, in order, without repeats. */
export function mentionedIds(text: string): PlayerId[] {
  return [...new Set([...text.matchAll(/@(P\d+)(?!\d)/g)].map((m) => m[1]!))];
}
