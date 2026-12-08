import { describe, expect, test } from "bun:test";
import { deadAsOf } from "../ui/components/common.tsx";
import type { GameEvent } from "../src/engine/types.ts";

const ev = (seq: number, type: string, data?: Record<string, unknown>) => ({ seq, type, data, text: "", day: 1, phase: "day", visibility: { kind: "public" } }) as unknown as GameEvent;

describe("dead players as of each log line", () => {
  test("players are alive until the line where they die, and stay dead after", () => {
    const m = deadAsOf([
      ev(1, "speech"),
      ev(2, "death", { ids: ["P2", "P4"] }),
      ev(3, "vote_result", { eliminated: null }),
      ev(4, "vote_result", { eliminated: "P1" }),
      ev(5, "hunter_shot", { target: "P3" }),
      ev(6, "custom_kill", { dead: ["P6"] }),
    ]);
    expect([...m.get(1)!]).toEqual([]);
    expect([...m.get(2)!].sort()).toEqual(["P2", "P4"]);
    expect([...m.get(3)!].sort()).toEqual(["P2", "P4"]);
    expect([...m.get(5)!].sort()).toEqual(["P1", "P2", "P3", "P4"]);
    expect(m.get(6)!.has("P6")).toBe(true);
    // Earlier lines don't change when someone dies later.
    expect(m.get(2)!.has("P1")).toBe(false);
  });
});
