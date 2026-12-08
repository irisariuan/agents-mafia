// Guards against raw keys and codes on screen: every string key the pages ask for, and every code the
// server sends that the pages turn into a label, has an interface string. t() shows the key itself
// when a string is missing, so a gap here is a raw word like "destruct" or "kind_foo" in the UI.
// (tests/i18n.test.ts already checks every language has the same keys as English.)
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { UI } from "../ui/lib/strings.ts";
import { OUTPUT_LABELS, OUTPUT_SECTIONS } from "../ui/lib/output-labels.ts";
import { DEFAULT_RULES, LANGUAGES } from "../src/engine/config.ts";
import { ROLE_NAMES } from "../src/engine/roles.ts";
import { RULE_CHOICES } from "../src/app.ts";
import { plainText } from "../ui/lib/i18n.ts";

const en = UI.en as Record<string, string>;
const root = new URL("../", import.meta.url).pathname;
const read = (p: string) => readFileSync(root + p, "utf8");
const sources = (dir: string): string[] =>
  readdirSync(root + dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
/** The quoted members of a string union type in src/engine/types.ts. */
const union = (name: string) => [...read("src/engine/types.ts").match(new RegExp(`export type ${name} =([^;]+);`))![1]!.matchAll(/"(\w+)"/g)].map((m) => m[1]!);
const missing = (keys: string[]) => keys.filter((k) => !en[k]);

describe("no raw keys on screen", () => {
  test("every t(\"key\") in the pages has a string", () => {
    const keys = new Set<string>();
    for (const f of sources("ui")) for (const m of read(f).matchAll(/\bt\("([A-Za-z0-9_]+)"[,)]/g)) keys.add(m[1]!);
    expect(keys.size).toBeGreaterThan(200);
    expect(missing([...keys])).toEqual([]);
  });

  test("codes the server sends have labels", () => {
    expect(missing([...union("DecisionKind"), "wolf_chat"].map((k) => "kind_" + k))).toEqual([]);
    expect(missing(union("Phase").map((p) => "ph_" + p))).toEqual([]);
    expect(missing(ROLE_NAMES.flatMap((r) => ["role_" + r, "roledesc_" + r]))).toEqual([]);
    expect(missing(Object.keys(DEFAULT_RULES).filter((k) => k !== "language").map((k) => "rule_" + k))).toEqual([]);
    const { playerNames, ...choices } = RULE_CHOICES;
    expect(missing(Object.values(choices).flat().map((c) => "choice_" + c))).toEqual([]);
    expect(missing(playerNames!.map((c) => "names_" + c))).toEqual([]);
    expect(missing(Object.keys(LANGUAGES).map((c) => "gamelang_" + c))).toEqual([]);
    expect(missing(["low", "medium", "high", "xhigh", "max"].map((x) => "effort_" + x))).toEqual([]);
  });

  test("every decision field has a label in the brain panel", () => {
    const body = read("src/engine/types.ts").match(/export interface Decision \{([\s\S]*?)\n\}/)![1]!;
    const fields = [...body.matchAll(/^\s+(\w+)\?:/gm)].map((m) => m[1]!);
    expect(fields).toContain("destruct");
    expect(fields.filter((f) => !OUTPUT_LABELS[f] && !OUTPUT_SECTIONS.includes(f))).toEqual([]);
    expect(missing(Object.values(OUTPUT_LABELS))).toEqual([]);
  });

  test("screen reader announcements read glossary terms as words", () => {
    expect(plainText("I am the [[seer]]. @P3 is [[good_check]].")).toBe(`I am the ${en.term_seer}. P3 is ${en.term_good_check}.`);
    expect(plainText("[[not_a_term]]")).toBe("[[not_a_term]]");
  });
});
