// Say tokens for the viewer: as they stood at a point of the log, and as one player saw them.
import type { SayTokensView } from "../components/common.tsx";

/** The counts in force at event `seq`, from a game's sayTokenLog. null = no token-limited conversation then. */
export function tokensAt(log: { seq: number; tokens: SayTokensView | null }[] | undefined, seq: number): SayTokensView | null {
  if (!log) return null;
  let found: SayTokensView | null = null;
  for (const x of log) {
    if (x.seq > seq) break;
    found = x.tokens;
  }
  return found;
}

/**
 * The counts a viewer may see, mirroring the engine's sayTokensFor: "all" (moderator) sees everything;
 * "public" sees the day's counts only with showSayTokens; a player sees their own count, or with
 * showSayTokens everyone's in a conversation they are part of. Wolf chat counts go to the wolves in it only.
 */
export function tokensSeenBy(st: SayTokensView | null | undefined, seeAs: string, showSayTokens: boolean): SayTokensView | null {
  if (!st) return null;
  if (seeAs === "all") return st;
  if (seeAs === "public") return st.channel === "day" && showSayTokens ? st : null;
  const inConv = st.left[seeAs] !== undefined;
  if (!inConv && (st.channel === "wolves" || !showSayTokens)) return null;
  if (showSayTokens) return st;
  return {
    ...st,
    left: { [seeAs]: st.left[seeAs]! },
    ...(st.next ? { next: st.next[seeAs] !== undefined ? { [seeAs]: st.next[seeAs]! } : {} } : {}),
  };
}
