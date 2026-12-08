import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Chip, Mentioned, MentionProvider } from "../ui/components/common.tsx";

const players = [
  { id: "P1", name: "Sage" },
  { id: "P2", name: "Al" },
  { id: "P3", name: "小明" },
  { id: "P4", name: "さくら" },
  { id: "P10", name: "민준" },
] as never[];

/** The seat ids that became chips, in order. */
function chips(text: string, loose = true): string[] {
  const html = renderToStaticMarkup(
    createElement(MentionProvider, { value: { players } }, createElement(Mentioned, { text, loose })),
  );
  return [...html.matchAll(/class="chip-sub">(P\d+)</g)].map((m) => m[1]!);
}

describe("player chips in private notes (loose mentions)", () => {
  test("the strict forms still work", () => {
    expect(chips("@P1 and Sage (P1) and 小明（P3）")).toEqual(["P1", "P1", "P3"]);
  });

  test("bare seat ids become chips, but not inside other words or for empty seats", () => {
    expect(chips("P1 lied; p3 is clear. P10 too.")).toEqual(["P1", "P3", "P10"]);
    expect(chips("MP3 file, P1x, P7, P100")).toEqual([]);
  });

  test("seat numbers with a counter word (号, 號, 番, 번)", () => {
    expect(chips("3号说谎，1號可信，4番は怪しい，10번")).toEqual(["P3", "P1", "P4", "P10"]);
    expect(chips("13号")).toEqual([]);
  });

  test("names in Chinese, Japanese and Korean match without spaces around them", () => {
    expect(chips("我觉得小明是狼")).toEqual(["P3"]);
    expect(chips("さくらが怪しい")).toEqual(["P4"]);
    expect(chips("민준은 늑대")).toEqual(["P10"]);
  });

  test("Latin-script names only as whole words, case-sensitive", () => {
    expect(chips("Sage voted Al.")).toEqual(["P1", "P2"]);
    expect(chips("Also, a sage remark, Sages, Alright")).toEqual([]);
  });

  test("speeches keep the strict forms only", () => {
    expect(chips("P1 and 小明 and 3号", false)).toEqual([]);
  });
});

describe("private chips", () => {
  const render = (p: object, showRoles: boolean) =>
    renderToStaticMarkup(createElement(MentionProvider, { value: { players: [p] as never, showRoles } }, createElement(Chip, { p: p as never, variant: "private" })));

  test("a filled (known role) private chip opens with the lock tab; a villager's keeps the lock inline", () => {
    const seer = render({ id: "P1", name: "Sage", role: "seer", team: "village" }, true);
    expect(seer).toContain("chip-known");
    expect(seer).toContain("chip-private");
    expect(seer).toMatch(/<span class="chip-lock-tab"><svg[^>]*class="[^"]*chip-lock/);
    const villager = render({ id: "P2", name: "Parker", role: "villager", team: "village" }, true);
    expect(villager).not.toContain("chip-known");
    expect(villager).toContain("chip-lock");
  });
});
