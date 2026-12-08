import { describe, expect, test } from "bun:test";
import { PRESETS, mergeRoleCounts, parseRoleCounts, totalPlayers, validateSetup } from "../src/engine/config.ts";
import { resolveRoles } from "../src/setup.ts";

describe("role counts", () => {
  test("parse a role spec", () => {
    expect(parseRoleCounts("werewolf=3, seer=1,villager=4")).toEqual({ werewolf: 3, seer: 1, villager: 4 });
  });
  test("reject unknown roles and bad counts", () => {
    expect(() => parseRoleCounts("vampire=1")).toThrow(/Unknown role/);
    expect(() => parseRoleCounts("seer=-1")).toThrow(/whole number/);
    expect(() => parseRoleCounts("seer=1.5")).toThrow(/whole number/);
  });
  test("merge overrides and drop zero counts", () => {
    expect(mergeRoleCounts({ werewolf: 4, guard: 1, villager: 4 }, { guard: 0, werewolf: 3 })).toEqual({ werewolf: 3, villager: 4 });
  });
  test("validate playable setups", () => {
    expect(validateSetup({ werewolf: 0, villager: 5 })).toContain("Need at least 1 werewolf");
    expect(validateSetup({ werewolf: 3, villager: 3 }).join()).toMatch(/fewer/);
    expect(validateSetup({ werewolf: 1, villager: 2 }).join()).toMatch(/at least 4/);
    for (const p of Object.values(PRESETS)) expect(validateSetup(p.roles)).toEqual([]);
  });
  test("every role count is adjustable from the preset", () => {
    const { roles, rules } = resolveRoles({ preset: "12" }, { roles: { werewolf: 3, idiot: 1, guard: 0, seer: 2 }, language: "zh" });
    expect(roles).toEqual({ werewolf: 3, villager: 4, seer: 2, witch: 1, hunter: 1, idiot: 1 });
    expect(totalPlayers(roles)).toBe(12);
    expect(rules.language).toBe("zh");
  });
  test("--players must match the role total", () => {
    expect(() => resolveRoles({}, { players: 9, roles: { werewolf: 4 } })).toThrow(/add up/);
  });
});
