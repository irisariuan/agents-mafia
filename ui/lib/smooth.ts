// Smooth streaming: model text arrives in bursts (a few words, then nothing, then a paragraph). These
// helpers reveal it at a steady pace instead, speeding up when a backlog builds so the page never
// falls far behind, and finishing quickly once the reply is complete. People who ask for reduced
// motion get the text as it arrives.
import { useEffect, useRef, useState } from "react";

/** Characters per second at rest, how long a backlog may take to clear, and how fast to finish. */
const BASE_CPS = 45;
const CATCH_UP_S = 0.6;
const FINISH_S = 0.25;
/** New text is drawn in small batches; each batch fades in, then joins the settled text. */
const TICK_MS = 33;
const FRESH_MS = 420;

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** How many characters to reveal this step: steady, faster with a backlog, faster still once done. */
export function revealStep(backlog: number, dtMs: number, done: boolean): number {
  if (backlog <= 0) return 0;
  const cps = Math.max(BASE_CPS, backlog / (done ? FINISH_S : CATCH_UP_S));
  return Math.min(backlog, Math.max(1, Math.round((cps * dtMs) / 1000)));
}

export interface Smooth {
  /** Text that has been shown for a while. */
  settled: string;
  /** Recent batches, still fading in. Keys are stable for the life of each batch. */
  fresh: { key: number; text: string }[];
  /** The whole revealed text (settled + fresh). */
  shown: string;
  /** Still revealing. */
  revealing: boolean;
}

/**
 * Reveal `target` smoothly. Text that grows (the usual case) continues from where it was; text that
 * changes in any other way is shown at once.
 */
export function useSmoothText(target: string, done = false): Smooth {
  const reduce = useRef(prefersReducedMotion());
  const st = useRef({ shown: 0, settled: 0, batches: [] as { key: number; start: number; end: number; at: number }[], text: "", last: 0, key: 0 });
  const [, force] = useState(0);
  const s = st.current;
  if (target !== s.text) {
    if (!target.startsWith(s.text.slice(0, s.shown)) || reduce.current) {
      // Replaced, not grown (or no animation): show it as it is.
      s.shown = s.settled = target.length;
      s.batches = [];
    }
    s.text = target;
  }
  useEffect(() => {
    if (reduce.current) return;
    let raf = 0;
    const step = (now: number) => {
      const dt = s.last ? Math.min(now - s.last, 100) : TICK_MS;
      let changed = false;
      if (now - s.last >= TICK_MS || !s.last) {
        const n = revealStep(s.text.length - s.shown, dt, done);
        if (n > 0) {
          s.batches.push({ key: ++s.key, start: s.shown, end: s.shown + n, at: now });
          s.shown += n;
          changed = true;
        }
        s.last = now;
      }
      while (s.batches.length && now - s.batches[0]!.at > FRESH_MS) {
        s.settled = s.batches.shift()!.end;
        changed = true;
      }
      if (changed) force((x) => x + 1);
      if (s.shown < s.text.length || s.batches.length) raf = requestAnimationFrame(step);
      else s.last = 0;
    };
    if (s.shown < s.text.length || s.batches.length) raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, done]);
  const text = s.text;
  return {
    settled: text.slice(0, s.settled),
    fresh: s.batches.map((b) => ({ key: b.key, text: text.slice(b.start, b.end) })),
    shown: text.slice(0, s.shown),
    revealing: s.shown < text.length,
  };
}
