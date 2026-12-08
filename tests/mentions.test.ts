import { describe, expect, test } from "bun:test";
import { PRESETS } from "../src/engine/config.ts";
import { Game } from "../src/engine/game.ts";
import { mentionedIds, normalizeMentions } from "../src/engine/mentions.ts";
import { systemPrompt } from "../src/agents/prompts.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

const players = [
  { id: "P1", name: "Alex" },
  { id: "P2", name: "Ann" },
  { id: "P3", name: "Ann Marie" },
  { id: "P10", name: "小明" },
];

describe("normalizeMentions", () => {
  test("rewrites the common forms to @P3", () => {
    expect(normalizeMentions("I trust @p1 and [[P2]], not <@P3> or @{P10}.", players)).toBe("I trust @P1 and @P2, not @P3 or @P10.");
    expect(normalizeMentions("Alex (P1) is quiet, Ann（P2）too", players)).toBe("@P1 is quiet, @P2too");
    expect(normalizeMentions("@Ann Marie votes with @ann, @小明 agrees", players)).toBe("@P3 votes with @P2, @P10 agrees");
  });
  test("leaves names that don't match and drops @ from seats not in the game", () => {
    expect(normalizeMentions("Alex (P2) said so; @P9 and @P1x", players)).toBe("Alex (P2) said so; P9 and @P1x");
    expect(normalizeMentions("@P10 not @P1", players)).toBe("@P10 not @P1");
    expect(normalizeMentions("email me@Annex.com", players)).toBe("email me@Annex.com");
  });
  test("lists mentioned seats", () => {
    expect(mentionedIds("@P3 and @P1, then @P3 again")).toEqual(["P3", "P1"]);
  });
});

describe("mentions in a game", () => {
  test("speech, assessment and notes are normalized before anyone sees them", async () => {
    const agents = Array.from({ length: 6 }, () =>
      new ScriptAgent((view, req) => {
        const d = defaultMove(view, req);
        const other = view.players.find((p) => p.id !== view.me.id)!;
        if (d.speech !== undefined) d.speech = `I suspect [[${other.id}]] and ${other.name} (${other.id}).`;
        d.thinking = `@${other.name.toLowerCase()} is odd`;
        d.notes = `watch @${other.id.toLowerCase()}`;
        return d;
      }),
    );
    const game = new Game({ roles: PRESETS["6"]!.roles, agents, seed: 4, rules: { maxDays: 1 } });
    const r = await game.run();
    const speeches = r.events.filter((e) => e.type === "speech");
    expect(speeches.length).toBeGreaterThan(0);
    for (const e of speeches) expect(String(e.data?.speech)).toMatch(/^I suspect @P\d and @P\d\.$/);
    const entries = Object.values(r.brains).flatMap((b) => b.entries);
    for (const b of entries) {
      expect(b.thinking).toMatch(/^@P\d is odd$/);
      expect(b.notes).toMatch(/^watch @P\d$/);
    }
  });

  test("the prompt asks for @P3 mentions and asks for no reasoning", () => {
    const game = new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => new ScriptAgent()), seed: 1 });
    const prompt = systemPrompt(game.viewFor("P1"));
    expect(prompt).toContain("@P3");
    expect(prompt.toLowerCase()).not.toContain("reasoning");
  });
});
