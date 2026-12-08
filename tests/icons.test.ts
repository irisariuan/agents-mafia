import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { GLOSSARY } from "../src/engine/glossary.ts";
import { ICON_PATHS } from "../ui/lib/icons.ts";
import { Icon, MarkWithCross, playerStyle, ROLE_ICONS, termIcon } from "../ui/components/common.tsx";

const EMOJI = /[←-⇿⌀-⏿■-◿☀-➿⬀-⯿\u{1F000}-\u{1FFFF}]/u;

describe("generated icons", () => {
  test("the UI source draws no emoji or symbol characters as icons", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : /\.(tsx?|css)$/.test(d.name) ? [join(dir, d.name)] : []));
    for (const f of files("ui")) {
      // ▍ is the typing caret of a streaming speech, not an icon.
      const hits = readFileSync(f, "utf8").replaceAll("▍", "").match(new RegExp(EMOJI, "gu"));
      expect({ f, hits }).toEqual({ f, hits: null });
    }
  });

  test("every role, glossary term and seat has a traced icon", () => {
    for (const name of Object.values(ROLE_ICONS)) expect(ICON_PATHS[name]).toStartWith("M");
    for (const g of GLOSSARY) expect(termIcon(g.id)).not.toBe("seat-star");
    const seen = new Set<string>();
    for (let i = 1; i <= 36; i++) {
      const s = playerStyle("P" + i);
      expect(ICON_PATHS[s.icon]).toBeTruthy();
      seen.add(`${s.color}|${s.icon}`);
    }
    expect(seen.size).toBe(36);
  });

  test("icons are hidden from screen readers unless labelled", () => {
    expect(renderToStaticMarkup(createElement(Icon, { name: "lock" }))).toContain('aria-hidden="true"');
    const labelled = renderToStaticMarkup(createElement(Icon, { name: "lock", label: "Private" }));
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="Private"');
  });

  test("a dead seat gets the wolf scratch over its icon", () => {
    const html = renderToStaticMarkup(createElement(MarkWithCross, { id: "P3", dead: true }));
    expect(html.match(new RegExp(ICON_PATHS.scratch.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))?.length).toBe(1);
  });
});
