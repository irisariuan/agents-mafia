import { describe, expect, test } from "bun:test";
import { speakOrderOf } from "../ui/components/common.tsx";
import { buildGame } from "../src/setup.ts";
import type { GameEvent } from "../src/engine/types.ts";

const ev = (type: string, day: number, phase: string, extra: Partial<GameEvent> = {}) => ({ seq: 0, type, day, phase, text: "", visibility: { kind: "public" }, ...extra }) as unknown as GameEvent;

describe("speaking order", () => {
  test("follows the order event, tracks the last speaker, and clears at night", () => {
    const order = ev("sheriff_order", 2, "day", { data: { direction: "counterclockwise", order: ["P3", "P2", "P1"] } });
    expect(speakOrderOf([order])).toEqual({ order: ["P3", "P2", "P1"], direction: "counterclockwise", current: null, day: 2 } as any);
    expect(speakOrderOf([order, ev("speech", 2, "day", { actor: "P2" })])!.current).toBe("P2");
    expect(speakOrderOf([order, ev("phase", 2, "night")])).toBeNull();
    expect(speakOrderOf([ev("speech", 1, "day", { actor: "P1" })])).toBeNull();
  });

  test("every day discussion in a game says its order, with or without a sheriff", async () => {
    for (const sheriff of [false, true]) {
      const { game } = buildGame({}, { bots: true, preset: "9", seed: 3, rules: { sheriff } });
      const r = await game.run();
      const days = new Set(r.events.filter((e) => e.type === "speech" && e.phase === "day").map((e) => e.day));
      const ordered = new Set(r.events.filter((e) => e.type === "sheriff_order" || e.type === "speaking_order").map((e) => e.day));
      for (const d of days) expect(ordered.has(d)).toBe(true);
    }
  });
});

import { exSheriffsOf } from "../ui/components/common.tsx";
test("former sheriffs: passed, torn or lost badge, and a badge passed back clears it", () => {
  const r = (s: string | null) => ev("sheriff_result", 1, "day", { data: { sheriff: s } });
  const b = (from: string, to: string | null) => ev("badge", 2, "day", { data: { from, to } });
  expect([...exSheriffsOf([r("P1")])]).toEqual([]);
  expect([...exSheriffsOf([r("P1"), b("P1", "P2")])]).toEqual(["P1"]);
  expect([...exSheriffsOf([r("P1"), b("P1", "P2"), b("P2", null)])].sort()).toEqual(["P1", "P2"]);
  expect([...exSheriffsOf([r(null)])]).toEqual([]);
});
