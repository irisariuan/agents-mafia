import { describe, expect, test } from "bun:test";
import { deadAsOf, DEATH_ICONS, MarkWithCross } from "../ui/components/common.tsx";
import { ICON_PATHS } from "../ui/lib/icons.ts";
import { UI } from "../ui/lib/strings.ts";
import { renderToStaticMarkup } from "react-dom/server";
import type { GameEvent } from "../src/engine/types.ts";

const ev = (seq: number, type: string, data?: Record<string, unknown>, actor?: string) =>
  ({ seq, type, data, actor, text: "", day: 1, phase: "day", visibility: { kind: "public" } }) as unknown as GameEvent;
const ids = (m: Map<string, unknown> | undefined) => [...(m?.keys() ?? [])].sort();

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
    expect(ids(m.get(1))).toEqual([]);
    expect(ids(m.get(2))).toEqual(["P2", "P4"]);
    expect(ids(m.get(3))).toEqual(["P2", "P4"]);
    expect(ids(m.get(5))).toEqual(["P1", "P2", "P3", "P4"]);
    expect(m.get(6)!.has("P6")).toBe(true);
    // Earlier lines don't change when someone dies later.
    expect(m.get(2)!.has("P1")).toBe(false);
  });

  test("day deaths carry their public cause", () => {
    const m = deadAsOf([
      ev(1, "vote_result", { eliminated: "P1" }),
      ev(2, "hunter_shot", { target: "P2" }),
      ev(3, "knight_duel", { target: "P3", wolf: true, dead: "P3" }),
      ev(4, "heartbreak", { id: "P4", dead: "P4" }),
      ev(5, "self_destruct", { dead: "P5" }),
      ev(6, "white_wolf_explode", { target: "P7", dead: ["P6", "P7"] }, "P6"),
      ev(7, "custom_kill", { dead: ["P8"] }),
    ]);
    expect(Object.fromEntries(m.get(7)!)).toEqual({
      P1: "vote",
      P2: "shot",
      P3: "duel",
      P4: "heartbreak",
      P5: "selfdestruct",
      P6: "selfdestruct",
      P7: "explode",
      P8: "out",
    });
  });

  test("a night death shows its cause only to someone who saw it happen", () => {
    const dawn = ev(9, "death", { ids: ["P2", "P3"] });
    // Anyone else: the dawn announcement only.
    expect(Object.fromEntries(deadAsOf([dawn]).get(9)!)).toEqual({ P2: "night", P3: "night" });
    // The wolves saw their own target; the Witch saw her poison.
    expect(Object.fromEntries(deadAsOf([ev(1, "wolf_target", { target: "P2" }), dawn]).get(9)!)).toEqual({ P2: "wolves", P3: "night" });
    expect(Object.fromEntries(deadAsOf([ev(1, "witch_action", { action: "poison", target: "P3" }), dawn]).get(9)!)).toEqual({ P2: "night", P3: "poison" });
    expect(Object.fromEntries(deadAsOf([ev(1, "witch_info", { victim: "P2" }), dawn]).get(9)!)).toEqual({ P2: "wolves", P3: "night" });
    // The moderator's log has the true causes.
    const mod = deadAsOf([ev(1, "night_resolution", { deaths: [{ id: "P2", cause: "wolves" }, { id: "P3", cause: "heartbreak" }] }), dawn]);
    expect(Object.fromEntries(mod.get(9)!)).toEqual({ P2: "wolves", P3: "heartbreak" });
    // What was seen on one night doesn't carry over to the next dawn.
    const later = deadAsOf([ev(1, "wolf_target", { target: "P2" }), ev(2, "death", { ids: [] }), ev(3, "death", { ids: ["P2"] })]);
    expect(later.get(3)!.get("P2")).toBe("night");
  });

  test("every cause has its own icon and words in every language", () => {
    const icons = Object.values(DEATH_ICONS);
    expect(new Set(icons).size).toBe(icons.length);
    for (const name of icons) expect(ICON_PATHS[name]).toBeTruthy();
    for (const [lang, table] of Object.entries(UI)) {
      for (const cause of Object.keys(DEATH_ICONS)) expect(table[`death_${cause}`], `${lang} death_${cause}`).toBeTruthy();
    }
  });

  test("the mark draws the cause's icon", () => {
    const html = renderToStaticMarkup(MarkWithCross({ id: "P1", dead: "poison" }));
    expect(html).toContain('data-cause="poison"');
    expect(html).toContain(ICON_PATHS["death-poison"]);
    expect(renderToStaticMarkup(MarkWithCross({ id: "P1", dead: true }))).toContain('data-cause="out"');
    expect(renderToStaticMarkup(MarkWithCross({ id: "P1", dead: false }))).not.toContain("chip-x");
  });
});
