import { describe, expect, test } from "bun:test";
import { minimalSystemPrompt, systemPrompt } from "../src/agents/prompts.ts";
import { PRESETS } from "../src/engine/config.ts";
import { Game } from "../src/engine/game.ts";
import { translator } from "../src/engine/i18n.ts";
import { PRESET_NAMES, ROLE_DESC, ROLE_TEXT_LANGS, roleDescription } from "../src/engine/role-text.ts";
import { ROLE_NAMES } from "../src/engine/roles.ts";
import { UI } from "../ui/lib/strings.ts";
import { ScriptAgent } from "./helpers.ts";

describe("role descriptions in every language", () => {
  test("every role has a description in en, zh, zh-TW, ja and ko, each its own translation", () => {
    for (const lang of ROLE_TEXT_LANGS) {
      for (const r of ROLE_NAMES) {
        const d = ROLE_DESC[lang]?.[r];
        expect(d, `${lang} ${r}`).toBeTruthy();
        if (lang !== "en") expect(d).not.toBe(ROLE_DESC.en![r]);
        // The interface has the same text.
        expect(UI[lang]![`roledesc_${r}`]).toBe(d!);
        expect(UI[lang]![`role_${r}`]).toBeTruthy();
      }
    }
    // Traditional and Simplified Chinese differ where the scripts do.
    expect(ROLE_DESC["zh-TW"]!.witch).not.toBe(ROLE_DESC.zh!.witch);
  });

  test("every preset has a name in every language", () => {
    for (const lang of ROLE_TEXT_LANGS) for (const key of Object.keys(PRESETS)) expect(PRESET_NAMES[lang]?.[key], `${lang} ${key}`).toBeTruthy();
  });

  test("sheriff and self-destruct rules are labelled in every language", () => {
    for (const lang of ROLE_TEXT_LANGS) for (const k of ["rule_sheriff", "rule_selfDestruct", "listSep"]) expect(UI[lang]![k]).toBeTruthy();
  });

  test("region and script codes find the right table; unknown languages fall back to English", () => {
    expect(roleDescription("seer", "zh-Hant")).toBe(ROLE_DESC["zh-TW"]!.seer);
    expect(roleDescription("seer", "ja-JP")).toBe(ROLE_DESC.ja!.seer);
    expect(roleDescription("seer", "fr")).toBe(ROLE_DESC.en!.seer);
  });

  test("agents get their role's local name and description for the game language", async () => {
    const deal = ["werewolf", "knight", "villager", "villager", "villager"] as const;
    const agents = deal.map(() => new ScriptAgent());
    const g = new Game({ roles: { werewolf: 1, knight: 1, villager: 3 }, agents, deal: [...deal], seed: 1, rules: { maxDays: 1, language: "zh-TW" } });
    const view = g.viewFor("P2");
    expect(systemPrompt(view)).toContain(`your role is called ${translator("zh-TW")("role_knight")}: ${ROLE_DESC["zh-TW"]!.knight}`);
    expect(minimalSystemPrompt(view)).toContain(ROLE_DESC["zh-TW"]!.knight);
    const en = new Game({ roles: { werewolf: 1, knight: 1, villager: 3 }, agents, deal: [...deal], seed: 1, rules: { maxDays: 1 } });
    expect(systemPrompt(en.viewFor("P2"))).not.toContain("At this table");
  });
});
