import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Game } from "../src/engine/game.ts";
import { en as enTable, hasModeratorTranslation, moderatorLanguage, translator } from "../src/engine/i18n.ts";
import { LANGUAGES } from "../src/engine/config.ts";
import * as MORE_TABLES from "../src/engine/i18n-more.ts";

const MORE = MORE_TABLES as Record<string, Record<string, string>>;
import { languageNote, minimalSystemPrompt, systemPrompt } from "../src/agents/prompts.ts";
import type { RoleName } from "../src/engine/types.ts";
import { ScriptAgent } from "./helpers.ts";
import { UI } from "../ui/lib/strings.ts";
import { langTag, matchLang } from "../ui/lib/i18n.ts";

const deal: RoleName[] = ["werewolf", "seer", "witch", "guard", "hunter", "idiot", "villager"];

function game(language: string) {
  const roles: Record<string, number> = {};
  for (const r of deal) roles[r] = (roles[r] ?? 0) + 1;
  const agents = deal.map(() => new ScriptAgent());
  return { game: new Game({ roles, agents, deal, seed: 3, rules: { maxDays: 2, language } }), agents };
}

describe("moderator languages", () => {
  test("Japanese, Korean and Taiwan Chinese have their own tables", () => {
    expect(translator("ja")("role_seer")).toBe("占い師");
    expect(translator("ko")("role_seer")).toBe("예언자");
    expect(translator("zh-TW")("role_seer")).toBe("預言家");
    expect(translator("zh-TW")("role_idiot")).toBe("白癡");
    expect(translator("zh")("role_idiot")).toBe("白痴");
    expect(translator("ja")("night_falls", { day: 2 })).toContain("2 日目");
  });

  test("regional and script codes map to the right table", () => {
    expect(moderatorLanguage("ja-JP")).toBe("ja");
    expect(moderatorLanguage("ko-KR")).toBe("ko");
    expect(moderatorLanguage("zh-Hant")).toBe("zh-TW");
    expect(moderatorLanguage("zh-HK")).toBe("zh-TW");
    expect(translator("zh-CN")("role_seer")).toBe("预言家");
    expect(moderatorLanguage("zh-SG")).toBe("zh");
    expect(moderatorLanguage("Italian")).toBeNull();
    expect(hasModeratorTranslation("it")).toBe(false);
    expect(hasModeratorTranslation("fr")).toBe(true);
    expect(moderatorLanguage("pt-BR")).toBe("pt");
  });

  test("every table fills the same placeholders as English", () => {
    const en = translator("en");
    const keys = ["game_start", "role_assigned", "night_falls", "deaths", "vote_cast", "hunter_shot", "win_draw", "death_reveal_team"];
    for (const lang of ["zh", "zh-TW", "ja", "ko"]) {
      const tr = translator(lang);
      for (const k of keys) {
        const out = tr(k, { n: 1, names: "N", roles: "R", name: "A", id: "P1", role: "X", day: 1, voter: "V", target: "T", hunter: "H", days: 9, team: "Y" });
        expect(out).not.toMatch(/\{\w+\}/);
        expect(out).not.toBe(en(k));
      }
    }
  });

  test("every game language in the setup has a full moderator table with the same placeholders", () => {
    const en = translator("en");
    const keys = Object.keys(enTable);
    for (const lang of Object.keys(LANGUAGES)) {
      expect({ lang, translated: hasModeratorTranslation(lang) }).toEqual({ lang, translated: true });
      if (lang === "en") continue;
      const tr = translator(lang);
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
      if (lang in MORE) expect({ lang, keys: Object.keys(MORE[lang]!).sort() }).toEqual({ lang, keys: [...keys].sort() });
      else expect({ lang, fallbacks: keys.filter((k) => tr(k) === en(k) && !/^\{speaker\}: \{text\}$/.test(en(k))) }).toEqual({ lang, fallbacks: [] });
      // speech_pass_saved may also say how many say tokens ({n}) were saved.
      for (const k of keys) expect({ lang, k, p: ph(tr(k)).filter((x) => !(k === "speech_pass_saved" && x === "{n}")) }).toEqual({ lang, k, p: ph(en(k)) });
    }
  });

  test("a Japanese game announces in Japanese", async () => {
    const r = await game("ja").game.run();
    const start = r.events.find((e) => e.type === "game_start")!;
    expect(start.text).toContain("ゲームを開始します");
    expect(start.text).toContain("占い師");
  });
});

describe("agent prompts", () => {
  test("agents get the local role names and wording for the game language", async () => {
    const { game: g, agents } = game("zh-TW");
    await g.run();
    const view = agents[0]!.views[0]!.view;
    const sys = systemPrompt(view);
    expect(sys).toContain("Traditional Chinese, Taiwan");
    expect(sys).toContain("預言家");
    expect(minimalSystemPrompt(view)).toContain("Taiwan wording");
    expect(languageNote("ko")).toContain("늑대인간");
    expect(languageNote("ja")).toContain("占い師");
    expect(languageNote("fr")).toBe("");
  });

  test("every decision carries a prompt key for the interface", async () => {
    const { game: g, agents } = game("en");
    await g.run();
    const reqs = agents.flatMap((a) => a.views.map((v) => v.req));
    expect(reqs.length).toBeGreaterThan(0);
    for (const req of reqs) expect(req.promptKey).toMatch(/^prompt_/);
  });
});

describe("web interface strings", () => {
  // The browser pages' string tables (ui/lib) load without a browser.
  const lib = { UI, langTag, matchLang };
  const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

  test("every interface language has every string, with the same placeholders", () => {
    const en = lib.UI.en as Record<string, string>;
    expect(Object.keys(lib.UI).sort()).toEqual(["en", "ja", "ko", "zh", "zh-TW"]);
    for (const [lang, table] of Object.entries(lib.UI as Record<string, Record<string, string>>)) {
      expect({ lang, keys: Object.keys(table).sort() }).toEqual({ lang, keys: Object.keys(en).sort() });
      for (const k of Object.keys(en)) expect({ lang, k, p: placeholders(table[k]!) }).toEqual({ lang, k, p: placeholders(en[k]!) });
    }
  });

  test("the engine's prompt keys all have interface strings", async () => {
    const gameSrc = readFileSync(new URL("../src/engine/game.ts", import.meta.url), "utf8");
    const keys = [...gameSrc.matchAll(/"(prompt_\w+)"/g)].map((m) => m[1]!);
    expect(keys.length).toBeGreaterThan(5);
    for (const k of keys) expect(lib.UI.ja?.[k]).toBeTruthy();
  });

  test("lang attributes use BCP 47 tags", () => {
    expect(lib.langTag("zh-TW")).toBe("zh-Hant-TW");
    expect(lib.langTag("zh")).toBe("zh-Hans");
    expect(lib.langTag("ja")).toBe("ja");
    expect(lib.langTag("ko-KR")).toBe("ko");
    expect(lib.langTag("Italian")).toBe("");
    expect(lib.matchLang("zh-HK")).toBe("zh-TW");
  });
});
