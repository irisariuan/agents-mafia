import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { GameEvent } from "../../src/engine/types.ts";
import type { Known } from "../../src/engine/knowledge.ts";
import { GLOSSARY, GLOSSARY_BY_ID } from "../../src/engine/glossary.ts";
import { langTag, roleName, setLang, t, UI_LANGS, useLang, roleDesc, teamName } from "../lib/i18n.ts";
import type { SpeechChunk } from "../lib/live.ts";
import { prefersReducedMotion, useSmoothText } from "../lib/smooth.ts";
import { ICON_PATHS, type IconName } from "../lib/icons.ts";
import { shortModel } from "../lib/model-name.ts";

export interface Player {
  id: string;
  name: string;
  role?: string;
  team?: string;
  /** false once the player is out. Chips outside a game log use this (the state now). */
  alive?: boolean;
  /** Holds the sheriff's badge now. */
  sheriff?: boolean;
  /** The model playing this seat, where the viewer may see it (moderator view, finished games). */
  agent?: string;
}

/**
 * One of the game's generated icons, drawn in currentColor at 1em. Decorative (hidden from screen readers)
 * unless it gets a label, so say what it means in words beside it or pass label.
 */
export function Icon({ name, className, label }: { name: IconName; className?: string; label?: string }) {
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const };
  return (
    <svg className={className ? `icon ${className}` : "icon"} viewBox="0 0 24 24" fill="currentColor" focusable="false" {...a11y}>
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** Who holds the sheriff's badge after these events (public sheriff_result and badge events), or null. */
export function sheriffOf(events: GameEvent[]): string | null {
  let id: string | null = null;
  for (const e of events) {
    if (e.type === "sheriff_result") id = (e.data?.sheriff as string | null) ?? null;
    else if (e.type === "badge") id = (e.data?.to as string | null) ?? null;
  }
  return id;
}

/** Players who held the sheriff's badge and no longer do (passed, torn up, or lost), after these events. */
export function exSheriffsOf(events: GameEvent[]): Set<string> {
  const out = new Set<string>();
  let id: string | null = null;
  for (const e of events) {
    const next: string | null = e.type === "sheriff_result" ? ((e.data?.sheriff as string | null) ?? null) : e.type === "badge" ? ((e.data?.to as string | null) ?? null) : id;
    if (next !== id) {
      if (id) out.add(id);
      if (next) out.delete(next);
      id = next;
    }
  }
  return out;
}

/** Seats an AI is playing for a person who left or lost their connection, as of the end of these events. */
export function standInsOf(events: GameEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (!e.actor) continue;
    if (e.type === "stand_in" && e.data?.standIn) out.add(e.actor);
    else if (e.type === "stand_in" || e.type === "seat_handover") out.delete(e.actor);
  }
  return out;
}

/** Seats a person took over from an AI mid-game, with who plays them now. */
export function handoversOf(events: GameEvent[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of events) if (e.type === "seat_handover" && e.actor && typeof e.data?.by === "string") out.set(e.actor, e.data.by);
  return out;
}

/** "Played by NAME" beside a seat a person took over from an AI. */
export function HandoverTag({ by }: { by: string }) {
  return (
    <span className="standin-tag">
      <Icon name="person" className="mr-1" />
      {t("playedBy", { name: by })}
    </span>
  );
}

/** "AI playing for NAME" beside a seat whose person is away. The robot is decoration; the words are the label. */
export function StandInTag({ name }: { name: string }) {
  return (
    <span className="standin-tag">
      <Icon name="ai" className="mr-1" />
      {t("aiPlayingFor", { name })}
    </span>
  );
}

/** Remaining say tokens in the conversation in progress, as returned by the server. */
export interface SayTokensView {
  channel: string;
  max: number;
  left: Record<string, number>;
  /** What each player's next speech costs (one more with every speech). */
  next?: Record<string, number>;
}

/** A player's say tokens left in the conversation in progress ("2/3"), marked when none are left. Nothing when tokens are unlimited or unknown. */
export function TokensPill({ st, id }: { st: SayTokensView | null | undefined; id: string }) {
  const n = st?.left[id];
  if (!st || n === undefined) return null;
  const next = st.next?.[id];
  // Out once the next speech is more than they have left.
  const out = n <= 0 || (next !== undefined && next > n);
  return (
    <span className={`tokens-pill${out ? " tokens-out" : ""}`} title={t("sayTokensTip")}>
      {t("sayTokensLeft", { n, max: st.max })}
      {next !== undefined ? ` · ${t("sayTokensNext", { n: next })}` : ""}
      {st.channel === "wolves" ? ` (${t("wolfChatShort")})` : ""}
    </span>
  );
}

/** The sheriff's badge beside a name, with a text label for screen readers. */
export function Badge() {
  return (
    <span className="badge-icon" title={t("sheriff")}>
      <Icon name="badge" />
      <span className="sr-only"> ({t("sheriff")})</span>
    </span>
  );
}

/** A faded badge beside the name of a former sheriff, with a text label for screen readers. */
export function ExBadge() {
  return (
    <span className="badge-icon badge-ex" title={t("exSheriff")}>
      <Icon name="badge" />
      <span className="sr-only"> ({t("exSheriff")})</span>
    </span>
  );
}

/** The sheriff's badge, a former sheriff's faded badge, or nothing. */
export function SheriffMark({ id, sheriff, ex }: { id: string; sheriff: string | null | boolean; ex?: Set<string> }) {
  if (sheriff === true || sheriff === id) return <Badge />;
  return ex?.has(id) ? <ExBadge /> : null;
}

/** Today's speaking order, as of the end of these events: who speaks when, which way it goes, and who spoke last. */
export interface SpeakOrder {
  order: string[];
  direction: "clockwise" | "counterclockwise";
  current: string | null;
}

export function speakOrderOf(events: GameEvent[]): SpeakOrder | null {
  let out: (SpeakOrder & { day: number }) | null = null;
  for (const e of events) {
    if (e.type === "sheriff_order" || e.type === "speaking_order") {
      const order = Array.isArray(e.data?.order) ? (e.data!.order as unknown[]).filter((x): x is string => typeof x === "string") : [];
      out = order.length ? { order, direction: e.data?.direction === "counterclockwise" ? "counterclockwise" : "clockwise", current: null, day: e.day } : null;
    } else if (!out) continue;
    else if (e.phase === "night" || e.day !== out.day) out = null;
    else if ((e.type === "speech" || (e.type === "speech_pass" && !e.data?.lastWords)) && e.actor && out.order.includes(e.actor)) out.current = e.actor;
  }
  return out;
}

/**
 * A seat's place in today's speaking order: its number and an arrow for the way the discussion goes
 * (clockwise runs up the seat numbers, so down this list). The current speaker's is highlighted.
 */
export function OrderTag({ so, id, speaking }: { so: SpeakOrder | null; id: string; speaking?: string | null }) {
  if (!so) return null;
  const i = so.order.indexOf(id);
  if (i < 0) return null;
  const now = (speaking ?? so.current) === id;
  const dir = t(so.direction === "clockwise" ? "dirCw" : "dirCcw");
  return (
    <span className={`order-tag${now ? " order-now" : ""}`} title={`${t("speaksN", { n: i + 1, total: so.order.length })} · ${dir}`}>
      <span aria-hidden="true">
        {i + 1}
        <Icon name="arrow-down" className={so.direction === "clockwise" ? "order-dir" : "order-dir flip"} />
      </span>
      <span className="sr-only">
        {t("speaksN", { n: i + 1, total: so.order.length })}, {dir}
        {now ? `, ${t("speakingNowShort")}` : ""}
      </span>
    </span>
  );
}

/**
 * How a player died, as far as the reader of a log knows it. Night deaths are announced without a
 * cause, so a player sees "night" unless they saw the kill themselves (the wolves' target, which the
 * Witch is also told, and her poison); the moderator's log has the true cause (night_resolution). Day deaths are public.
 */
export type DeathCause = "wolves" | "poison" | "night" | "heartbreak" | "vote" | "shot" | "duel" | "selfdestruct" | "explode" | "out";

/**
 * Who is out as of one line of a game log, and how they died. Chips inside a log line use this instead
 * of the players' current state, so a replay shows each player alive until the line where they die.
 */
const DeadAsOf = createContext<Map<string, DeathCause> | null>(null);
/** Who is dead, and how, as of the line being shown (used by EventLine; also lets previews set a cause). */
export const DeadAsOfProvider = DeadAsOf.Provider;

const idsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);

/** For each event, the seats that are out once it has happened and how they died (keyed by seq). */
export function deadAsOf(events: GameEvent[]): Map<number, Map<string, DeathCause>> {
  const out = new Map<number, Map<string, DeathCause>>();
  let dead = new Map<string, DeathCause>();
  // What this reader learned about tonight's deaths before dawn.
  let truth = new Map<string, DeathCause>();
  let wolfTarget: string | null = null;
  const poisoned = new Set<string>();
  for (const e of events) {
    const d = (e.data ?? {}) as Record<string, unknown>;
    const now: [string, DeathCause][] = [];
    if (e.type === "night_resolution") {
      truth = new Map();
      for (const x of Array.isArray(d.deaths) ? (d.deaths as { id?: unknown; cause?: unknown }[]) : []) {
        if (typeof x?.id === "string" && typeof x.cause === "string") truth.set(x.id, x.cause as DeathCause);
      }
    } else if (e.type === "wolf_target") wolfTarget = typeof d.target === "string" ? d.target : null;
    // The Witch is told whom the wolves attacked.
    else if (e.type === "witch_info" && typeof d.victim === "string") wolfTarget = d.victim;
    else if (e.type === "witch_action" && d.action === "poison" && typeof d.target === "string") poisoned.add(d.target);
    else if (e.type === "death") {
      for (const id of idsOf(d.ids)) now.push([id, truth.get(id) ?? (poisoned.has(id) ? "poison" : id === wolfTarget ? "wolves" : "night")]);
      truth = new Map();
      wolfTarget = null;
      poisoned.clear();
    } else if (e.type === "vote_result") for (const id of idsOf(d.eliminated)) now.push([id, "vote"]);
    else if (e.type === "hunter_shot") for (const id of idsOf(d.target)) now.push([id, "shot"]);
    else if (e.type === "knight_duel") for (const id of idsOf(d.dead)) now.push([id, "duel"]);
    else if (e.type === "heartbreak") for (const id of idsOf(d.dead ?? d.id)) now.push([id, "heartbreak"]);
    else if (e.type === "self_destruct") for (const id of idsOf(d.dead)) now.push([id, "selfdestruct"]);
    else if (e.type === "white_wolf_explode") for (const id of idsOf(d.dead)) now.push([id, id === e.actor ? "selfdestruct" : "explode"]);
    // Roles added later can mark the seats they take out with data.dead.
    else for (const id of idsOf(d.dead)) now.push([id, "out"]);
    const fresh = now.filter(([id]) => !dead.has(id));
    if (fresh.length) dead = new Map([...dead, ...fresh]);
    out.set(e.seq, dead);
  }
  return out;
}

const deadCache = new WeakMap<GameEvent[], Map<number, Map<string, DeathCause>>>();
/** deadAsOf, worked out once per event list. */
export function deadOf(events: GameEvent[]): Map<number, Map<string, DeathCause>> {
  let m = deadCache.get(events);
  if (!m) deadCache.set(events, (m = deadAsOf(events)));
  return m;
}

/** Who is out at the end of these events, and how. */
export function deathsNow(events: GameEvent[]): Map<string, DeathCause> {
  const last = events[events.length - 1];
  return (last && deadOf(events).get(last.seq)) || new Map();
}

// ---------- seat colors and icons ----------

// Each seat gets a stable color and icon (from its seat number), the same in every view and replay.
// 12 colors and 18 icons, so the first 36 seats all differ.
const PLAYER_ICONS: IconName[] = [
  "seat-star", "seat-moon", "seat-sun", "seat-heart", "seat-spade", "seat-club", "seat-diamond", "seat-flower", "seat-leaf",
  "seat-key", "seat-bell", "seat-feather", "seat-acorn", "seat-mushroom", "seat-anchor", "seat-drop", "seat-tree", "seat-bolt",
];
export function playerStyle(id: string) {
  const n = Math.max(0, (parseInt(String(id).replace(/\D/g, ""), 10) || 1) - 1);
  return { color: `var(--pc${n % 12})`, icon: PLAYER_ICONS[n % PLAYER_ICONS.length]! };
}
// In the moderator view a seat's icon shows its role instead; plain villagers keep their seat icon.
// Players and spectators only ever get seat icons, so icons never give a role away.
export const ROLE_ICONS: Record<string, IconName> = {
  werewolf: "role-werewolf",
  seer: "role-seer",
  witch: "role-witch",
  hunter: "role-hunter",
  guard: "role-guard",
  idiot: "role-idiot",
  wolf_king: "role-wolf_king",
  white_wolf_king: "role-white_wolf_king",
  hidden_wolf: "role-hidden_wolf",
  knight: "role-knight",
  gravekeeper: "role-gravekeeper",
  cupid: "role-cupid",
  jester: "role-jester",
};

/** A glossary term's icon: roles by name (the villager too), the badge for both sheriff terms. */
export function termIcon(id: string): IconName {
  if (id === "sheriff" || id === "badge") return "badge";
  // The same magnifier as a check result on a player's chip.
  if (id === "good_check") return "check-good";
  if (id === "wolf_check") return "check-bad";
  const k = (id in ROLE_ICONS || id === "villager" ? `role-${id}` : `term-${id}`) as IconName;
  return k in ICON_PATHS ? k : "seat-star";
}

const pcStyle = (id: string) => ({ "--pc": playerStyle(id).color }) as React.CSSProperties;

/** The colored icon for a seat. Pass role only where roles may be shown (moderator view). */
export function PlayerMark({ id, role }: { id: string; role?: string | null }) {
  const roleIcon = role ? ROLE_ICONS[role] : undefined;
  return (
    <span className={roleIcon ? "pmark role" : "pmark"} style={pcStyle(id)} aria-hidden="true">
      <Icon name={roleIcon ?? playerStyle(id).icon} />
    </span>
  );
}

/** Roles that play for the wolves: a chip whose role is known to be one of these is tinted. */
const WOLF_ROLES = new Set(["werewolf", "wolf_king", "white_wolf_king", "hidden_wolf"]);

/** On a chip: what a check found (a magnifier with a tick or a cross, as icons) and a known lover. Labels for screen readers. */
export function KnownMarks({ k }: { k: Known }) {
  const label = k.check ? t(k.check === "bad" ? "checkedBad" : "checkedGood") : "";
  return (
    <>
      {k.check ? (
        <span className={`chip-check ${k.check}`} title={label}>
          <Icon name={k.check === "bad" ? "check-bad" : "check-good"} />
          <span className="sr-only">, {label}</span>
        </span>
      ) : null}
      {k.lover ? (
        <span className="chip-check" title={t("lover")}>
          <Icon name="term-lovers" className="text-wolf" />
          <span className="sr-only">, {t("lover")}</span>
        </span>
      ) : null}
    </>
  );
}

/** The mark drawn over a dead seat's icon, one per cause of death (see DeathCause). */
export const DEATH_ICONS: Record<DeathCause, IconName> = {
  wolves: "scratch",
  poison: "death-poison",
  night: "death-night",
  heartbreak: "death-heartbreak",
  vote: "death-vote",
  shot: "death-shot",
  duel: "death-duel",
  selfdestruct: "term-self_destruct",
  explode: "death-explode",
  out: "death-out",
};

/** "dead", with how they died when the reader knows it (for screen readers and tooltips). */
export function deathText(cause: DeathCause): string {
  return cause === "out" ? t("dead") : `${t("dead")} (${t(`death_${cause}`)})`;
}

/**
 * A seat's icon, with a mark over its corner once the player is out: claws for a wolf kill, a poison
 * bottle, a tombstone for a night death of unknown cause, and so on. `dead` is the cause (true when it
 * isn't known). Decorative, like the icon: say it in words beside it (deathText).
 */
export function MarkWithCross({ id, role, dead }: { id: string; role?: string | null; dead: boolean | DeathCause | undefined }) {
  const cause: DeathCause | null = !dead ? null : dead === true ? "out" : dead;
  return (
    <span className={role && ROLE_ICONS[role] ? "chip-mark role" : "chip-mark"}>
      <PlayerMark id={id} role={role} />
      {cause ? (
        <svg className="chip-x" data-cause={cause} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d={ICON_PATHS[DEATH_ICONS[cause]]} />
        </svg>
      ) : null}
    </span>
  );
}

// ---------- mentions ----------

export interface MentionCtx {
  players: Player[];
  /** Roles beside names: only in the moderator view and after the game. */
  showRoles?: boolean;
  /** What the reader has learned about each player from the events they saw (see knowledgeOf). */
  knows?: Map<string, Known>;
  /** The chip's tooltip string key: "chipShow" (highlight in the table) or "chipBrain". */
  chipHint?: string;
  onPick?: (id: string) => void;
  /** The selected player (highlighted in the table, or whose brain is open): their chips stay expanded. */
  activeId?: string | null;
  /** Seats an AI is playing for an absent person: their chips carry a robot. */
  standIns?: Set<string>;
  /** Players who held the sheriff's badge and lost it. */
  exSheriffs?: Set<string>;
  /** Seats a person took over from an AI, and who plays them now. */
  handovers?: Map<string, string>;
}

const MentionContext = createContext<MentionCtx>({ players: [] });
export const MentionProvider = MentionContext.Provider;

/**
 * A player mention. It shows the seat's icon and the name; the seat id (and the role, where roles may be
 * shown) slide out on hover, keyboard focus, a tap, or while that player is selected. The title variant
 * (a speaker heading a speech) always shows them. The details stay in
 * the button's text, so screen readers always hear them.
 */
export function Chip({ p, variant, you }: { p: Player; variant?: "private" | "title"; you?: boolean }) {
  const ctx = useContext(MentionContext);
  const lang = langTag(useLang());
  const priv = variant === "private";
  const title = variant === "title";
  const [tapped, setTapped] = useState(false);
  const [tip, setTip] = useState<DOMRect | null>(null);
  /** Details grown in line (when they fit on the chip's line). */
  const [grown, setGrown] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const pointer = useRef("");
  const k = ctx.showRoles ? undefined : ctx.knows?.get(p.id);
  const shownRole = ctx.showRoles ? p.role : k?.role;
  const markRole = shownRole ?? (k?.team === "wolves" ? "werewolf" : null);
  /** The chip shows a role icon (not a villager's seat icon): it is filled with its seat color. */
  const roleChip = !!(markRole && ROLE_ICONS[markRole]);
  const wolfTint = ctx.showRoles ? p.team === "wolves" : k?.team === "wolves" || k?.check === "bad" || (!!k?.role && WOLF_ROLES.has(k.role));
  const active = !!ctx.activeId && ctx.activeId === p.id;
  const asOf = useContext(DeadAsOf);
  const known = ctx.players.find((x) => x.id === p.id);
  const cause: DeathCause | undefined = asOf ? asOf.get(p.id) : (p.alive ?? known?.alive) === false ? "out" : undefined;
  const dead = !!cause;
  // Grow the chip in line when its details fit on the rest of its line. When they don't, growing
  // would push the chip onto the next line, away from the pointer, and it would flicker back and
  // forth; then the details float in a small card instead.
  const show = () => {
    const el = ref.current;
    if (!el) return;
    const extra = (el.querySelector(".chip-more-in") as HTMLElement | null)?.scrollWidth ?? 0;
    const rect = el.getBoundingClientRect();
    if (grown || rect.right + extra <= lineRight(el) - 1) setGrown(true);
    else setTip(rect);
  };
  const hide = () => {
    setTip(null);
    setGrown(false);
    setTapped(false);
  };
  // The floating details follow nothing: they close when the page or the log scrolls, or on Escape.
  useCloseOnMove(!!tip, hide);
  const details = (
    <>
      {you ? <>{p.name} </> : null}
      <span className="chip-sub">{p.id}</span>
      {shownRole ? <span className="chip-sub chip-role" title={roleDesc(shownRole)}> · {roleName(shownRole)}</span> : k?.team ? <span className="chip-sub chip-role"> · {t("knownSide", { team: teamName(k.team) })}</span> : null}
    </>
  );
  return (
    <button
      ref={ref}
      type="button"
      className={`chip${roleChip ? " chip-known" : ""}${wolfTint ? " wolf" : ""}${priv ? " chip-private" : ""}${title ? " chip-title" : ""}${dead ? " chip-dead" : ""}`}
      style={pcStyle(p.id)}
      data-open={tapped || active || undefined}
      data-grow={grown || active || undefined}
      // The private variant marks a log line only this player sees; its name says so in words.
      aria-label={
        priv
          ? you
            ? t("privateYou") + (cause ? `, ${deathText(cause)}` : "")
            : t("privateFor", { who: `${p.name}, ${p.id}${shownRole ? `, ${roleName(shownRole)}` : ""}${k?.check ? `, ${t(k.check === "bad" ? "checkedBad" : "checkedGood")}` : ""}${cause ? `, ${deathText(cause)}` : ""}` })
          : undefined
      }
      title={title ? t(ctx.chipHint ?? "chipShow", { name: p.name }) : undefined}
      lang={lang}
      onPointerDown={(e) => (pointer.current = e.pointerType)}
      onPointerEnter={(e) => !title && e.pointerType === "mouse" && show()}
      onPointerLeave={(e) => {
        if (title || e.pointerType !== "mouse" || tapped) return;
        setTip(null);
        setGrown(false);
      }}
      onFocus={(e) => !title && e.currentTarget.matches(":focus-visible") && show()}
      onBlur={() => !title && hide()}
      onClick={() => {
        // Touch screens can't hover, so a tap shows the details (and a second tap hides them).
        if (pointer.current === "touch" && !title) {
          if (tapped) hide();
          else {
            setTapped(true);
            show();
          }
        }
        pointer.current = "";
        ctx.onPick?.(p.id);
      }}
    >
      {priv ? (
        // On a filled chip the lock sits in its own unfilled tab at the start (see .chip-lock-tab).
        <span className="chip-lock-tab">
          <Icon name="lock" className="chip-lock" />
        </span>
      ) : null}
      <MarkWithCross id={p.id} role={markRole} dead={cause} />
      {you ? t("you") : p.name}
      {k && !title ? <KnownMarks k={k} /> : null}
      <SheriffMark id={p.id} sheriff={!!p.sheriff} ex={ctx.exSheriffs} />
      {ctx.standIns?.has(p.id) ? (
        <span className="chip-ai" title={t("aiPlayingFor", { name: p.name })}>
          <Icon name="ai" />
          <span className="sr-only">, {t("aiPlayingFor", { name: p.name })}</span>
        </span>
      ) : ctx.handovers?.has(p.id) ? (
        <span className="chip-ai" title={t("playedBy", { name: ctx.handovers.get(p.id)! })}>
          <Icon name="person" />
          <span className="sr-only">, {t("playedBy", { name: ctx.handovers.get(p.id)! })}</span>
        </span>
      ) : null}
      {/* A title chip shows its details in line. Other chips sit inside running text, where growing
          could push them onto the next line and away from the pointer, so theirs float above the text. */}
      {title ? null : (
        <span className="chip-more">
          <span className="chip-more-in">
            {"\u00a0"}
            {details}
          </span>
        </span>
      )}
      {cause ? <span className="sr-only">, {deathText(cause)}</span> : null}
      {tip && !title ? <ChipTip at={tip} lang={lang} hint={t(ctx.chipHint ?? "chipShow", { name: p.name })}>{details}</ChipTip> : null}
    </button>
  );
}

/** Where the line a chip sits on ends: the right edge of its nearest block container's content. */
function lineRight(el: HTMLElement): number {
  let box = el.parentElement;
  while (box && /^(inline|contents)/.test(getComputedStyle(box).display)) box = box.parentElement;
  if (!box) return window.innerWidth;
  const cs = getComputedStyle(box);
  return box.getBoundingClientRect().right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
}

/** The floating card with a chip's seat id and role. For sighted users only: the chip's own text has the same words. */
function ChipTip({ at, lang, hint, children }: { at: DOMRect; lang: string; hint: string; children: ReactNode }) {
  return (
    <Floating at={at} className="chip-tip" lang={lang}>
      <span>{children}</span>
      <span className="chip-tip-hint">{hint}</span>
    </Floating>
  );
}

/** Keep a box of this size next to `at` and inside the window: below it, or above when there's no room, shifted sideways to fit. */
export function placeNear(at: { left: number; top: number; bottom: number }, w: number, h: number, vw: number, vh: number, gap = 6, margin = 8) {
  const left = Math.max(margin, Math.min(at.left, vw - w - margin));
  const below = at.bottom + gap;
  const above = at.top - gap - h;
  const top = below + h <= vh - margin || above < margin ? Math.max(margin, Math.min(below, vh - h - margin)) : above;
  return { left, top };
}

/**
 * A card floating by an element, drawn on top of the page (outside any scroll box that would clip it)
 * and kept inside the window: it wraps at the window's width, drops below the element or rises above
 * it, and slides sideways near the edges. Decorative: give the same words to screen readers elsewhere.
 */
function Floating({ at, className, lang, children }: { at: DOMRect; className: string; lang?: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPos(placeNear(at, el.offsetWidth, el.offsetHeight, document.documentElement.clientWidth, window.innerHeight));
  }, [at]);
  return createPortal(
    <span ref={ref} className={`floating ${className}`} aria-hidden="true" lang={lang} data-ready={pos ? "" : undefined} style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}>
      {children}
    </span>,
    document.body,
  );
}

/** Close a floating card when the page or a scroll box scrolls, the window resizes, or on Escape. */
function useCloseOnMove(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
}

const reEsc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A glossary term, written [[id]] in game text: an icon and the term's name in the interface
 * language, underlined. Its description shows in a tooltip on hover, keyboard focus or a tap, and is
 * always the element's accessible description. Escape closes it.
 */
export function Term({ id }: { id: string }) {
  useLang();
  const tipId = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<DOMRect | null>(null);
  const close = () => setAt(null);
  // Anchor on the term's first line box, so a term that wraps gets its card by its start.
  const open = () => ref.current && setAt(ref.current.getClientRects()[0] ?? ref.current.getBoundingClientRect());
  useCloseOnMove(!!at, close);
  const g = GLOSSARY_BY_ID.get(id);
  if (!g) return <>{id}</>;
  const name = t("term_" + id);
  return (
    <span
      ref={ref}
      className="term"
      tabIndex={0}
      aria-describedby={tipId}
      data-term={id}
      data-open={at ? "" : undefined}
      onMouseEnter={open}
      onMouseLeave={close}
      onFocus={open}
      onBlur={close}
      onClick={() => (at ? close() : open())}
    >
      <Icon name={termIcon(id)} className="term-icon" />
      {name}
      {/* The description, for screen readers; the card on screen is a copy drawn on top of the page. */}
      <span role="tooltip" id={tipId} className="sr-only">
        {t("termdesc_" + id)}
      </span>
      {at ? (
        <Floating at={at} className="term-tip">
          <b>
            <Icon name={termIcon(id)} className="mr-1" />
            {name}
          </b>
          {t("termdesc_" + id)}
        </Floating>
      ) : null}
    </span>
  );
}

/**
 * A select that adds a glossary term ([[id]]) to a speech. Everyone sees it as the term in their own
 * language, with its description. Resets after each pick, so it can add the same term again.
 */
export function TermPicker({ id, onPick }: { id: string; onPick: (token: string) => void }) {
  useLang();
  return (
    <div className="field-inline">
      <label htmlFor={id}>{t("insertTerm")}</label>
      <select
        id={id}
        value=""
        onChange={(e) => {
          if (e.target.value) onPick(`[[${e.target.value}]]`);
        }}
      >
        <option value="">—</option>
        {GLOSSARY.map((g) => (
          <option key={g.id} value={g.id}>
            {t("term_" + g.id)}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Text with player mentions turned into chips and glossary terms into Terms. Mentions are @P3 (what
 * players write) and "Alex (P3)" (how the moderator names players); terms are [[id]].
 */
export function Mentioned({ text, swap = false, loose = false }: { text: string | null | undefined; swap?: boolean; loose?: boolean }) {
  const { players } = useContext(MentionContext);
  const s = String(text ?? "");
  if (!s || (!players.length && !s.includes("[["))) return <>{s}</>;
  const re = mentionRegex(players, loose);
  const byId = new Map(players.map((p) => [p.id.toUpperCase(), p]));
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const g = m.groups ?? {};
    if (g.term) {
      if (!GLOSSARY_BY_ID.has(g.term)) continue;
      out.push(s.slice(last, m.index), swap ? <SwapIn key={m.index} raw={m[0]}><Term id={g.term} /></SwapIn> : <Term key={m.index} id={g.term} />);
      last = m.index + m[0].length;
      continue;
    }
    let p: Player | undefined;
    if (g.at) p = byId.get(`P${g.at}`);
    else if (g.label) {
      const id = /[(（]\s*(P\d+)\s*[)）]$/i.exec(g.label);
      p = id ? byId.get(id[1]!.toUpperCase()) : undefined;
    } else if (g.bare) p = byId.get(`P${g.bare}`);
    else if (g.num) p = byId.get(`P${g.num}`);
    else if (g.name) p = players.find((x) => x.name === g.name);
    if (!p) continue;
    out.push(s.slice(last, m.index), swap ? <SwapIn key={m.index} raw={m[0]}><Chip p={p} /></SwapIn> : <Chip key={m.index} p={p} />);
    last = m.index + m[0].length;
  }
  out.push(s.slice(last));
  return <>{out}</>;
}

/**
 * What becomes a chip or a term in game text. Always: "Name (P3)", @P3 and [[term]]. Loose (private
 * notes and assessments, which models write freely): also a bare seat id (P3), a seat number with its
 * counter word (3号, 3號, 3番, 3번) and a player's name on its own. Latin-script names must stand as a
 * whole word; names in Chinese, Japanese or Korean have no spaces around them, so they match anywhere.
 */
function mentionRegex(players: Player[], loose: boolean): RegExp {
  const byLength = (a: string, b: string) => b.length - a.length;
  const labels = players.map((p) => `${reEsc(p.name)}\\s*[(（]\\s*${reEsc(p.id)}\\s*[)）]`).sort(byLength);
  const alts = [
    labels.length ? `(?<label>${labels.join("|")})` : "",
    "@[Pp](?<at>\\d+)(?!\\d)",
    "\\[\\[(?<term>[a-z_]+)\\]\\]",
  ];
  if (loose) {
    alts.push("(?<![\\p{L}\\p{N}_])[Pp](?<bare>\\d{1,2})(?![\\p{L}\\p{N}_])");
    alts.push("(?<![\\p{N}])(?<num>\\d{1,2})(?:号|號|番|번)");
    const names = players
      .map((p) => p.name)
      .filter((n) => n.trim().length > 0)
      .sort(byLength)
      .map((n) => (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(n) ? reEsc(n) : `(?<![\\p{L}\\p{N}_])${reEsc(n)}(?![\\p{L}\\p{N}_])`));
    if (names.length) alts.push(`(?<name>${names.join("|")})`);
  }
  return new RegExp(alts.filter(Boolean).join("|"), "gu");
}

const SWAP_MS = 380;

/**
 * Streaming text: a mention or term that has just finished arriving swaps from its raw text ("@P3",
 * "[[seer]]") to its chip like a counter ticking over: the text slides out sideways into a blur while
 * the chip slides in from the other side and sharpens, and the width eases between the two so the line
 * doesn't jump. Reduced motion gets the chip at once.
 */
export function SwapIn({ raw, children }: { raw: string; children: ReactNode }) {
  const [done, setDone] = useState(() => prefersReducedMotion() || typeof Element === "undefined" || !Element.prototype.animate);
  const box = useRef<HTMLSpanElement>(null);
  const out = useRef<HTMLSpanElement>(null);
  const inn = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (done || !box.current || !out.current || !inn.current) return;
    const from = out.current.getBoundingClientRect().width;
    const to = inn.current.getBoundingClientRect().width;
    const opts: KeyframeAnimationOptions = { duration: SWAP_MS, easing: "cubic-bezier(.2,.7,.2,1)", fill: "both" };
    const anims = [
      box.current.animate([{ width: `${from}px` }, { width: `${to}px` }], opts),
      out.current.animate(
        [
          { transform: "translateX(0)", filter: "blur(0)", opacity: 1 },
          { transform: "translateX(-70%)", filter: "blur(4px)", opacity: 0 },
        ],
        opts,
      ),
      inn.current.animate(
        [
          { transform: "translateX(70%)", filter: "blur(4px)", opacity: 0 },
          { transform: "translateX(0)", filter: "blur(0)", opacity: 1 },
        ],
        opts,
      ),
    ];
    let live = true;
    void Promise.all(anims.map((a) => a.finished)).then(
      () => live && setDone(true),
      () => {},
    );
    return () => {
      live = false;
      for (const a of anims) a.cancel();
    };
  }, []);
  if (done) return <>{children}</>;
  return (
    <span ref={box} className="swap-in">
      <span ref={out} className="swap-out" aria-hidden="true">
        {raw}
      </span>
      <span ref={inn} className="swap-chip">
        {children}
      </span>
    </span>
  );
}

// ---------- log lines ----------

/** The chip in front of a log line that isn't public. A private line says whose it is; meId reads as "you". */
/**
 * What marks a log line that isn't public. A line only some players see starts with their name chips
 * in the private style (a lock and a dashed outline; "You" on your own page); wolf chat starts with a
 * wolves-only chip in the same style.
 */
export function EventTag({ e, players, meId }: { e: GameEvent; players?: Player[]; meId?: string | null }) {
  const lang = langTag(useLang());
  const v = e.visibility;
  // Tags are interface text inside a log that is in the game's language.
  if (v.kind === "team")
    return (
      <span className="chip chip-private chip-team mr-2" lang={lang}>
        <Icon name="lock" className="chip-lock" />
        <Icon name="role-werewolf" className="mr-1" />
        {t("wolvesOnly")}
      </span>
    );
  if (v.kind === "players")
    return (
      <span className="mr-2 inline">
        {v.ids.map((id) => {
          const p = players?.find((x) => x.id === id);
          return p ? (
            <Chip key={id} p={p} variant="private" you={id === meId} />
          ) : (
            <span key={id} className="tag text-priv" lang={lang}>
              {t("privateTo", { who: id === meId ? t("you") : id })}
            </span>
          );
        })}
      </span>
    );
  if (v.kind === "moderator") return <span className="tag text-muted" lang={lang}>{t("moderator")}</span>;
  return null;
}

const SPEECH_TYPES = ["speech", "last_words", "wolf_chat"];

/** A speech's place in that day's speaking order. */
export interface SpeechOrder {
  n: number;
  total: number;
  direction: "clockwise" | "counterclockwise";
}

const orderCache = new WeakMap<GameEvent[], Map<number, SpeechOrder>>();
/** For each speech in these events that follows the day's speaking order: its place in it (by event seq). */
export function speechOrderOf(events: GameEvent[]): Map<number, SpeechOrder> {
  let m = orderCache.get(events);
  if (m) return m;
  m = new Map();
  let so: SpeakOrder | null = null;
  let day = -1;
  for (const e of events) {
    if (e.type === "sheriff_order" || e.type === "speaking_order") {
      const order = Array.isArray(e.data?.order) ? (e.data!.order as unknown[]).filter((x): x is string => typeof x === "string") : [];
      so = order.length ? { order, direction: e.data?.direction === "counterclockwise" ? "counterclockwise" : "clockwise", current: null } : null;
      day = e.day;
    } else if (so && (e.phase === "night" || e.day !== day)) so = null;
    else if (so && e.type === "speech" && e.actor) {
      const i = so.order.indexOf(e.actor);
      if (i >= 0) m.set(e.seq, { n: i + 1, total: so.order.length, direction: so.direction });
    }
  }
  orderCache.set(events, m);
  return m;
}

/**
 * What a speech heading shows beside the speaker's chip, as far as this viewer knows it: the seat, the
 * role or side, check results, a lover, the place in today's speaking order, and the model (moderator view).
 */
export function SpeakerMeta({ p, order, note }: { p: Player; order?: SpeechOrder; note?: string }) {
  const ctx = useContext(MentionContext);
  const full = ctx.players.find((x) => x.id === p.id) ?? p;
  const k = ctx.showRoles ? undefined : ctx.knows?.get(p.id);
  const role = ctx.showRoles ? full.role : k?.role;
  const team = ctx.showRoles ? full.team : (k?.team ?? (role && WOLF_ROLES.has(role) ? "wolves" : undefined));
  const side = team === "wolves" ? "wolf" : team === "village" ? "good" : team ? "other" : "";
  return (
    <span className="speaker-meta" style={pcStyle(p.id)}>
      <span className="sm-seat">{p.id}</span>
      {role ? (
        <span className={`sm-role ${side}`} title={roleDesc(role)}>
          {ROLE_ICONS[role] ? <Icon name={ROLE_ICONS[role]} /> : null}
          {roleName(role)}
        </span>
      ) : team ? (
        <span className={`sm-role ${side}`}>{t("knownSide", { team: teamName(team) })}</span>
      ) : null}
      {k?.check ? (
        <span className={`sm-check ${k.check}`}>
          <Icon name={k.check === "bad" ? "check-bad" : "check-good"} />
          {t(k.check === "bad" ? "checkedBad" : "checkedGood")}
        </span>
      ) : null}
      {k?.lover ? (
        <span className="sm-check">
          <Icon name="term-lovers" className="text-wolf" />
          {t("lover")}
        </span>
      ) : null}
      {order ? (
        <span className="sm-order">
          <Icon name="arrow-down" className={order.direction === "clockwise" ? "order-dir" : "order-dir flip"} />
          {t("speaksN", { n: order.n, total: order.total })}
          <span className="sr-only">, {t(order.direction === "clockwise" ? "dirCw" : "dirCcw")}</span>
        </span>
      ) : null}
      {note ? <span className="sm-note">{note}</span> : null}
      {full.agent ? (
        <span className="sm-model" title={full.agent}>
          <Icon name="ai" />
          {shortModel(full.agent)}
        </span>
      ) : null}
    </span>
  );
}

/**
 * A speech in the log, split into its speaker and what they said, so it can be shown as a title (the
 * speaker's chip, plus "(last words)" and the like) above the words. Null for any other line.
 */
function speechParts(e: GameEvent, players: Player[] | undefined) {
  const speech = e.data?.speech;
  if (!e.actor || !SPEECH_TYPES.includes(e.type) || typeof speech !== "string" || !speech || !e.text.endsWith(speech)) return null;
  const p = players?.find((x) => x.id === e.actor);
  if (!p) return null;
  const head = e.text.slice(0, e.text.length - speech.length);
  const label = `${p.name} (${p.id})`;
  if (!head.startsWith(label)) return null;
  return { p, note: head.slice(label.length).replace(/[:：]\s*$/, "").trim(), speech };
}

/** One log line. `dead` is who is out as of this line and how (see deadAsOf); chips show a death mark for them. */
export function EventLine({ e, players, meId, dead, order }: { e: GameEvent; players?: Player[]; meId?: string | null; dead?: Map<string, DeathCause>; order?: SpeechOrder }) {
  if (dead)
    return (
      <DeadAsOf.Provider value={dead}>
        <EventLine e={e} players={players} meId={meId} order={order} />
      </DeadAsOf.Provider>
    );
  const sp = speechParts(e, players);
  if (sp)
    return (
      <div className="ev ev-speech" data-actor={e.actor}>
        <div className="speech-head">
          <EventTag e={e} players={players} meId={meId} />
          <Chip p={sp.p} variant="title" />
          {/* Wolf chat already has its wolves-only chip, so its "(to the wolves)" note would repeat it. */}
          <SpeakerMeta p={sp.p} order={order} note={sp.note && e.type !== "wolf_chat" ? sp.note.replace(/^[(（]|[)）]$/g, "") : undefined} />
        </div>
        <div className="speech-body">
          <Mentioned text={sp.speech} />
        </div>
      </div>
    );
  return (
    <div className={e.type === "phase" ? "ev ev-phase" : "ev"}>
      <EventTag e={e} players={players} meId={meId} />
      <Mentioned text={e.text} />
    </div>
  );
}

/** Three dots that pulse in turn while someone is speaking (still under reduced motion). */
function SpeakingDots() {
  return (
    <span className="speaking-dots" aria-hidden="true">
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );
}

/**
 * Speeches being written right now, in the same title layout as the log: "NAME is speaking…" above the
 * words; once the speech is finished the title is just the speaker's chip, as it will be in the log.
 */
/**
 * Text that is still arriving, revealed at a steady pace with each new bit fading in (see lib/smooth.ts).
 * Mentions become chips once their text has settled. A caret follows the text until it is complete.
 */
export function SmoothText({ text, done }: { text: string; done: boolean }) {
  const sm = useSmoothText(text, done);
  // Don't turn half a mention ("@P1" of "@P12") into a chip: hold it back with the fresh text.
  let settled = sm.settled;
  let held = "";
  const partial = !done || sm.revealing ? /@P?\d*$|\[\[[a-z_]*\]?$/i.exec(settled) : null;
  if (partial) {
    held = partial[0];
    settled = settled.slice(0, partial.index);
  }
  return (
    <>
      <Mentioned text={settled} swap />
      {held}
      {sm.fresh.map((f) => (
        <span key={f.key} className="stream-in">
          {f.text}
        </span>
      ))}
      {done && !sm.revealing ? null : (
        <span className="caret" aria-hidden="true">
          ▍
        </span>
      )}
    </>
  );
}

export function StreamLines({ lines, lang }: { lines: SpeechChunk[]; lang?: string }) {
  const { players } = useContext(MentionContext);
  return (
    <div lang={lang || undefined}>
      {lines.map((s) => {
        const p = players.find((x) => x.id === s.actor) ?? { id: s.actor, name: s.speaker.replace(/\s*\(P\d+\)$/, "") };
        const chip = <Chip p={p} variant="title" />;
        // The sentence around the name comes from the interface language, so the chip goes where {name} is.
        const [before = "", after = ""] = t(s.channel === "wolves" ? "wolvesSpeaking" : "speakingNow", { name: "\u0000" })
          .replace(/[….。]+$/u, "")
          .split("\u0000");
        return (
          <div key={`${s.actor}:${s.channel}`} className="ev ev-speech ev-streaming" data-actor={s.actor} data-done={s.done ? "" : undefined} aria-busy={s.done ? undefined : true}>
            <div className="speech-head">
              {s.channel === "wolves" ? (
                <span className="chip chip-private chip-team">
                  <Icon name="lock" className="chip-lock" />
                  <Icon name="role-werewolf" className="mr-1" />
                  {t("wolvesOnly")}
                </span>
              ) : null}
              {s.done ? (
                <>
                  {chip}
                  <SpeakerMeta p={p} />
                </>
              ) : (
                <span className="text-muted">
                  {before.trim() ? <span>{before}</span> : null}
                  {chip}
                  {after}
                  <SpeakingDots />
                </span>
              )}
            </div>
            <div className="speech-body">
              <SmoothText text={s.text} done={!!s.done} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * A log that stays scrolled to the end when the reader was already there, and keeps its place otherwise.
 */
export function LogBox({
  id = "log",
  lang,
  children,
  count,
  className = "log",
  follow = true,
  onCursor,
  live,
}: {
  id?: string;
  lang?: string;
  children: ReactNode;
  count: number;
  className?: string;
  /** Start at the end and follow new lines (live), or start at the top (replays). */
  follow?: boolean;
  /** Speeches being written now. Held at the bottom of the log; kept out of the log region so screen readers don't read every word as it arrives. */
  live?: ReactNode;
  /**
   * Told which line is being read as the log scrolls (its index among the children): the top line
   * in view, or the last line once the log is scrolled to the end. At most once per frame.
   */
  onCursor?: (index: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(follow);
  /** The scroll position at the last scroll event: only a move up can take the reader off the end. */
  const lastTop = useRef(0);
  const frame = useRef(0);
  // The speaking block slides up when it appears (none of it with reduced motion). When a speech ends,
  // its finished line in the log flies from where the speech was being written to where it lands.
  const liveRef = useRef<HTMLDivElement>(null);
  const lastLive = useRef<{ node: ReactNode; h: number } | null>(null);
  const [leaving, setLeaving] = useState<{ node: ReactNode; h: number } | null>(null);
  /** Where each finished speech's words sat in the speaking block, relative to the scroll box. */
  const spots = useRef(new Map<string, { x: number; y: number }>());
  const seen = useRef(-1);
  useLayoutEffect(() => {
    const el = ref.current;
    const lines = el?.querySelector("[role=log]")?.children;
    if (!el || !lines) return;
    const box = () => el.getBoundingClientRect();
    const before = spots.current;
    const now = new Map<string, { x: number; y: number }>();
    const b = box();
    for (const n of liveRef.current?.querySelectorAll<HTMLElement>("[data-actor][data-done]") ?? []) {
      const r = n.querySelector(".speech-body")?.getBoundingClientRect();
      if (r) now.set(n.dataset.actor!, { x: r.left - b.left, y: r.top - b.top });
    }
    spots.current = now;
    const from = seen.current;
    seen.current = lines.length;
    if (from < 0 || lines.length <= from || !before.size) return;
    // Lines new since the last render that a finished speech turned into.
    const flights: [HTMLElement, { x: number; y: number }][] = [];
    for (let i = from; i < lines.length; i++) {
      const n = lines[i] as HTMLElement;
      const spot = n.dataset.actor ? before.get(n.dataset.actor) : undefined;
      if (spot && !now.has(n.dataset.actor!)) flights.push([n, spot]);
    }
    if (!flights.length) return;
    // Nothing is left to slide away: the speech went into the log.
    if (!live) lastLive.current = null;
    if (prefersReducedMotion() || !Element.prototype.animate) return;
    // Land where the reader will see it: a log held at its end scrolls there first.
    if (atEnd.current) el.scrollTop = el.scrollHeight;
    const nb = box();
    for (const [n, spot] of flights) {
      const r = n.querySelector(".speech-body")?.getBoundingClientRect();
      if (!r) continue;
      const dx = spot.x - (r.left - nb.left);
      const dy = spot.y - (r.top - nb.top);
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      n.classList.add("ev-landing");
      const a = n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: Math.min(560, 340 + Math.abs(dy) / 6),
        easing: "cubic-bezier(.22,.8,.24,1)",
      });
      a.onfinish = a.oncancel = () => n.classList.remove("ev-landing");
    }
  });
  useLayoutEffect(() => {
    if (live) {
      lastLive.current = { node: live, h: liveRef.current?.offsetHeight ?? 0 };
      if (leaving) setLeaving(null);
      return;
    }
    const last = lastLive.current;
    lastLive.current = null;
    if (!last || prefersReducedMotion()) return;
    // A speech that ended without a line in the log (it was withdrawn) slides down out of view.
    setLeaving(last);
    const timer = setTimeout(() => setLeaving(null), 320);
    return () => clearTimeout(timer);
  }, [!!live, live]);
  const report = () => {
    if (!onCursor || frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = ref.current;
      const lines = el?.querySelector("[role=log]")?.children;
      if (!el || !lines?.length) return;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 4) return onCursor(lines.length - 1);
      // The reading line sits a little below the top edge, so a line counts once it is properly in view.
      const y = el.getBoundingClientRect().top + 24;
      let lo = 0;
      let hi = lines.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if ((lines[mid] as HTMLElement).getBoundingClientRect().top <= y) lo = mid;
        else hi = mid - 1;
      }
      onCursor(lo);
    });
  };
  useEffect(() => report(), [count]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // New lines, and speeches growing at the bottom, keep a reader who was at the end there (before paint).
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  });
  return (
    <div
      ref={ref}
      className={className}
      role="region"
      tabIndex={0}
      aria-labelledby={`${id}Title`}
      lang={lang || undefined}
      data-count={count}
      onScroll={(e) => {
        const el = e.currentTarget;
        // A scroll event can arrive after more text has grown the log (the reader is then short of the
        // new end without having moved), so moving down or staying put keeps a following reader following.
        const near = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        atEnd.current = near || (atEnd.current && el.scrollTop >= lastTop.current - 1);
        lastTop.current = el.scrollTop;
        report();
      }}
    >
      <div id={id} role="log" aria-labelledby={`${id}Title`}>
        {children}
      </div>
      {live ? (
        <div ref={liveRef} className="log-live log-live-in">
          {live}
        </div>
      ) : leaving ? (
        // The block that just emptied, sliding down out of view. A negative margin takes it out of the
        // layout at once, so the log's height changes in one step and the scroll position stays put.
        <div className="log-live log-live-out" aria-hidden="true" style={{ marginTop: -leaving.h }}>
          {leaving.node}
        </div>
      ) : null}
    </div>
  );
}

// ---------- page frame ----------

export function LanguagePicker() {
  const lang = useLang();
  return (
    <label className="flex items-center gap-1.5 text-[.9rem] text-muted">
      {t("uiLanguage")}
      <select value={lang} onChange={(e) => setLang(e.target.value)}>
        {UI_LANGS.map(([code, label, tag]) => (
          <option key={code} value={code} lang={tag}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Header({ title, mainId = "main", children }: { title: string; mainId?: string; children?: ReactNode }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <>
      <a className="skip" href={`#${mainId}`}>
        {t("skip")}
      </a>
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5">
        <h1 className="flex-1 text-xl">{title}</h1>
        {children}
        <LanguagePicker />
      </header>
    </>
  );
}

export function ConnStatus({ on }: { on: boolean | null }) {
  return (
    <span className={on ? "conn-on text-[.85rem] text-muted" : "text-[.85rem] text-muted"} role="status">
      {on === null ? "" : on ? t("connLive") : t("connRetry")}
    </span>
  );
}

// ---------- @ autocomplete ----------

/**
 * A textarea with @ autocomplete: typing @ and part of a name or seat lists matching players; arrows pick,
 * Enter or Tab inserts @P3, Escape closes. Uses a listbox with aria-activedescendant (a textarea can't
 * take the combobox role), and says how many players match.
 */
export function MentionTextarea({
  id,
  value,
  onChange,
  players,
  className,
  describedBy,
  announce,
  ...rest
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  players: Player[];
  className?: string;
  describedBy?: string;
  announce: (msg: string) => void;
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value" | "id">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [matches, setMatches] = useState<Player[]>([]);
  const [active, setActive] = useState(0);
  const start = useRef(-1);
  const pendingCaret = useRef<number | null>(null);
  const listId = `${id}-mentions`;
  const hintId = `${id}-mention-hint`;

  useEffect(() => {
    if (pendingCaret.current !== null && ref.current) {
      ref.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  });
  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, matches, listId]);

  const close = () => setMatches([]);
  const pick = (i: number) => {
    const p = matches[i];
    const el = ref.current;
    if (!p || !el) return;
    const caret = el.selectionStart;
    const before = value.slice(0, start.current) + `@${p.id} `;
    pendingCaret.current = before.length;
    onChange(before + value.slice(caret));
    close();
    announce(t("mentionAdded", { name: p.name }));
  };
  const onInput = (v: string, caret: number) => {
    onChange(v);
    const m = /(^|[\s(（,，、])@([^\s@]{0,20})$/u.exec(v.slice(0, caret));
    if (!m) return close();
    start.current = caret - m[2]!.length - 1;
    const q = m[2]!.toLowerCase();
    const next = players.filter((p) => !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().startsWith(q)).slice(0, 8);
    if (next.length !== matches.length) announce(next.length ? t("mentionMatches", { n: next.length }) : t("mentionNone"));
    setMatches(next);
    setActive(0);
  };
  const open = matches.length > 0;
  return (
    <>
      <textarea
        {...rest}
        ref={ref}
        id={id}
        className={className}
        value={value}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(" ")}
        onChange={(e) => onInput(e.target.value, e.target.selectionStart)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") setActive((active + 1) % matches.length);
          else if (e.key === "ArrowUp") setActive((active - 1 + matches.length) % matches.length);
          else if (e.key === "Enter" || e.key === "Tab") pick(active);
          else if (e.key === "Escape") {
            close();
            e.stopPropagation();
          } else return;
          e.preventDefault();
        }}
        onBlur={() => setTimeout(close, 150)}
      />
      <ul id={listId} className="mention-list" role="listbox" aria-label={t("mentionList")} hidden={!open}>
        {matches.map((p, i) => (
          <li
            key={p.id}
            role="option"
            id={`${listId}-${i}`}
            aria-selected={i === active}
            onMouseDown={(e) => {
              e.preventDefault();
              pick(i);
            }}
          >
            {p.name} ({p.id})
          </li>
        ))}
      </ul>
      <p id={hintId} className="hint">
        {t("mentionHint")}
      </p>
    </>
  );
}

// ---------- model requests that failed after the automatic retries ----------

export interface Failure {
  id: number;
  player: string;
  name: string;
  kind: string;
  day: number;
  model: string;
  error: string;
  attempts: number;
  retryable: boolean;
  since: number;
  deadline: number;
}

/** Each failed request waits for a choice: try again, skip with the default move, or stop the game. */
export function FailurePrompts({ list, onChoose }: { list: Failure[]; onChoose: (id: number, choice: "retry" | "skip" | "stop") => Promise<void> }) {
  const [busy, setBusy] = useState<number | null>(null);
  useLang();
  return (
    <div role="alert" aria-live="assertive" className="mx-auto flex max-w-[1300px] flex-col gap-2 px-4 empty:hidden">
      {list.map((f) => (
        <div key={f.id} className="panel mt-3 border-wolf">
          <p className="m-0 font-bold">{t("requestFailed", { name: f.name, id: f.player, model: f.model, n: f.attempts })}</p>
          <p className="my-1 text-muted">{f.error}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["retry", "skip", "stop"] as const).map((c) => (
              <button
                key={c}
                type="button"
                className={c === "retry" ? "btn-primary" : c === "stop" ? "btn-danger" : undefined}
                disabled={busy === f.id}
                onClick={async () => {
                  setBusy(f.id);
                  try {
                    await onChoose(f.id, c);
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {t(c === "retry" ? "failRetry" : c === "skip" ? "failSkip" : "failStop")}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Most characters a personality may have (matches the server). */
export const MAX_PERSONALITY_CHARS = 200;

/**
 * Personality for one AI player: random, a preset, or the host's own text. value "" means random.
 * The custom text box stays open while it is chosen, even when empty.
 */
export function PersonalityPicker({ id, n, value, presets, onChange }: { id: string; n: number; value: string; presets: string[]; onChange: (v: string) => void }) {
  const [picked, setCustom] = useState(false);
  // Text that is no longer a preset (edited or deleted since) shows as the host's own.
  const custom = picked || (!!value && !presets.includes(value));
  const sel = custom ? "__custom" : value && presets.includes(value) ? value : "";
  return (
    <div>
      <label htmlFor={id}>{t("personalityN", { n })}</label>
      <select
        id={id}
        className="w-full"
        value={sel}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "__custom") {
            setCustom(true);
            onChange("");
          } else {
            setCustom(false);
            onChange(v);
          }
        }}
      >
        <option value="">{t("personalityRandom")}</option>
        {presets.map((p, i) => (
          <option key={i} value={p}>
            {p}
          </option>
        ))}
        <option value="__custom">{t("personalityCustom")}</option>
      </select>
      {custom ? (
        <input
          id={`${id}Text`}
          className="mt-1 w-full"
          aria-label={t("personalityText", { n })}
          maxLength={MAX_PERSONALITY_CHARS}
          placeholder={t("personalityPlaceholder")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : null}
    </div>
  );
}

/**
 * A whole number with − and + buttons, held between min and max: the buttons stop at the limits and
 * anything typed outside them snaps back. The label is the visible one passed in (labelled by id).
 */
export function Stepper({ id, label, value, min, max, onChange, describedBy }: { id: string; label: string; value: number; min: number; max: number; onChange: (n: number) => void; describedBy?: string }) {
  const clamp = (n: number) => Math.min(Math.max(Number.isFinite(n) ? Math.trunc(n) : min, min), Math.max(min, max));
  const [text, setText] = useState<string | null>(null);
  return (
    <div className="stepper" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="sr-only">
        {label}
      </span>
      <button type="button" aria-label={t("stepDown", { label })} aria-controls={id} disabled={value <= min} onClick={() => onChange(clamp(value - 1))}>
        −
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        aria-label={label}
        aria-describedby={describedBy}
        value={text ?? String(value)}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value !== "") onChange(clamp(Number(e.target.value)));
        }}
        onBlur={() => setText(null)}
      />
      <button type="button" aria-label={t("stepUp", { label })} aria-controls={id} disabled={value >= max} onClick={() => onChange(clamp(value + 1))}>
        +
      </button>
    </div>
  );
}
