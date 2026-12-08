// The replay viewer, and the moderator's live view of a running game (?live=1).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { BrainEntry, GameEvent } from "../src/engine/types.ts";
import { Badge, deadOf, deathsNow, speechOrderOf, Icon, EventLine, MarkWithCross, OrderTag, speakOrderOf, sheriffOf, exSheriffsOf, SheriffMark, FailurePrompts, Header, LogBox, MentionProvider, Mentioned, PlayerMark, StandInTag, standInsOf, StreamLines, TokensPill, type Failure, type SayTokensView } from "./components/common.tsx";
import { announce } from "./lib/a11y.ts";
import { shortModel } from "./lib/model-name.ts";
import { knowledgeOf } from "../src/engine/knowledge.ts";
import { gameLangName, langTag, plainText, roleDesc, roleName, t, useLang } from "./lib/i18n.ts";
import { OUTPUT_LABELS, OUTPUT_SECTIONS } from "./lib/output-labels.ts";
import { liveConnect, SpeechLines, type DraftChunk, type SpeechChunk } from "./lib/live.ts";
import { replyFields } from "./lib/partial-json.ts";
import { useSmoothText } from "./lib/smooth.ts";
import { tokensAt, tokensSeenBy } from "./lib/tokens.ts";
import { formatUsd, resultCost, type CostLine, type GameCost, type TokenUsage } from "../src/providers/pricing.ts";

const params = new URLSearchParams(location.search);
const adminKey = localStorage.getItem("werewolf.admin." + location.host);
const live = params.has("live");
// The admin can watch any of their rooms; without ?room= it is the one they last looked at.
const roomQuery = (sep: string) => (params.get("room") ? sep + "room=" + encodeURIComponent(params.get("room")!) : "");

async function fetchJson(url: string) {
  const res = await fetch(url, { headers: adminKey ? { "x-admin-key": adminKey } : {} });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

interface Result {
  winner: string;
  days: number;
  seed: number;
  rules: { language: string; showSayTokens?: boolean };
  players: { id: string; name: string; role: string; team: string; alive: boolean; agent: string; sheriff?: boolean; style?: string }[];
  events: GameEvent[];
  brains: Record<string, { notebook: string; entries: BrainEntry[] }>;
  lovers?: [string, string];
  sayTokens?: SayTokensView | null;
  sayTokenLog?: { seq: number; tokens: SayTokensView | null }[];
  reflections?: { player: string; model: string; usage?: TokenUsage }[];
}

function App() {
  useLang();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [seeAs, setSeeAs] = useState("all");
  const [brainOf, setBrainOf] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [lines, setLines] = useState<SpeechChunk[]>([]);
  const [drafts, setDrafts] = useState<Map<string, DraftChunk>>(new Map());
  const [failures, setFailures] = useState<Failure[]>([]);
  const speeches = useRef(new SpeechLines());

  const load = (r: Result) => {
    setResult((prev) => {
      if (!prev) setBrainOf(r.players[0]?.id ?? null);
      return r;
    });
  };

  useEffect(() => {
    if (live) {
      const onLive = (d: any) => {
        if (d.error && !d.status) return setError(d.error);
        setError("");
        setStatus(d.status);
        speeches.current.dropDone();
        setLines(speeches.current.list());
        setDrafts((m) => new Map([...m].filter(([, v]) => !v.done)));
        setFailures(d.failures || []);
        if (d.result) load(d.result);
      };
      const conn = liveConnect(adminKey ? "/api/admin/live/stream?admin=" + encodeURIComponent(adminKey) + roomQuery("&") : null, {
        state: onLive,
        speech: (s) => {
          speeches.current.update(s);
          setLines(speeches.current.list());
        },
        draft: (d) =>
          setDrafts((m) => {
            const next = new Map(m);
            if (d.done) {
              const cur = next.get(d.actor);
              if (cur) next.set(d.actor, { ...cur, done: true });
            } else next.set(d.actor, d);
            return next;
          }),
        poll: () => fetchJson("/api/admin/live" + roomQuery("?")).then(onLive, (e) => setError(e.message)),
      });
      return () => conn.close();
    }
    const fromSession = localStorage.getItem("werewolf.lastResult");
    if (params.get("file")) fetchJson("/api/games/" + encodeURIComponent(params.get("file")!)).then(load, (e) => setError(e.message));
    else if (params.get("log"))
      fetch(params.get("log")!)
        .then((r) => r.json())
        .then(load, (e) => setError(e.message));
    else if (fromSession) load(JSON.parse(fromSession));
  }, []);

  const title = live ? `${t("title")} · ${t("live")}` : t("replayTitle");
  return (
    <>
      <Header title={title} mainId="app">
        {live ? null : (
          <label className="flex items-center gap-1.5 text-[.9rem] text-muted">
            {t("loadLog")}
            <input
              type="file"
              id="fileInput"
              className="max-w-64 text-[.9rem]"
              accept=".json,application/json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  setResult(null);
                  setSeeAs("all");
                  load(JSON.parse(await f.text()));
                } catch (ex: any) {
                  setError(ex.message);
                }
              }}
            />
          </label>
        )}
      </Header>
      <FailurePrompts
        list={failures}
        onChoose={async (id, choice) => {
          try {
            const res = await fetch("/api/admin/game/failure", {
              method: "POST",
              headers: { "content-type": "application/json", "x-admin-key": adminKey || "" },
              body: JSON.stringify({ room: params.get("room") || undefined, id, choice }),
            });
            if (!res.ok) setError((await res.json().catch(() => ({}))).error || res.statusText);
          } catch (e: any) {
            setError(e.message);
          }
        }}
      />
      <main id="app" tabIndex={-1} className="mx-auto grid max-w-[1300px] gap-3.5 p-4 lg:grid-cols-[300px_1fr_380px]">
        {error ? (
          <p className="error col-span-full" role="alert">
            {error}
          </p>
        ) : null}
        {result ? (
          <Replay
            result={result}
            seeAs={seeAs}
            setSeeAs={(v) => {
              setSeeAs(v);
              if (v !== "all" && v !== "public") setBrainOf(v);
            }}
            brainOf={brainOf}
            setBrainOf={setBrainOf}
            over={!live || status === "over"}
            lines={lines}
            drafts={drafts}
          />
        ) : error ? null : (
          <p className="text-muted">{live ? t("liveWaiting") : t("loadLog")}</p>
        )}
      </main>
    </>
  );
}

function visibleTo(result: Result, e: GameEvent, id: string) {
  if (id === "all") return true;
  const v = e.visibility;
  if (v.kind === "public") return true;
  if (id === "public") return false;
  const p = result.players.find((x) => x.id === id);
  // The Hidden Wolf is on the wolves' team but never reads the wolves' channel.
  if (v.kind === "team") return !!p && p.team === v.team && p.role !== "hidden_wolf";
  if (v.kind === "players") return v.ids.includes(id);
  return false;
}

const sumUsage = (entries: BrainEntry[]) =>
  entries.reduce((a, b) => ({ in: a.in + (b.usage?.inputTokens ?? 0), out: a.out + (b.usage?.outputTokens ?? 0) }), { in: 0, out: 0 });

/** "$0.123", "$0.123 + 4,567 tokens with no known price", or "price unknown" when nothing had a price. */
function costText(l: Pick<CostLine, "usd" | "unpricedTokens">): string {
  if (l.unpricedTokens && !l.usd) return t("costUnknown");
  return formatUsd(l.usd) + (l.unpricedTokens ? " " + t("costUnpriced", { n: l.unpricedTokens.toLocaleString() }) : "");
}

/** What the game has spent on model calls: the total and each model's share. Moderator view and replays only. */
function CostPanel({ cost, live }: { cost: GameCost; live: boolean }) {
  if (!cost.byPlayer.length) return null;
  return (
    <section className="panel" aria-labelledby="costTitle">
      <h2 id="costTitle" className="panel-title">
        {t("costTitle")}
      </h2>
      <p className="mb-1">
        <b aria-live={live ? "off" : undefined}>{t(live ? "costSoFar" : "costTotal", { usd: costText(cost) })}</b>
      </p>
      <p className="text-muted my-1">{t("tokensUsed", { in: cost.inputTokens.toLocaleString(), out: cost.outputTokens.toLocaleString() })}</p>
      {cost.byModel.length > 1 || cost.unpricedTokens ? (
        <details className="mt-2">
          <summary className="text-muted">{t("costByModel")}</summary>
          <ul className="my-1 pl-5">
            {cost.byModel.map((m) => (
              <li key={m.key}>
                <span title={m.key}>{shortModel(m.key)}</span>: {costText(m)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="hint">{t("costHint")}</p>
    </section>
  );
}

function Replay(props: {
  result: Result;
  seeAs: string;
  setSeeAs: (v: string) => void;
  brainOf: string | null;
  setBrainOf: (v: string) => void;
  over: boolean;
  lines: SpeechChunk[];
  drafts: Map<string, DraftChunk>;
}) {
  const { result, seeAs, brainOf, setBrainOf, over, lines, drafts } = props;
  const gl = langTag(result.rules.language);
  const events = result.events.filter((e) => visibleTo(result, e, seeAs));
  // Deaths as this reader knows them: a player's view shows only the causes that player saw.
  const dead = deadOf(events);
  // A replay follows the log: the line being read sets who is alive, who holds the badge, who an AI
  // plays for, and which day the brain panel shows. Live games (and the end of a replay) show now.
  const [cursor, setCursor] = useState<number | null>(null);
  const at = !live && cursor !== null && cursor < events.length - 1 ? events[cursor] : undefined;
  const upTo = at ? result.events.filter((e) => e.seq <= at.seq) : result.events;
  const deadNow = at ? dead.get(at.seq) : undefined;
  const causes = deadNow ?? deathsNow(events);
  const sheriffId = sheriffOf(upTo);
  const exSheriffs = exSheriffsOf(upTo);
  // Seen as a player, chips show only what that player had learned by this point of the log.
  const knows = seeAs === "all" ? undefined : knowledgeOf(upTo.filter((e) => visibleTo(result, e, seeAs)));
  // Seats an AI plays for a person who left.
  const standIns = standInsOf(upTo);
  const players = result.players.map((p) => ({
    ...p,
    ...(p.id === sheriffId ? { sheriff: true } : {}),
    ...(deadNow ? { alive: !deadNow.has(p.id) } : {}),
  }));
  const shownAt = !live && cursor !== null ? events[Math.min(cursor, events.length - 1)] : undefined;
  const brain = brainOf ? result.brains[brainOf] : undefined;
  const bp = result.players.find((p) => p.id === brainOf);
  // Show a speech in progress only to the view that would see the finished speech.
  const seer = result.players.find((x) => x.id === seeAs);
  const so = speakOrderOf(upTo);
  const shown = lines.filter((s) => seeAs === "all" || s.channel === "public" || (seer && seer.team === "wolves" && seer.role !== "hidden_wolf"));
  // Say tokens: live, the counts now; in a replay, as they stood at the line being read (or the end).
  // Seen as a player, only the counts that player could see.
  const lastSeq = (shownAt ?? result.events[result.events.length - 1])?.seq ?? -1;
  const tokensAll = live && !at ? result.sayTokens : tokensAt(result.sayTokenLog, lastSeq);
  const tokens = tokensSeenBy(tokensAll, seeAs, !!result.rules.showSayTokens);
  // API cost always covers the whole game so far, whatever line of a replay is being read.
  const cost = resultCost(result);
  const costOf = new Map(cost.byPlayer.map((l) => [l.key, l]));

  // Announce new log lines (live), for the selected view.
  const seen = useRef(0);
  useEffect(() => {
    if (live && seen.current && result.events.length > seen.current) {
      const fresh = result.events.slice(seen.current).filter((e) => visibleTo(result, e, seeAs));
      if (fresh.length) announce(plainText(fresh.slice(-3).map((e) => e.text).join(" ")));
    }
    seen.current = result.events.length;
  }, [result]);

  const pickBrain = (id: string) => {
    const p = result.players.find((x) => x.id === id);
    if (!p) return;
    setBrainOf(id);
    requestAnimationFrame(() => document.getElementById("brain")?.focus());
    announce(t("showingBrain", { name: `${p.name} (${p.id})` }));
  };

  const decidingText = (id: string) => {
    const d = drafts.get(id);
    return d && !d.done ? `${t("deciding")}: ${t("kind_" + d.kind)}…` : "";
  };

  return (
    // Mention chips: roles beside names only in the moderator view ("everyone"); a click opens that player's brain.
    <MentionProvider value={{ players, showRoles: seeAs === "all", chipHint: "chipBrain", onPick: pickBrain, activeId: brainOf, standIns, exSheriffs, knows }}>
      <div className="flex flex-col gap-3.5">
        <section className="panel" aria-label={t("gameOver")}>
          {over ? (
            <>
              <h2 className="panel-title">{t("gameOver")}</h2>
              <p>
                <b>{t("winner", { w: t(result.winner) })}</b>
              </p>
            </>
          ) : (
            <>
              <h2 className="panel-title">{t("live")}</h2>
              <p className="font-bold text-wolf">{t("day", { n: result.days })}</p>
            </>
          )}
          {shownAt ? (
            <>
              <p className="mb-0">
                {t("replayAt")}:{" "}
                <b aria-live="polite">
                  {t("day", { n: shownAt.day })} · {t("ph_" + shownAt.phase)}
                </b>
              </p>
              <p className="hint">{t("replayAtHint")}</p>
            </>
          ) : null}
          <p className="text-muted">
            {t("seedLabel", { seed: result.seed })} · {t("gameLanguageShort", { lang: gameLangName(result.rules.language) })}
          </p>
        </section>
        <CostPanel cost={cost} live={live && !over} />
        <section className="panel">
          <h2 className="panel-title">
            <label htmlFor="seeAs">{t("seeAs")}</label>
          </h2>
          <select id="seeAs" className="w-full" value={seeAs} onChange={(e) => props.setSeeAs(e.target.value)}>
            <option value="all">{t("everyone")}</option>
            <option value="public">{t("publicOnly")}</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.id}) · {roleName(p.role)}
              </option>
            ))}
          </select>
        </section>
        <section className="panel" aria-labelledby="rolesTitle">
          <h2 id="rolesTitle" className="panel-title">
            {t("roles")}
          </h2>
          <ul className="players-list -mx-1.5 my-0 list-none p-1.5" tabIndex={0} aria-labelledby="rolesTitle">
            {players.map((p) => {
              return (
                <li key={p.id} className="my-1">
                  <button
                    type="button"
                    className={`w-full border-transparent bg-transparent px-2.5 py-2 text-left aria-pressed:border-accent aria-pressed:bg-sel ${p.alive ? "" : "dead"}`}
                    aria-pressed={p.id === brainOf}
                    onClick={() => setBrainOf(p.id)}
                  >
                    <OrderTag so={so} id={p.id} speaking={live ? (lines.find((l) => !l.done && l.channel === "public")?.actor ?? null) : null} />
                    <MarkWithCross id={p.id} role={p.role} dead={!p.alive && (causes.get(p.id) ?? true)} />
                    <span className={p.team === "wolves" ? "text-wolf" : ""}>
                      {p.name} ({p.id}) · <span title={roleDesc(p.role)}>{roleName(p.role)}</span>
                    </span>
                    <SheriffMark id={p.id} sheriff={!!p.sheriff} ex={exSheriffs} />
                    {standIns.has(p.id) ? <StandInTag name={p.name} /> : null}
                    {result.lovers?.includes(p.id) ? <span title={t("lover")}> <Icon name="term-lovers" className="text-wolf" /><span className="sr-only">{t("lover")}</span></span> : null}
                    {p.alive ? null : <span className="sr-only"> ({t("dead")})</span>}
                    <br />
                    <span className="text-muted">
                      <span title={p.agent}>{shortModel(p.agent)}</span>
                      {costOf.has(p.id) ? (
                        <>
                          {" · "}
                          <span className="sr-only">{t("colCost")}: </span>
                          {costText(costOf.get(p.id)!)}
                        </>
                      ) : null}
                    </span>
                    <TokensPill st={tokens} id={p.id} />{" "}
                    <span className="text-[.85rem] text-accent">{decidingText(p.id)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      <section className="panel" aria-labelledby="logTitle">
        <h2 id="logTitle" className="panel-title">
          {t("log")}
        </h2>
        <LogBox lang={gl} count={events.length} className="log max-h-[80vh]" follow={live} onCursor={live ? undefined : setCursor} live={live && shown.length ? <StreamLines lines={shown} lang={gl} /> : null}>
          {events.map((e) => (
            <EventLine key={e.seq} e={e} players={players} meId={seeAs} dead={dead.get(e.seq)} order={speechOrderOf(result.events).get(e.seq)} />
          ))}
        </LogBox>
      </section>
      <BrainPanel brainOf={brainOf} at={shownAt ? { day: shownAt.day, phase: shownAt.phase } : null}>
        {brain && bp ? (
          <>
            <h2 id="brainTitle" className="panel-title">
              {t("brain")}: <PlayerMark id={bp.id} role={bp.role} />
              {bp.name} ({bp.id})
            </h2>
            <SeatDetail p={bp} />
            <BrainBody brain={brain} gl={gl} day={shownAt?.day} />
            {live ? <Draft d={drafts.get(bp.id)} gl={gl} /> : null}
          </>
        ) : null}
      </BrainPanel>
    </MentionProvider>
  );
}

/** At the top of a player's brain panel: their model and personality (the summary below it counts their tokens). */
function SeatDetail({ p }: { p: { agent: string; style?: string } }) {
  return (
    <div className="mb-3 border-b border-line pb-3 text-sm text-muted">
      <p className="my-0.5">{t("modelLabel", { model: p.agent })}</p>
      {p.style ? <p className="my-0.5">{t("personalityShown", { text: p.style })}</p> : null}
    </div>
  );
}

/** The brain panel scrolls on its own instead of growing past the screen, and follows a live decision at its end. */
function BrainPanel({ brainOf, at, children }: { brainOf: string | null; at: { day: number; phase: string } | null; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  // In a replay, bring the decisions for the day (and phase) the log shows to the top of the panel.
  const key = at ? `${brainOf}:${at.day}:${at.phase}` : "";
  useEffect(() => {
    const el = ref.current;
    if (!el || !at) return;
    const entries = [...el.querySelectorAll<HTMLElement>("[data-day]")];
    const day = (x: HTMLElement) => Number(x.dataset.day);
    const target =
      entries.find((x) => day(x) === at.day && x.dataset.phase === at.phase) ??
      entries.find((x) => day(x) === at.day) ??
      entries.filter((x) => day(x) < at.day).pop() ??
      null;
    const top = target ? el.scrollTop + target.getBoundingClientRect().top - el.getBoundingClientRect().top - 8 : 0;
    el.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [key]);
  const atEnd = useRef(false);
  const last = useRef(brainOf);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (last.current !== brainOf) {
      el.scrollTop = 0;
      last.current = brainOf;
    } else if (live && atEnd.current) el.scrollTop = el.scrollHeight;
  });
  return (
    <section
      ref={ref}
      id="brain"
      tabIndex={0}
      aria-labelledby="brainTitle"
      className="panel relative self-start overscroll-contain overflow-auto max-lg:max-h-[75vh] lg:sticky lg:top-3 lg:max-h-[calc(100vh-110px)]"
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}
    >
      {children}
    </section>
  );
}

const actionName = (a: string) => (a === "save" ? t("save") : a === "poison" ? t("poison") : a === "none" ? t("doNothing") : a);

/** A block of model text that scrolls on its own when it's long. Mentions show as name chips. */
function Pre({ text, gl, caret }: { text: string; gl: string; caret?: boolean }) {
  const long = text.length > 600;
  return (
    <pre
      lang={gl || undefined}
      tabIndex={long ? 0 : undefined}
      className={`mt-1 mb-0 whitespace-pre-wrap font-sans text-sm leading-relaxed wrap-anywhere text-text ${long ? "relative max-h-64 overflow-auto rounded-md border border-line px-2 py-1.5" : ""}`}
    >
      <Mentioned text={text} loose />
      {caret ? (
        <span className="caret" aria-hidden="true">
          ▍
        </span>
      ) : null}
    </pre>
  );
}

function BrainBody({ brain, gl, day }: { brain: { notebook: string; entries: BrainEntry[] }; gl: string; day?: number }) {
  const u = sumUsage(brain.entries);
  const c = resultCost({ brains: { p: brain } }).byPlayer[0];
  return (
    <>
      <p className="text-muted">
        {t("decisionsSummary", { n: brain.entries.length, in: u.in, out: u.out, f: brain.entries.filter((e) => e.fallback).length })}
        {c ? ` · ${t("costTotal", { usd: costText(c) })}` : null}
      </p>
      <details className="mt-3">
        <summary className="text-muted">{t("notebook")}</summary>
        <Pre text={brain.notebook || "—"} gl={gl} />
      </details>
      {brain.entries.map((b, i) => (
        <Entry key={i} b={b} gl={gl} now={day !== undefined && b.day === day} />
      ))}
    </>
  );
}

/** One decision, with every detail the log keeps: the move, tokens, model, problems, thinking and notes. */
function Entry({ b, gl, now }: { b: BrainEntry; gl: string; now?: boolean }) {
  const o: Record<string, unknown> = { ...(b.output || {}) };
  if (b.thinking) o.thinking = b.thinking;
  if (b.notes) o.notes = b.notes;
  if (b.nativeThinking) o.nativeThinking = b.nativeThinking;
  return (
    <div className={`brain-entry border-b border-line py-4 ${now ? "brain-now" : ""}`} data-day={b.day} data-phase={b.phase}>
      <h3 className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-base">
        <span>
          {t("day", { n: b.day })} · {t("kind_" + b.kind)}
        </span>
        {b.fallback ? <span className="tag text-wolf">{t("fallback")}</span> : null}
        {b.standIn ? <span className="tag text-priv"><Icon name="ai" className="mr-1" />{t("standInMove")}</span> : null}
        <span className="text-muted">{b.model ? t("modelLabel", { model: b.model }) : ""}</span>
      </h3>
      {b.error ? <p className="error">{t("errorLabel", { error: b.error })}</p> : null}
      <DecisionFields o={o} usage={b.usage} gl={gl} />
      <Raw text={JSON.stringify(b, null, 2)} />
    </div>
  );
}

/**
 * A decision's fields, labelled: the move (speech, target, action, say-more, interrupt, long speech),
 * token use, then the assessment, notes and model thinking. Player ids and @mentions become name
 * chips. Works on a finished brain entry and on a reply still arriving (open = fields being written).
 */
function DecisionFields({ o, open, usage, gl }: { o: Record<string, unknown>; open?: Set<string>; usage?: BrainEntry["usage"]; gl: string }) {
  const rows: [string, React.ReactNode][] = [];
  const caret = (k: string) =>
    open?.has(k) ? (
      <span className="caret" aria-hidden="true">
        ▍
      </span>
    ) : null;
  if (typeof o.speech === "string" && o.speech)
    rows.push([
      t("outSpeech"),
      <span lang={gl || undefined}>
        “<Mentioned text={o.speech} />
        {caret("speech")}
        {open?.has("speech") ? "" : "”"}
      </span>,
    ]);
  if (typeof o.action === "string") rows.push([t("outAction"), actionName(o.action)]);
  if (o.target !== undefined && (o.action === undefined || o.action === "poison")) rows.push([t("outTarget"), <Value v={o.target} gl={gl} />]);
  if (o.target2 !== undefined) rows.push([t("outTarget2"), <Value v={o.target2} gl={gl} />]);
  for (const k of ["raiseHand", "interrupt", "longSpeech", "run", "withdraw", "destruct"])
    if (typeof o[k] === "boolean") rows.push([t(OUTPUT_LABELS[k]!), t(o[k] ? "yes" : "no")]);
  if (o.pass === true) rows.push([t("outPass"), t("yes")]);
  if (typeof o.direction === "string") rows.push([t("outDirection"), o.direction === "clockwise" || o.direction === "counterclockwise" ? t(o.direction) : o.direction]);
  // A field this panel has no label for yet still shows, by its field name (tests/raw-keys.test.ts keeps OUTPUT_LABELS complete).
  for (const [k, v] of Object.entries(o)) {
    if (OUTPUT_LABELS[k] || OUTPUT_SECTIONS.includes(k) || v === undefined || v === "") continue;
    rows.push([
      k,
      <>
        <Value v={v} gl={gl} />
        {caret(k)}
      </>,
    ]);
  }
  if (usage && (usage.inputTokens || usage.outputTokens)) {
    const extra = [
      usage.cacheReadTokens || usage.cacheWriteTokens ? t("costCache", { r: usage.cacheReadTokens ?? 0, w: usage.cacheWriteTokens ?? 0 }) : "",
      usage.fast ? t("costFast") : "",
    ].filter(Boolean);
    rows.push([t("tokensHeader"), t("tokensUsed", { in: usage.inputTokens ?? 0, out: usage.outputTokens ?? 0 }) + (extra.length ? ` (${extra.join(" · ")})` : "")]);
    if (usage.costUsd !== undefined) rows.push([t("colCost"), usage.costUsd === null ? t("costUnknown") : formatUsd(usage.costUsd)]);
  }
  const section = (k: string, label: string, openByDefault: boolean) =>
    typeof o[k] === "string" && o[k] ? (
      <details open={openByDefault || open?.has(k)} className="mt-3">
        <summary className="text-muted">{label}</summary>
        <Pre text={o[k] as string} gl={gl} caret={!!open?.has(k)} />
      </details>
    ) : null;
  return (
    <>
      {rows.length ? <Fields rows={rows} /> : null}
      {section("thinking", t("assessment"), true)}
      {section("nativeThinking", t("modelThinking"), false)}
      {section("notes", t("notesAfter"), false)}
    </>
  );
}

function Fields({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="mt-2.5 mb-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="m-0 wrap-anywhere">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Any value from a reply, readable: player ids as name chips, yes/no, lists, nested fields. */
function Value({ v, gl }: { v: unknown; gl: string }) {
  if (v === null || v === undefined) return <>{t("none")}</>;
  if (typeof v === "boolean") return <>{t(v ? "yes" : "no")}</>;
  if (typeof v === "number") return <>{String(v)}</>;
  if (typeof v === "string") {
    if (/^P\d{1,2}$/i.test(v.trim())) return <Mentioned text={`@${v.trim().toUpperCase()}`} />;
    if (/^none$/i.test(v.trim())) return <>{t("none")}</>;
    return (
      <span lang={gl || undefined}>
        <Mentioned text={v} />
      </span>
    );
  }
  if (Array.isArray(v))
    return (
      <span className="inline-flex flex-wrap gap-x-1.5 gap-y-1">
        {v.map((x, i) => (
          <span key={i}>
            <Value v={x} gl={gl} />
            {i < v.length - 1 ? "," : ""}
          </span>
        ))}
      </span>
    );
  if (typeof v === "object") return <Fields rows={Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, <Value v={x} gl={gl} />])} />;
  return <>{String(v)}</>;
}

/** The exact data, folded away, for debugging. */
function Raw({ text, live }: { text: string; live?: boolean }) {
  return (
    <details className="mt-3">
      <summary className="text-muted">{t("rawJson")}</summary>
      <pre
        tabIndex={0}
        className={`relative mt-1 mb-0 max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-line px-2 py-1.5 font-mono text-xs wrap-anywhere ${live ? "" : "text-muted"}`}
      >
        {text}
      </pre>
    </details>
  );
}

/** Live: the selected player's decision in progress, read field by field as the reply arrives. A finished one stays until the next snapshot brings its entry. */
function Draft({ d, gl }: { d: DraftChunk | undefined; gl: string }) {
  const refs = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const pre of refs.current?.querySelectorAll("pre") ?? []) pre.scrollTop = pre.scrollHeight;
  });
  // The reply and the thinking are revealed at a steady pace, then read field by field.
  const text = useSmoothText(d?.text ?? "", !!d?.done);
  const thinking = useSmoothText(d?.thinking ?? "", !!d?.done);
  if (!d) return null;
  const done = d.done && !text.revealing && !thinking.revealing;
  const reply = text.shown ? replyFields(text.shown) : null;
  const fields: Record<string, unknown> = { ...(reply?.fields ?? {}) };
  if (thinking.shown) fields.nativeThinking = thinking.shown;
  const open = new Set(done ? [] : [...(reply?.open ?? []), ...(thinking.revealing || (d.thinking && !d.text) ? ["nativeThinking"] : [])]);
  const any = Object.keys(fields).length > 0;
  return (
    <div ref={refs} className="my-3 rounded-lg border border-accent px-3.5 py-3" aria-busy={d.done ? undefined : true}>
      <h3 className="text-base">{t("decidingNow", { kind: t("kind_" + d.kind) })}</h3>
      {any ? <DecisionFields o={fields} open={open} gl={gl} /> : null}
      {d.text && !reply?.found ? <Pre text={text.shown} gl={gl} caret={!done} /> : null}
      {d.text ? <Raw text={d.text} live /> : null}
      {!d.text && !d.thinking && !d.done ? <p className="text-muted">{t("waitingForPerson")}</p> : null}
    </div>
  );
}

// With the dev server (--dev), edits re-render in place and keep the page's state (React Fast Refresh).
const root = document.getElementById("root")!;
if (import.meta.hot) (import.meta.hot.data.root ??= createRoot(root)).render(<App />);
else createRoot(root).render(<App />);
