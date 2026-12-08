import { expect, test } from "bun:test";
import { placeNear } from "../ui/components/common.tsx";

test("floating cards stay inside the window", () => {
  const vw = 375, vh = 700;
  // Near the right edge: shifted left to fit.
  expect(placeNear({ left: 340, top: 100, bottom: 120 }, 200, 80, vw, vh)).toEqual({ left: 167, top: 126 });
  // Near the bottom: above the anchor.
  expect(placeNear({ left: 10, top: 650, bottom: 670 }, 200, 80, vw, vh)).toEqual({ left: 10, top: 564 });
  // Taller than the room above and below: pinned inside.
  const p = placeNear({ left: 10, top: 300, bottom: 320 }, 200, 690, vw, vh);
  expect(p.top).toBe(8);
  // Wider than the window (the CSS caps the width; even so the left edge stays on screen).
  expect(placeNear({ left: 100, top: 10, bottom: 30 }, 500, 50, vw, vh).left).toBe(8);
});
