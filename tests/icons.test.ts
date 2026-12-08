import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { GLOSSARY } from "../src/engine/glossary.ts";
import { ICON_PATHS } from "../ui/lib/icons.ts";
import { Chip, Icon, MarkWithCross, MentionProvider, playerStyle, ROLE_ICONS, termIcon } from "../ui/components/common.tsx";

/** The exact bounding box of a path made of absolute M, L, C and Z commands (as the tracer writes them). */
function pathBox(d: string): [number, number, number, number] {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number) => {
    box[0] = Math.min(box[0]!, x); box[1] = Math.min(box[1]!, y); box[2] = Math.max(box[2]!, x); box[3] = Math.max(box[3]!, y);
  };
  let px = 0, py = 0;
  for (const seg of d.match(/[MLC][^MLCZ]*/g)!) {
    const n = seg.slice(1).match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    if (seg[0] === "C") {
      const [x1, y1, x2, y2, x, y] = n as [number, number, number, number, number, number];
      const at = (a: number, b: number, c: number, e: number, t: number) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * e;
      // Where the curve turns: roots of the derivative, per axis.
      const roots = (a: number, b: number, c: number, e: number) => {
        const qa = -a + 3 * b - 3 * c + e, qb = 2 * (a - 2 * b + c), qc = b - a;
        if (Math.abs(qa) < 1e-9) return Math.abs(qb) < 1e-9 ? [] : [-qc / qb];
        const disc = qb * qb - 4 * qa * qc;
        return disc < 0 ? [] : [(-qb + Math.sqrt(disc)) / (2 * qa), (-qb - Math.sqrt(disc)) / (2 * qa)];
      };
      for (const t of [0, 1, ...roots(px, x1, x2, x), ...roots(py, y1, y2, y)]) if (t >= 0 && t <= 1) add(at(px, x1, x2, x, t), at(py, y1, y2, y, t));
      px = x; py = y;
    } else {
      for (let i = 0; i < n.length; i += 2) { px = n[i]!; py = n[i + 1]!; add(px, py); }
    }
  }
  return box as [number, number, number, number];
}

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

  test("every icon is centred in its 24x24 box with the same padding", () => {
    for (const [name, d] of Object.entries(ICON_PATHS)) {
      const [x0, y0, x1, y1] = pathBox(d);
      expect({ name, inside: x0 >= 0.3 && y0 >= 0.3 && x1 <= 23.7 && y1 <= 23.7 }).toEqual({ name, inside: true });
      // Centred to within 0.15 of a unit (under 0.15px at 24px).
      expect({ name, centred: Math.abs((x0 + x1) / 2 - 12) <= 0.15 && Math.abs((y0 + y1) / 2 - 12) <= 0.15 }).toEqual({ name, centred: true });
      expect({ name, size: Math.max(x1 - x0, y1 - y0) >= 20 }).toEqual({ name, size: true });
    }
  });

  test("icons are hidden from screen readers unless labelled", () => {
    expect(renderToStaticMarkup(createElement(Icon, { name: "lock" }))).toContain('aria-hidden="true"');
    const labelled = renderToStaticMarkup(createElement(Icon, { name: "lock", label: "Private" }));
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="Private"');
  });

  test("a seat killed by the wolves gets the wolf scratch over its icon", () => {
    const html = renderToStaticMarkup(createElement(MarkWithCross, { id: "P3", dead: "wolves" }));
    expect(html.match(new RegExp(ICON_PATHS.scratch.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))?.length).toBe(1);
  });
});

describe("player chips", () => {
  const render = (players: { id: string; name: string; role?: string; team?: string }[], id: string) =>
    renderToStaticMarkup(createElement(MentionProvider, { value: { players, showRoles: true } }, createElement(Chip, { p: players.find((p) => p.id === id)! })));
  const players = [
    { id: "P1", name: "Sage", role: "seer", team: "village" },
    { id: "P2", name: "Morgan", role: "villager", team: "village" },
  ];
  test("a chip showing a role is filled with its seat color; a villager's is not", () => {
    expect(render(players, "P1")).toMatch(/class="chip chip-known/);
    expect(render(players, "P2")).not.toContain("chip-known");
  });
});
