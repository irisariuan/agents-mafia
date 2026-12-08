// Guards against hard-coded English in moderator announcements: the same bot game is played in
// English and in every other game language, and every announcement must read differently.
// Player speech (the bots talk in English) is skipped, and names come from one list so they match.
import { describe, expect, test } from "bun:test";
import { Game } from "../src/engine/game.ts";
import { LANGUAGES } from "../src/engine/config.ts";
import { ScriptedAgent } from "../src/agents/scripted.ts";
import type { GameEvent, RoleName } from "../src/engine/types.ts";

const roles: Partial<Record<RoleName, number>> = {
  werewolf: 1, white_wolf_king: 1, wolf_king: 1, hidden_wolf: 1, villager: 1, seer: 1,
  witch: 1, cupid: 1, knight: 1, gravekeeper: 1, guard: 1, jester: 1, hunter: 1, idiot: 1,
};
/** Events whose text is a player's own words. */
const SPEECH = new Set(["speech", "wolf_chat", "last_words"]);

async function play(language: string, seed: number): Promise<GameEvent[]> {
  const n = Object.values(roles).reduce((a, b) => a + (b ?? 0), 0);
  const agents = Array.from({ length: n }, (_, i) => new ScriptedAgent(seed * 100 + i));
  const game = new Game({ roles, agents, seed, rules: { language, playerNames: "en", sheriff: true, anonymousVotes: seed % 2 === 0 } } as any);
  return (await game.run()).events;
}

describe("moderator announcements", () => {
  test("no announcement stays in English in another game language", async () => {
    const untranslated = new Map<string, string>();
    const seen = new Set<string>();
    for (let seed = 1; seed <= 6; seed++) {
      const en = await play("en", seed);
      for (const lang of Object.keys(LANGUAGES).filter((l) => l !== "en")) {
        const other = await play(lang, seed);
        expect({ lang, seed, n: other.length }).toEqual({ lang, seed, n: en.length });
        en.forEach((e, i) => {
          seen.add(e.type);
          if (SPEECH.has(e.type) || !e.text) return;
          if (other[i]!.text === e.text) untranslated.set(`${lang}:${e.type}`, e.text);
        });
      }
    }
    expect(seen.has("night_resolution")).toBe(true);
    expect([...untranslated]).toEqual([]);
  }, 120_000);
});
