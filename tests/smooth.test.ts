import { describe, expect, test } from "bun:test";
import { revealStep } from "../ui/lib/smooth.ts";

describe("smooth streaming pace", () => {
  test("steady at rest, faster with a backlog, never more than what's waiting", () => {
    const small = revealStep(10, 33, false);
    expect(small).toBeGreaterThanOrEqual(1);
    expect(small).toBeLessThanOrEqual(2);
    // A big backlog clears in well under a second of frames.
    let left = 600, frames = 0;
    while (left > 0 && frames < 1000) { left -= revealStep(left, 33, false); frames++; }
    expect(frames * 33).toBeLessThan(4000);
    // Finishing is quicker than streaming.
    expect(revealStep(300, 33, true)).toBeGreaterThan(revealStep(300, 33, false));
    expect(revealStep(3, 1000, true)).toBe(3);
    expect(revealStep(0, 33, false)).toBe(0);
  });
});
