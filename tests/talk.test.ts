import { describe, expect, test } from "bun:test";
import { PRESETS } from "../src/engine/config.ts";
import { Game, SPEAKING_STYLES } from "../src/engine/game.ts";
import { minimalSystemPrompt, systemPrompt } from "../src/agents/prompts.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

const make = (seed: number, language = "en") =>
  new Game({ roles: PRESETS["8"]!.roles, agents: Array.from({ length: 8 }, () => new ScriptAgent(defaultMove)), seed, rules: { language } });

describe("talking like people", () => {
  test("each player gets a distinct speaking style, fixed by the seed, without changing the deal", () => {
    const a = make(7), b = make(7);
    const styles = a.result().players.map((p) => p.style);
    expect(new Set(styles).size).toBe(8);
    expect(styles.every((s) => SPEAKING_STYLES.includes(s as any))).toBe(true);
    expect(b.result().players.map((p) => p.style)).toEqual(styles);
    expect(a.viewFor("P1").me.style).toBe(styles[0]);
  });

  test("the system prompt asks for casual table talk and carries the style", () => {
    const g = make(3);
    const v = g.viewFor("P2");
    const sys = systemPrompt(v);
    expect(sys).toContain("# How you talk");
    expect(sys).toContain(`Your style this game: ${v.me.style}`);
    expect(sys).toMatch(/no bullet points/);
    expect(sys).toContain('"Alex (P3)'); // keeps the Name (Pn) mention format
    expect(minimalSystemPrompt(v)).toMatch(/talk casually/);
  });

  test("each game language gets its own spoken-register note", () => {
    const notes = ["zh", "zh-TW", "ja", "ko"].map((lang) => systemPrompt(make(1, lang).viewFor("P1")));
    expect(notes[0]).toContain("说实话");
    expect(notes[1]).toContain("欸");
    expect(notes[2]).toContain("タメ口");
    expect(notes[3]).toContain("반말");
    expect(systemPrompt(make(1, "Italian").viewFor("P1"))).toContain("casual spoken register");
  });

  test("the core rule holds: the talk section never asks for reasoning", () => {
    const sys = systemPrompt(make(5).viewFor("P1"));
    const talk = sys.slice(sys.indexOf("# How you talk"));
    expect(talk.toLowerCase()).not.toMatch(/reason|chain of thought|step by step|think through/);
  });
});
