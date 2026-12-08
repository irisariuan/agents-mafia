import { describe, expect, test } from "bun:test";
import { Game } from "../src/engine/game.ts";
import { translator } from "../src/engine/i18n.ts";
import { normalizeMentions } from "../src/engine/mentions.ts";
import { NAME_CHOICES, NAME_SETS, isCjkName, isNameChoice, nameSetFor, pickNames } from "../src/engine/names.ts";
import { ROLE_NAMES } from "../src/engine/roles.ts";
import { Rng } from "../src/engine/rng.ts";
import type { RoleName } from "../src/engine/types.ts";
import { scrubLesson } from "../src/memory.ts";
import { RoomServer } from "../src/server.ts";
import { buildGame } from "../src/setup.ts";
import { UI } from "../ui/lib/strings.ts";
import { ScriptAgent } from "./helpers.ts";

const deal: RoleName[] = ["werewolf", "werewolf", "seer", "witch", "guard", "hunter", "villager", "villager", "villager"];

function names(rules: Record<string, unknown>, seed = 7) {
  const roles: Record<string, number> = {};
  for (const r of deal) roles[r] = (roles[r] ?? 0) + 1;
  const g = new Game({ roles, agents: deal.map(() => new ScriptAgent()), deal, seed, rules });
  return g.result().players.map((p) => p.name);
}

const inSet = (set: keyof typeof NAME_SETS) => (n: string) => (NAME_SETS[set] as readonly string[]).includes(n);

describe("name lists", () => {
  test("every list is long, has no repeats, and shares no names with another", () => {
    const all = new Set<string>();
    for (const [lang, list] of Object.entries(NAME_SETS)) {
      expect(list.length, lang).toBeGreaterThanOrEqual(60);
      expect(new Set(list).size, lang).toBe(list.length);
      for (const n of list) {
        expect(all.has(n), n).toBe(false);
        all.add(n);
        if (lang !== "en") {
          expect(isCjkName(n), n).toBe(true);
          expect([...n].length, n).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  test("no name contains a role word of its language", () => {
    for (const [lang, list] of Object.entries(NAME_SETS)) {
      const tr = translator(lang);
      const words = ROLE_NAMES.map((r) => tr(`role_${r}`).toLowerCase());
      for (const n of list) for (const w of words) expect(n.toLowerCase().includes(w), `${n} / ${w}`).toBe(false);
    }
  });

  test("auto follows the game language, including regional codes", () => {
    expect(nameSetFor("ja")).toBe("ja");
    expect(nameSetFor("ja-JP")).toBe("ja");
    expect(nameSetFor("zh-Hant")).toBe("zh-TW");
    expect(nameSetFor("zh-CN")).toBe("zh");
    expect(nameSetFor("ko")).toBe("ko");
    expect(nameSetFor("yue")).toBe("zh-TW");
    expect(nameSetFor("fr")).toBe("en");
    expect(nameSetFor(undefined)).toBe("en");
  });

  test("mixed draws evenly from every list", () => {
    const pool = pickNames("mixed", "en", new Rng(1));
    const langs = Object.keys(NAME_SETS) as (keyof typeof NAME_SETS)[];
    const first = pool.slice(0, langs.length);
    for (const l of langs) expect(first.filter(inSet(l)).length, l).toBe(1);
    expect(pool.length).toBe(Object.values(NAME_SETS).reduce((a, l) => a + l.length, 0));
  });

  test("choices are checked", () => {
    expect(NAME_CHOICES).toContain("auto");
    expect(NAME_CHOICES).toContain("mixed");
    expect(isNameChoice("zh-TW")).toBe(true);
    expect(isNameChoice("fr")).toBe(false);
  });
});

describe("games pick names from the list", () => {
  test("by game language", () => {
    expect(names({ language: "ja" }).every(inSet("ja"))).toBe(true);
    expect(names({ language: "ko" }).every(inSet("ko"))).toBe(true);
    expect(names({ language: "zh-TW" }).every(inSet("zh-TW"))).toBe(true);
    expect(names({ language: "zh" }).every(inSet("zh"))).toBe(true);
    expect(names({ language: "en" }).every(inSet("en"))).toBe(true);
  });

  test("a chosen list wins over the language", () => {
    expect(names({ language: "en", playerNames: "ja" }).every(inSet("ja"))).toBe(true);
    const mixed = names({ language: "en", playerNames: "mixed" });
    for (const l of Object.keys(NAME_SETS) as (keyof typeof NAME_SETS)[]) expect(mixed.some(inSet(l)), l).toBe(true);
  });

  test("the same seed gives the same names, and different seeds vary", () => {
    expect(names({ language: "ja" }, 3)).toEqual(names({ language: "ja" }, 3));
    expect(names({ language: "ja" }, 3)).not.toEqual(names({ language: "ja" }, 4));
  });

  test("people keep their names; AI seats get the list's names, never a clash", () => {
    const ann = new ScriptAgent();
    const { game } = buildGame({ preset: "6" }, { bots: true, seed: 3, language: "ko", humans: [{ agent: ann, name: "김민준", seat: 0 }] });
    const players = game.result().players;
    expect(players[0]!.name).toBe("김민준");
    const others = players.slice(1).map((p) => p.name);
    expect(others.every(inSet("ko"))).toBe(true);
    expect(others).not.toContain("김민준");
    expect(new Set(others).size).toBe(others.length);
  });

  test("config seats with a name keep it; the rest get list names", () => {
    const { game } = buildGame({ preset: "6", players: [{ name: "Zed", bot: true }] }, { bots: true, seed: 3, language: "ja" });
    const players = game.result().players.map((p) => p.name);
    expect(players).toContain("Zed");
    expect(players.filter((n) => n !== "Zed").every(inSet("ja"))).toBe(true);
  });

  test("the room host can choose the list; bad values are refused", () => {
    const server = new RoomServer();
    const room = server.create({ config: {}, overrides: { bots: true, preset: "6", seed: 4 }, humanSeats: 1 });
    expect(room.lobby().settings.playerNames).toBe("auto");
    expect(() => room.configure({ playerNames: "xx" })).toThrow();
    room.configure({ playerNames: "zh-TW" });
    expect(room.lobby().settings.playerNames).toBe("zh-TW");
  });
});

describe("CJK names in text", () => {
  test("mentions work with no space after the name", () => {
    const players = [{ id: "P1", name: "美咲" }, { id: "P2", name: "김민준" }];
    expect(normalizeMentions("@美咲さんが怪しい", players)).toBe("@P1さんが怪しい");
    expect(normalizeMentions("@김민준은 늑대", players)).toBe("@P2은 늑대");
    expect(normalizeMentions("@Alexa hi", [{ id: "P3", name: "Alex" }])).toBe("@Alexa hi");
  });

  test("lessons lose CJK names written next to other characters", () => {
    const players = [{ id: "P1", name: "美咲" }, { id: "P2", name: "陳怡君" }];
    expect(scrubLesson("美咲さんは怪しかった。陳怡君說了謊", players)).toBe("a playerさんは怪しかった。a player說了謊");
  });
});

describe("interface strings", () => {
  test("every language labels the list and each choice", () => {
    for (const lang of ["en", "zh", "zh-TW", "ja", "ko"]) {
      expect(UI[lang]!.rule_playerNames, lang).toBeTruthy();
      for (const c of NAME_CHOICES) expect(UI[lang]![`names_${c}`], `${lang} ${c}`).toBeTruthy();
    }
  });
});
