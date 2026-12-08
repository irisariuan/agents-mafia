import { describe, expect, test } from "bun:test";
import { Game } from "../src/engine/game.ts";
import type { RoleName } from "../src/engine/types.ts";
import { tokensAt, tokensSeenBy } from "../ui/lib/tokens.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

const deal: RoleName[] = ["werewolf", "werewolf", "seer", "villager", "villager", "villager", "villager"];
const roles = { werewolf: 2, seer: 1, villager: 4 };

describe("say tokens in replays", () => {
  test("the result keeps the counts over time, so a replay can show them at any line", async () => {
    const agents = deal.map(() => new ScriptAgent(defaultMove));
    const r = await new Game({ roles, agents, deal, seed: 2, rules: { winCondition: "parity", sayTokens: 4, maxDays: 2 } }).run();
    const log = r.sayTokenLog!;
    expect(log.length).toBeGreaterThan(2);
    expect(log.some((x) => x.tokens?.channel === "wolves")).toBe(true);
    // Right after a day speech, the speaker has paid for it.
    const speech = r.events.find((e) => e.type === "speech")!;
    const st = tokensAt(log, speech.seq)!;
    expect(st.channel).toBe("day");
    expect(st.left[speech.actor!]).toBe(3);
    expect(st.next![speech.actor!]).toBe(2);
    // Before anything happened there is nothing to show.
    expect(tokensAt(log, -1)).toBeNull();
  });

  test("no log without a token limit", async () => {
    const agents = deal.map(() => new ScriptAgent(defaultMove));
    const r = await new Game({ roles, agents, deal, seed: 2, rules: { sayTokens: 0, maxDays: 1 } }).run();
    expect(r.sayTokenLog).toBeUndefined();
  });
});

describe("say tokens seen as a player", () => {
  const day = { channel: "day", max: 6, left: { P1: 5, P2: 6 }, next: { P1: 2, P2: 1 } };
  const wolves = { channel: "wolves", max: 6, left: { P1: 5, P2: 6 }, next: { P1: 2, P2: 1 } };
  test("the moderator sees all; a player sees their own count unless everyone's are shown", () => {
    expect(tokensSeenBy(day, "all", false)).toEqual(day);
    expect(tokensSeenBy(day, "P1", false)).toEqual({ channel: "day", max: 6, left: { P1: 5 }, next: { P1: 2 } });
    expect(tokensSeenBy(day, "P1", true)).toEqual(day);
    expect(tokensSeenBy(day, "public", false)).toBeNull();
    expect(tokensSeenBy(day, "public", true)).toEqual(day);
  });
  test("wolf chat counts go to the wolves in it only", () => {
    expect(tokensSeenBy(wolves, "P3", true)).toBeNull();
    expect(tokensSeenBy(wolves, "public", true)).toBeNull();
    expect(tokensSeenBy(wolves, "P2", false)).toEqual({ channel: "wolves", max: 6, left: { P2: 6 }, next: { P2: 1 } });
  });
});
