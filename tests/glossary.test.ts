import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { systemPrompt } from "../src/agents/prompts.ts";
import { PRESETS } from "../src/engine/config.ts";
import { Game } from "../src/engine/game.ts";
import { GLOSSARY, glossaryIds, glossaryPlain, normalizeGlossary, termsFor } from "../src/engine/glossary.ts";
import { normalizeMentions } from "../src/engine/mentions.ts";
import { ROLE_TEXT_LANGS } from "../src/engine/role-text.ts";
import { ROLE_NAMES } from "../src/engine/roles.ts";
import { Mentioned } from "../ui/components/common.tsx";
import { UI } from "../ui/lib/strings.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

describe("glossary", () => {
  test("every term has an icon, a name and a description in every language, in the UI too", () => {
    const ids = new Set<string>();
    for (const g of GLOSSARY) {
      expect(ids.has(g.id)).toBe(false);
      ids.add(g.id);
      expect(g.id).toMatch(/^[a-z_]+$/);
      expect(g.icon).toBeTruthy();
      for (const lang of ROLE_TEXT_LANGS) {
        expect(g.name[lang], `${lang} ${g.id}`).toBeTruthy();
        expect(g.desc[lang], `${lang} ${g.id}`).toBeTruthy();
        if (lang !== "en") expect(g.desc[lang]).not.toBe(g.desc.en);
        expect(UI[lang]![`term_${g.id}`]).toBe(g.name[lang]);
        expect(UI[lang]![`termdesc_${g.id}`]).toBe(g.desc[lang]);
        expect(UI[lang]!.insertTerm).toBeTruthy();
      }
    }
    for (const r of ROLE_NAMES) expect(ids.has(r)).toBe(true);
    for (const id of ["sheriff", "badge", "run_for_sheriff", "withdraw", "self_destruct", "claim", "wolf_check", "good_check", "wolf_chat", "abstain"])
      expect(ids.has(id)).toBe(true);
  });

  test("normalizes ids and translated names to [[id]]; anything else loses its brackets", () => {
    expect(normalizeGlossary("I am the [[Seer]], @P3 is a [[wolf check]]")).toBe("I am the [[seer]], @P3 is a [[wolf_check]]");
    expect(normalizeGlossary("[[警長]] and [[Sheriff]]", "zh")).toBe("[[sheriff]] and [[sheriff]]");
    expect(normalizeGlossary("[[騎士]]", "ja")).toBe("[[guard]]");
    expect(normalizeGlossary("[[騎士]]", "zh-TW")).toBe("[[knight]]");
    expect(normalizeGlossary("a [[banana]] here")).toBe("a banana here");
    // Seat mentions in brackets are still mentions.
    expect(normalizeGlossary(normalizeMentions("[[P3]] is [[seer]]", [{ id: "P3", name: "Ann" }]))).toBe("@P3 is [[seer]]");
    expect(glossaryIds("[[seer]] [[witch]] [[seer]] [[nope]]")).toEqual(["seer", "witch"]);
    expect(glossaryPlain("I am the [[seer]]", "zh-TW")).toBe(`I am the ${GLOSSARY.find((g) => g.id === "seer")!.name["zh-TW"]}`);
  });

  test("agents are told the format and the terms in play, and asked for no reasoning", () => {
    const game = new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => new ScriptAgent()), seed: 1, rules: { sheriff: true } });
    const prompt = systemPrompt(game.viewFor("P1"));
    expect(prompt).toContain("# Game terms");
    expect(prompt).toContain("[[seer]]");
    expect(prompt).toContain("[[sheriff]]");
    expect(prompt).not.toContain("[[cupid]]");
    expect(prompt.toLowerCase()).not.toContain("reasoning");
    const ids = termsFor(PRESETS["6"]!.roles, { ...game.rules, sheriff: false }).map((g) => g.id);
    expect(ids).not.toContain("sheriff");
  });

  test("speech in a game is normalized before anyone sees it", async () => {
    const agents = Array.from({ length: 6 }, () =>
      new ScriptAgent((view, req) => {
        const d = defaultMove(view, req);
        if (d.speech !== undefined) d.speech = "I am no [[Werewolf]], ask the [[預言家]] and [[foo]].";
        return d;
      }),
    );
    const r = await new Game({ roles: PRESETS["6"]!.roles, agents, seed: 4, rules: { maxDays: 1, language: "zh-TW" } }).run();
    const speeches = r.events.filter((e) => e.type === "speech");
    expect(speeches.length).toBeGreaterThan(0);
    for (const e of speeches) expect(String(e.data?.speech)).toBe("I am no [[werewolf]], ask the [[seer]] and foo.");
  });

  test("the UI renders a term underlined with an icon and a described tooltip", () => {
    const html = renderToStaticMarkup(createElement(Mentioned, { text: "I am the [[seer]], not [[nope]]" }));
    expect(html).toContain('class="term"');
    expect(html).toContain('tabindex="0"');
    expect(html).toMatch(/aria-describedby="([^"]+)"[\s\S]*role="tooltip" id="\1"/);
    expect(html).toMatch(/<svg class="icon term-icon"[^>]*aria-hidden="true"><path d="M/);
    expect(html).not.toContain("🔮");
    expect(html).toContain(UI.en!.termdesc_seer!);
    expect(html).toContain("[[nope]]");
  });
});
