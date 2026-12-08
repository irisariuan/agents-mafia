// The player pages: the start page (join or create a room), a room's lobby, the game, spectating and the end.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { GameEvent } from "../src/engine/types.ts";
import {
  ConnStatus,
  deadOf,
  deathsNow,
  speechOrderOf,
  EventLine,
  FailurePrompts,
  Header,
  LogBox,
  MentionProvider,
  MentionTextarea,
  TermPicker,
  PersonalityPicker,
  PlayerMark,
  StreamLines,
  type Failure,
  type Player,
  Badge,
  StandInTag,
  standInsOf,
  HandoverTag,
  handoversOf,
  MarkWithCross,
  Icon,
  OrderTag,
  speakOrderOf,
  sheriffOf,
  KnownMarks,
  exSheriffsOf,
  SheriffMark,
  TokensPill,
  Stepper,
} from "./components/common.tsx";
import { announce, copyText } from "./lib/a11y.ts";
import { shortModel } from "./lib/model-name.ts";
import { knowledgeOf, type Known } from "../src/engine/knowledge.ts";
import { gameLangName, getLang, langTag, plainText, presetName, roleDesc, roleName, t, teamName, turnPrompt, useLang } from "./lib/i18n.ts";
import { liveConnect, SpeechLines, type SpeechChunk } from "./lib/live.ts";

// ---------- where we are: a room (/r/CODE) or the start page (/) ----------
const params = new URLSearchParams(location.search);
const spectate = params.has("spectate");
const code = ((location.pathname.match(/^\/r\/([A-Za-z0-9]+)/) || [])[1] || params.get("room") || "").toUpperCase();
const storeKey = (c: string) => "werewolf.room." + location.host + "." + c;

interface Auth {
  token?: string;
  hostKey?: string;
}
function loadAuth(): Auth {
  try {
    return JSON.parse(localStorage.getItem(storeKey(code)) || "{}") || {};
  } catch {
    return {};
  }
}
function saveAuth(c: string, a: Auth) {
  localStorage.setItem(storeKey(c), JSON.stringify(a));
}

const auth: Auth = code ? loadAuth() : {};
// Secrets arrive in the link (?host=, #token=, ?create=). Keep them in this browser and take them out of the address bar.
{
  let changed = false;
  if (code && params.get("host")) {
    auth.hostKey = params.get("host")!;
    params.delete("host");
    changed = true;
  }
  const hash = new URLSearchParams(location.hash.slice(1));
  if (code && hash.get("token")) {
    auth.token = hash.get("token")!;
    changed = true;
  }
  if (params.get("create")) {
    sessionStorage.setItem("werewolf.createKey", params.get("create")!);
    params.delete("create");
    changed = true;
  }
  if (code && changed) saveAuth(code, auth);
  if (changed || location.hash) history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params : ""));
}
const createKey = sessionStorage.getItem("werewolf.createKey");
let spectatorId = sessionStorage.getItem("werewolf.spectator");
if (!spectatorId) {
  spectatorId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessionStorage.setItem("werewolf.spectator", spectatorId);
}

function headers(): Record<string, string> {
  const h: Record<string, string> = {};
  if (auth.token) h["x-player-token"] = auth.token;
  if (auth.hostKey) h["x-host-key"] = auth.hostKey;
  if (spectate) h["x-spectator-id"] = spectatorId!;
  return h;
}

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const h = { "content-type": "application/json", ...headers() };
  const res = await fetch(path, body ? { method: "POST", headers: h, body: JSON.stringify(body) } : { headers: h });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || res.statusText, res.status);
  return data as T;
}
const roomApi = (sub = "") => `/api/rooms/${encodeURIComponent(code)}${sub ? "/" + sub : ""}`;
// The stream is read with fetch so the player token and host key stay in headers, out of URLs.
const streamTarget = () => (code ? { url: roomApi("stream") + (spectate ? "?spectate" : ""), headers: headers() } : null);

const inviteUrl = (server: any) => `${server?.inviteBase || location.origin}/r/${code}`;

function App() {
  useLang();
  const [state, setState] = useState<any>(null);
  const [server, setServer] = useState<any>(null);
  const [error, setError] = useState("");
  const [conn, setConn] = useState<boolean | null>(null);
  const [lines, setLines] = useState<SpeechChunk[]>([]);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [, setAuthVersion] = useState(0);
  const speeches = useRef(new SpeechLines());
  const live = useRef<ReturnType<typeof liveConnect> | null>(null);

  const pollRef = useRef<() => Promise<void>>(async () => {});
  const reconnect = useCallback(() => {
    setAuthVersion((v) => v + 1);
    live.current?.reconnect(streamTarget());
    void pollRef.current();
  }, []);

  const poll = useCallback(async () => {
    try {
      if (!code) {
        setServer(await api("/api/server"));
        setState({ status: "home" });
        return;
      }
      const s = spectate ? await api(roomApi("spectate")) : auth.token ? await api(roomApi("state")) : await api(roomApi());
      setState(s);
      setError("");
    } catch (e: any) {
      if (e.status === 401 && auth.token) {
        // Removed from the room, or the server restarted: forget the old seat.
        delete auth.token;
        saveAuth(code, auth);
        setError(t("removedFromRoom"));
        reconnect();
      } else if (e.status === 404 && code) {
        setState({ status: "missing" });
        setError(e.message);
      } else setError(e.message);
    }
  }, [reconnect]);
  pollRef.current = poll;

  useEffect(() => {
    void poll();
    if (!code) return;
    api("/api/server").then(setServer, () => {});
    const conn = liveConnect(streamTarget(), {
      state: (data: any) => {
        // A snapshot always has a status; one without is the server refusing the stream.
        if (data.error && !data.status) return setError(data.error);
        speeches.current.dropDone();
        setLines(speeches.current.list());
        setState(data);
        setError("");
      },
      speech: (s) => {
        speeches.current.update(s);
        setLines(speeches.current.list());
      },
      poll,
      status: setConn,
    });
    live.current = conn;
    return () => conn.close();
  }, [poll]);

  useAnnouncements(state);

  const title = code ? `${t("title")} · ${code}` : t("title");
  const players: Player[] = (state && ((state.view && state.view.players) || (state.result && state.result.players) || state.players)) || [];
  const pick = (id: string) => {
    // Picking the selected player again clears the highlight.
    if (highlighted === id) return setHighlighted(null);
    setHighlighted(id);
    document.querySelector(`[data-seat="${id}"]`)?.scrollIntoView({ block: "nearest" });
    const p = players.find((x) => x.id === id);
    if (p) announce(t("playerHighlighted", { name: `${p.name} (${p.id})` }));
  };
  const fail = error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;
  // Seats an AI plays for someone who left: from the log's public "left the table" / "is back" lines.
  const allEvents = (state && ((state.view && state.view.events) || (state.result && state.result.events) || state.events)) || [];
  const standIns = useMemo(() => standInsOf(allEvents), [state]);
  // Seats a person took over from an AI: from the log's "From now on, NAME plays ..." lines.
  const handovers = useMemo(() => handoversOf(allEvents), [state]);
  const exSheriffs = useMemo(() => exSheriffsOf(allEvents), [state]);
  // What this reader has learned from their own log (their view, or the public log for spectators).
  const knows = useMemo(() => knowledgeOf(allEvents), [state]);
  const ctx = { setError, poll, reconnect, server, highlighted, lines, standIns, handovers, knows };

  let body: React.ReactNode;
  if (!state) body = <p className="text-muted">…</p>;
  else if (state.status === "home") body = <Home server={server} setError={setError} />;
  else if (state.status === "missing")
    body = (
      <Center>
        <p>
          <a href="/">{t("backHome")}</a>
        </p>
      </Center>
    );
  else if (spectate) body = <Spectate state={state} {...ctx} />;
  else if (!auth.token) body = <Join state={state} {...ctx} />;
  // Just joined: the room's view for this seat is on its way.
  else if (!state.you) body = <p className="text-muted">…</p>;
  else if (state.status === "lobby") body = <Lobby state={state} {...ctx} />;
  // No seat in a running game (waiting to take over an AI seat): the public table, like a spectator.
  else if (state.status === "running" && !state.you.seat) body = <Spectate state={state} {...ctx} />;
  else if (state.status === "over" && state.result) body = <Over state={state} result={state.result} mySeat={state.you?.seat} {...ctx} />;
  else if (state.status === "over")
    body = (
      <Center>
        <p>{state.error || t("statusOver")}</p>
        <p>
          <a href="/">{t("backHome")}</a>
        </p>
      </Center>
    );
  else body = <Game state={state} {...ctx} />;

  const failures: Failure[] = state?.isHost ? state.failures || [] : [];
  return (
    <>
      <Header title={title} mainId="app">
        {code ? <ConnStatus on={conn} /> : null}
      </Header>
      <FailurePrompts
        list={failures}
        onChoose={async (id, choice) => {
          try {
            await api(roomApi("failure"), { id, choice });
          } catch (e: any) {
            setError(e.message);
          }
          void poll();
        }}
      />
      <main id="app" tabIndex={-1} className="mx-auto max-w-[1200px] p-4">
        <MentionProvider value={{ players, showRoles: state?.status === "over" && !!state?.result, onPick: pick, activeId: highlighted, standIns, handovers, exSheriffs, knows }}>
          {fail}
          {body}
        </MentionProvider>
      </main>
    </>
  );
}

interface Ctx {
  state: any;
  setError: (e: string) => void;
  poll: () => Promise<void>;
  reconnect: () => void;
  server: any;
  highlighted: string | null;
  lines: SpeechChunk[];
  /** Seats an AI plays for a person who is away. */
  standIns: Set<string>;
  /** Seats a person took over from an AI, and who plays them. */
  handovers: Map<string, string>;
  /** What this reader has learned about each player. */
  knows: Map<string, Known>;
}

/** Tells screen-reader users what changed since the last snapshot, without moving focus. */
function useAnnouncements(state: any) {
  const seen = useRef<number | null>(null);
  const members = useRef<string[] | null>(null);
  const turn = useRef<string | null>(null);
  useEffect(() => {
    if (!state) return;
    if (state.members && state.status === "lobby") {
      const names: string[] = state.members.map((m: any) => m.name);
      if (members.current) {
        const came = names.filter((n) => !members.current!.includes(n));
        if (came.length) announce(t("joinedNow", { names: came.join(", ") }));
      }
      members.current = names;
    }
    const events: GameEvent[] = state.view ? state.view.events : state.events || [];
    if (seen.current !== null && events.length > seen.current) announce(plainText(events.slice(seen.current).slice(-3).map((e) => e.text).join(" ")));
    seen.current = events.length;
    if (state.turn && state.turn.id !== turn.current) {
      turn.current = state.turn.id;
      announce(t("turnAnnounce", { prompt: turnPrompt(state.turn.request) }), true);
    }
  }, [state]);
}

function Center({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`mx-auto my-15 flex max-w-[420px] flex-col gap-3 ${className}`}>{children}</div>;
}

const gameLang = (state: any) => (state && state.language ? langTag(state.language) : "");

// ---------- start page: join with a code, or create a room ----------

/** Whether sheriff election votes are secret: follow the anonymous-votes setting (its current value shown), or on / off. */
function SheriffAnonField({ id, value, anonymousVotes, onChange }: { id: string; value: string; anonymousVotes: boolean; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{t("rule_anonymousSheriffVotes")}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="follow">
          {t("choice_follow")} ({t(anonymousVotes ? "choice_on" : "choice_off")})
        </option>
        <option value="on">{t("choice_on")}</option>
        <option value="off">{t("choice_off")}</option>
      </select>
    </div>
  );
}

function Home({ server, setError }: { server: any; setError: (e: string) => void }) {
  const canCreate = server && (server.open || createKey);
  const [roomCode, setRoomCode] = useState("");
  const [f, setF] = useState({ name: "", preset: "9", humans: "2", language: getLang(), turn: "300", spectators: true, anonymous: false, sheriff: false, sheriffAnon: "follow" });
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Center>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const c = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
          if (c) location.href = "/r/" + c;
        }}
      >
        <h2 className="panel-title">{t("joinRoomTitle")}</h2>
        <label htmlFor="roomCode">{t("roomCode")}</label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="roomCode"
            className="flex-1"
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby="roomCodeHelp"
            required
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
          />
          <button className="btn-primary" type="submit">
            {t("go")}
          </button>
        </div>
        <p className="text-muted" id="roomCodeHelp">
          {t("roomCodeHelp")}
        </p>
      </form>
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await api("/api/rooms", {
              createKey,
              name: f.name,
              preset: f.preset,
              humanSeats: Number(f.humans),
              language: f.language,
              turnSeconds: Number(f.turn),
              allowSpectators: f.spectators,
              anonymousVotes: f.anonymous,
              sheriff: f.sheriff,
              anonymousSheriffVotes: f.sheriffAnon,
            });
            saveAuth(r.code, { token: r.token, hostKey: r.hostKey });
            location.href = "/r/" + r.code;
          } catch (ex: any) {
            setError(ex.message);
          }
        }}
      >
        <h2 className="panel-title">{t("createRoomTitle")}</h2>
        {canCreate ? (
          <>
            <p className="text-muted">{t("createRoomHelp")}</p>
            <div className="field">
              <label htmlFor="hostName">{t("yourName")}</label>
              <input id="hostName" maxLength={20} autoComplete="nickname" required value={f.name} onChange={(e) => set("name", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="preset">{t("tableSize")}</label>
              <select id="preset" value={f.preset} onChange={(e) => set("preset", e.target.value)}>
                {(server.presets || []).map((p: any) => (
                  <option key={p.key} value={p.key}>
                    {t("presetOption", { name: presetName(p.key, p.name), n: p.players })}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="newHumans">{t("humanSeats")}</label>
              <input id="newHumans" type="number" min={1} max={12} inputMode="numeric" value={f.humans} onChange={(e) => set("humans", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="newLang">{t("gameLanguage")}</label>
              <select id="newLang" value={f.language} onChange={(e) => set("language", e.target.value)}>
                {Object.entries<string>(server.languages || {}).map(([c, n]) => (
                  <option key={c} value={c}>
                    {gameLangName(c, n)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="newTurn">{t("turnSeconds")}</label>
              <input id="newTurn" type="number" min={0} max={3600} inputMode="numeric" value={f.turn} onChange={(e) => set("turn", e.target.value)} />
            </div>
            <div className="field">
              <label>
                <input type="checkbox" id="newSpect" checked={f.spectators} onChange={(e) => set("spectators", e.target.checked)} /> {t("allowSpectators")}
              </label>
            </div>
            <div className="field">
              <label>
                <input type="checkbox" id="newAnon" checked={f.anonymous} onChange={(e) => set("anonymous", e.target.checked)} /> {t("rule_anonymousVotes")}
              </label>
            </div>
            <div className="field">
              <label>
                <input type="checkbox" id="newSheriff" checked={f.sheriff} onChange={(e) => set("sheriff", e.target.checked)} /> {t("rule_sheriff")}
              </label>
            </div>
            {f.sheriff ? <SheriffAnonField id="newSheriffAnon" value={f.sheriffAnon} anonymousVotes={f.anonymous} onChange={(v) => set("sheriffAnon", v)} /> : null}
            <button className="btn-primary" type="submit">
              {t("createRoom")}
            </button>
          </>
        ) : (
          <p className="text-muted">{t("createNeedsKey")}</p>
        )}
      </form>
    </Center>
  );
}

// ---------- room bar, seats and members ----------

/** A thin bar above the game: the room code, and the host's stop button. */
/** While a person is away, an AI plays their seat. This says so, with a way back. */
function AwayPanel({ state, setError, poll }: Ctx) {
  return (
    <section className="panel turn" aria-labelledby="awayTitle">
      <h2 id="awayTitle" className="panel-title">
        <Icon name="ai" className="mr-1.5" />
        {t("aiPlayingForYou")}
      </h2>
      <button
        type="button"
        className="btn-primary"
        onClick={async () => {
          try {
            await api(roomApi("reclaim"), {});
            announce(t("seatTakenBack"));
            void poll();
          } catch (e: any) {
            setError(e.message);
          }
        }}
      >
        {t("takeBackSeat")}
      </button>
    </section>
  );
}

/**
 * Ask for a seat an AI plays (a seat that was always AI, or one whose person left). It changes hands when
 * the round ends, never in the middle of a phase. Someone who has had a seat can't take another.
 */
function TakeOverPanel({ state, setError, poll, reconnect }: Ctx) {
  const [name, setName] = useState("");
  const [seat, setSeat] = useState("");
  if (state.status !== "running" || !state.settings?.seatTakeover) return null;
  const you = state.you;
  const open: { id: string; name: string }[] = state.openSeats || [];
  const seatName = (id: string) => {
    const p = (state.players || []).find((x: any) => x.id === id);
    return p ? `${p.name} (${p.id})` : id;
  };
  const send = async (body: Record<string, unknown>) => {
    try {
      const r = await api(roomApi("takeover"), body);
      if (r.token) {
        auth.token = r.token;
        saveAuth(code, auth);
        // A watcher who asked for a seat now follows the room as that person.
        if (spectate) return location.replace(location.pathname);
        reconnect();
      } else void poll();
      announce(body.cancel ? t("takeoverCancelled") : t("takeoverPending", { seat: seatName(String(body.seat)) }));
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  };
  if (you?.pendingSeat) {
    return (
      <section className="panel" aria-labelledby="takeTitle">
        <h2 id="takeTitle" className="panel-title">
          {t("takeoverPending", { seat: seatName(you.pendingSeat) })}
        </h2>
        <p className="hint">{t("takeoverHint")}</p>
        <button type="button" onClick={() => send({ cancel: true })}>
          {t("takeoverCancel")}
        </button>
      </section>
    );
  }
  if (you && !you.canTakeOver) return you.lostSeat ? <p className="text-muted">{t("seatGivenAway")}</p> : null;
  if (!open.length) return <p className="text-muted">{t("noOpenSeats")}</p>;
  const chosen = open.some((x) => x.id === seat) ? seat : open[0]!.id;
  return (
    <section className="panel" aria-labelledby="takeTitle">
      <h2 id="takeTitle" className="panel-title">
        {t("takeoverTitle")}
      </h2>
      <p className="hint" id="takeHint">
        {t("takeoverHint")}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send({ seat: chosen, ...(you ? {} : { name }) });
        }}
      >
        {you ? null : (
          <div className="field">
            <label htmlFor="takeName">{t("yourName")}</label>
            <input id="takeName" maxLength={20} autoComplete="nickname" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <div className="field">
          <label htmlFor="takeSeat">{t("takeoverSeat")}</label>
          <select id="takeSeat" value={chosen} onChange={(e) => setSeat(e.target.value)} aria-describedby="takeHint">
            {open.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.id}){(state.standIns || []).includes(x.id) ? ` · ${t("aiPlayingFor", { name: x.name })}` : ""}
              </option>
            ))}
          </select>
        </div>
        <button className="btn-primary" type="submit">
          {t("takeoverButton")}
        </button>
      </form>
    </section>
  );
}

function RoomBar({ state, setError, poll }: Ctx) {
  if (!code || !state) return null;
  const canLeave = !spectate && auth.token && state.status === "running" && state.you?.seat && !state.you?.away;
  return (
    <p className="mt-0 mb-3 flex flex-wrap items-center justify-between gap-2.5 text-muted">
      <span>
        {t("roomTitle", { code })}
        {state.spectators ? ` · ${t("watchers", { n: state.spectators })}` : ""}
      </span>
      {canLeave ? (
        <button
          type="button"
          onClick={async () => {
            if (!confirm(t(state.settings?.aiTakeover === false ? "leaveGameConfirmNoAi" : "leaveGameConfirm"))) return;
            try {
              await api(roomApi("leave"), {});
              announce(t(state.settings?.aiTakeover === false ? "leftGame" : "aiPlayingForYou"));
              void poll();
            } catch (e: any) {
              setError(e.message);
            }
          }}
        >
          {t("leaveGame")}
        </button>
      ) : null}
      {state.isHost && state.status === "running" ? (
        <button
          type="button"
          className="btn-danger"
          onClick={async () => {
            if (!confirm(t("stopConfirm"))) return;
            try {
              await api(roomApi("stop"), {});
              announce(t("stopped"));
              void poll();
            } catch (e: any) {
              setError(e.message);
            }
          }}
        >
          {t("stopGame")}
        </button>
      ) : null}
    </p>
  );
}

function SeatOptions({ state, mine }: { state: any; mine: number | null }) {
  const taken = new Map<number, string>((state.members || []).filter((m: any) => m.seat != null).map((m: any) => [m.seat, m.name]));
  return (
    <>
      <option value="">{t("anySeat")}</option>
      {Array.from({ length: state.totalSeats }, (_, k) => k + 1).map((i) => {
        const who = taken.get(i);
        const other = who && mine !== i;
        return (
          <option key={i} value={i} disabled={!!other}>
            {other ? t("seatTaken", { n: i, name: who }) : t("seatNumber", { n: i })}
          </option>
        );
      })}
    </>
  );
}

function MemberList({ state, withKick, setError, poll }: Ctx & { withKick: boolean }) {
  const meId = state.you && state.you.id;
  return (
    <ul className="m-0 p-0">
      {(state.members || []).map((m: any) => (
        <li key={m.id} className="list-none py-1.5">
          {m.name}
          {m.id === meId ? ` · ${t("you")}` : ""} · {m.seat != null ? t("seatNumber", { n: m.seat }) : t("anySeat")} ·{" "}
          <span className={m.connected ? "text-ok" : "text-muted"}>{t(m.connected ? "online" : "offline")}</span>
          {withKick && m.id !== meId ? (
            <button
              type="button"
              className="btn-danger ml-1.5 min-h-[30px] px-2 py-0.5"
              onClick={async () => {
                try {
                  await api(roomApi("kick"), { member: m.id });
                  announce(t("removed"));
                  void poll();
                } catch (e: any) {
                  setError(e.message);
                }
              }}
            >
              {t("kick", { name: m.name })}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Join(props: Ctx) {
  const { state, setError, reconnect } = props;
  const [name, setName] = useState("");
  const [seat, setSeat] = useState("");
  const full = state.members.length >= state.humanSeats || state.status !== "lobby";
  return (
    <Center>
      <div className="panel">
        <h2 className="panel-title">{t("roomTitle", { code })}</h2>
        <p className="text-muted">{t("seats", { total: state.totalSeats, humans: state.humanSeats })}</p>
        {state.members.length ? (
          <>
            <p>{t("joined")}:</p>
            <MemberList {...props} withKick={false} />
          </>
        ) : null}
        {full ? (
          state.status === "running" && state.settings?.seatTakeover ? null : <p className="text-muted">{state.status === "lobby" ? t("roomFull") : t("waiting")}</p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const r = await api(roomApi("join"), { name, seat: seat ? Number(seat) : null });
                auth.token = r.token;
                saveAuth(code, auth);
                setError("");
                reconnect();
              } catch (ex: any) {
                setError(ex.message);
              }
            }}
          >
            <div className="field">
              <label htmlFor="name">{t("yourName")}</label>
              <input id="name" maxLength={20} autoComplete="nickname" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="seatPick">{t("seatChoice")}</label>
              <select id="seatPick" value={seat} onChange={(e) => setSeat(e.target.value)}>
                <SeatOptions state={state} mine={null} />
              </select>
            </div>
            <button className="btn-primary" type="submit">
              {t("joinButton")}
            </button>
          </form>
        )}
        {state.status === "running" ? <TakeOverPanel {...props} /> : null}
        {state.settings && state.settings.allowSpectators ? (
          <p>
            <a href={`${location.pathname}?spectate`}>{t("watchRoom")}</a>
          </p>
        ) : null}
      </div>
      {state.isHost ? <HostPanel {...props} /> : null}
    </Center>
  );
}

function Lobby(props: Ctx) {
  const { state, setError, poll, reconnect, server } = props;
  const invite = inviteUrl(server);
  const resume = `${invite}#token=${auth.token}`;
  return (
    <Center>
      <div className="panel">
        <h2 className="panel-title">{t("roomTitle", { code })}</h2>
        <p>
          {t("you")}: <b>{state.you.name}</b>
        </p>
        <p className="text-muted">{t("seats", { total: state.totalSeats, humans: state.humanSeats })}</p>
        <p className="text-muted">{t("gameLanguageShort", { lang: gameLangName(state.language, state.languages && state.languages[state.language]) })}</p>
        <div className="field">
          <label htmlFor="mySeat">{t("seatChoice")}</label>
          <select
            id="mySeat"
            value={state.you.claimedSeat ?? ""}
            onChange={async (e) => {
              const v = e.target.value;
              try {
                await api(roomApi("seat"), { seat: v ? Number(v) : null });
                setError("");
                announce(t("settingsSaved"));
                void poll();
              } catch (ex: any) {
                setError(ex.message);
              }
            }}
          >
            <SeatOptions state={state} mine={state.you.claimedSeat ?? null} />
          </select>
        </div>
        <p>
          {t("joined")}
          {state.spectators ? ` · ${t("watchers", { n: state.spectators })}` : ""}:
        </p>
        <MemberList {...props} withKick={!!state.isHost} />
        <p className="text-muted">{t("waiting")}</p>
        <h3 className="mt-3.5 mb-1 text-base">{t("inviteLink")}</h3>
        <p className="text-muted">{t("inviteHelp")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="code-link">{invite}</code>
          <button type="button" onClick={() => copyText(invite, t("copied"))}>
            {t("copyInvite")}
          </button>
        </div>
        <h3 className="mt-3.5 mb-1 text-base">{t("resumeLink")}</h3>
        <p className="text-muted">{t("resumeHelp")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => copyText(resume, t("copied"))}>
            {t("copyResume")}
          </button>
        </div>
        <p>
          <button
            type="button"
            onClick={async () => {
              try {
                await api(roomApi("leave"), {});
                delete auth.token;
                saveAuth(code, auth);
                announce(t("leftRoom"));
                reconnect();
              } catch (ex: any) {
                setError(ex.message);
              }
            }}
          >
            {t("leaveRoom")}
          </button>
        </p>
      </div>
      {state.isHost ? <HostPanel {...props} /> : null}
    </Center>
  );
}

// ---------- the host's panel: settings, kick, start, close ----------

/** Pool counts that fit the AI seats: more seats for people take the extra models off the biggest counts. */
function fitPool(pool: { model: string; count: number }[], aiSeats: number) {
  const list = pool.map((e) => ({ model: e.model, count: Math.max(0, Math.trunc(Number(e.count)) || 0) }));
  let extra = list.reduce((a, e) => a + e.count, 0) - aiSeats;
  while (extra-- > 0) list.reduce((a, b) => (b.count > a.count ? b : a)).count--;
  return list;
}

function HostPanel({ state, setError, poll, server }: Ctx) {
  const [draft, setDraft] = useState<any>(null);
  const s = { ...state.settings, ...(draft || {}) };
  const set = (k: string, v: any) => setDraft({ ...s, [k]: v });
  const read = () => ({ language: s.language, playerNames: s.playerNames || "auto", humanSeats: Number(s.humanSeats), turnSeconds: Number(s.turnSeconds || 0), autoStart: !!s.autoStart, allowSpectators: !!s.allowSpectators, anonymousVotes: !!s.anonymousVotes, sheriff: !!s.sheriff, anonymousSheriffVotes: s.anonymousSheriffVotes || "follow", wolfSkipKill: s.wolfSkipKill !== false, wolfSelfKnife: s.wolfSelfKnife !== false, aiTakeover: !!s.aiTakeover, takeoverSeconds: Number(s.takeoverSeconds) || 0, takeoverModel: s.takeoverModel ?? "", seatTakeover: s.seatTakeover !== false, modelPool: s.modelPool ? fitPool(s.modelPool, Math.max(0, (state.totalSeats || 0) - (Number(s.humanSeats) || 0))) : null, personalities: (s.personalities || []).map((x: string) => (x || "").trim()), ...(state.memories ? { memoryWriters: Number(s.memoryWriters) || 0 } : {}) });
  const aiSeats = Math.max(0, (state.totalSeats || 0) - (Number(s.humanSeats) || 0));
  const personalities: string[] = Array.from({ length: aiSeats }, (_, i) => s.personalities?.[i] ?? "");
  // Model pool: every model the room may use, with the host's count (0 if not set).
  const poolModels: string[] = state.poolModels || [];
  const poolList: { model: string; count: number }[] = s.modelPool ? fitPool(poolModels.map((m) => ({ model: m, count: Number(s.modelPool.find((e: any) => e.model === m)?.count) || 0 })), aiSeats) : [];
  const poolUsed = poolList.reduce((a, e) => a + e.count, 0);
  const canStart = state.status === "lobby";
  const invite = inviteUrl(server);
  return (
    <form
      className="panel"
      aria-labelledby="hostTitle"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api(roomApi("settings"), read());
          setDraft(null);
          setError("");
          announce(t("settingsSaved"));
          void poll();
        } catch (ex: any) {
          setError(ex.message);
        }
      }}
    >
      <h2 id="hostTitle" className="panel-title">
        {t("hostSettings")}
      </h2>
      <p className="text-muted">
        {t("hostOnly")}
        {!auth.token && canStart ? " " + t("joinAsHost") : ""}
      </p>
      {!auth.token ? (
        <>
          <h3 className="mt-3.5 mb-1 text-base">{t("inviteLink")}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <code className="code-link">{invite}</code>
            <button type="button" onClick={() => copyText(invite, t("copied"))}>
              {t("copyInvite")}
            </button>
          </div>
        </>
      ) : null}
      <div className="field">
        <label htmlFor="gameLang">{t("gameLanguage")}</label>
        <select id="gameLang" value={s.language} onChange={(e) => set("language", e.target.value)}>
          {Object.entries<string>(state.languages || {}).map(([c, name]) => (
            <option key={c} value={c}>
              {gameLangName(c, name)}
            </option>
          ))}
        </select>
      </div>
      {state.nameChoices ? (
        <div className="field">
          <label htmlFor="setNames">{t("rule_playerNames")}</label>
          <select id="setNames" value={s.playerNames || "auto"} onChange={(e) => set("playerNames", e.target.value)}>
            {state.nameChoices.map((c: string) => (
              <option key={c} value={c}>
                {t("names_" + c)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="setHumans">{t("humanSeats")}</label>
        <input id="setHumans" type="number" min={1} max={state.totalSeats} inputMode="numeric" value={s.humanSeats} onChange={(e) => set("humanSeats", e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="setTurn">{t("turnSeconds")}</label>
        <input id="setTurn" type="number" min={0} max={3600} inputMode="numeric" value={s.turnSeconds || 0} onChange={(e) => set("turnSeconds", e.target.value)} />
      </div>
      <div className="field">
        <label>
          <input type="checkbox" id="setAuto" checked={!!s.autoStart} onChange={(e) => set("autoStart", e.target.checked)} /> {t("autoStart")}
        </label>
      </div>
      <div className="field">
        <label>
          <input type="checkbox" id="setSpect" checked={!!s.allowSpectators} onChange={(e) => set("allowSpectators", e.target.checked)} /> {t("allowSpectators")}
        </label>
      </div>
      <div className="field">
        <label>
          <input type="checkbox" id="setAnon" checked={!!s.anonymousVotes} onChange={(e) => set("anonymousVotes", e.target.checked)} /> {t("rule_anonymousVotes")}
        </label>
      </div>
      <div className="field">
        <label>
          <input type="checkbox" id="setSheriff" checked={!!s.sheriff} onChange={(e) => set("sheriff", e.target.checked)} /> {t("rule_sheriff")}
        </label>
      </div>
      {s.sheriff ? <SheriffAnonField id="setSheriffAnon" value={s.anonymousSheriffVotes || "follow"} anonymousVotes={!!s.anonymousVotes} onChange={(v) => set("anonymousSheriffVotes", v)} /> : null}
      <div className="field">
        <label>
          <input type="checkbox" id="setWolfSkip" checked={s.wolfSkipKill !== false} onChange={(e) => set("wolfSkipKill", e.target.checked)} /> {t("rule_wolfSkipKill")}
        </label>
      </div>
      <div className="field">
        <label>
          <input type="checkbox" id="setWolfKnife" checked={s.wolfSelfKnife !== false} onChange={(e) => set("wolfSelfKnife", e.target.checked)} /> {t("rule_wolfSelfKnife")}
        </label>
      </div>
      <fieldset className="field">
        <legend className="sr-only">{t("rule_aiTakeover")}</legend>
        <label>
          <input type="checkbox" id="setTakeover" checked={!!s.aiTakeover} onChange={(e) => set("aiTakeover", e.target.checked)} aria-describedby="takeoverHint" /> {t("rule_aiTakeover")}
        </label>
        <p className="hint" id="takeoverHint">
          {t("takeoverHelp")}
        </p>
        {s.aiTakeover ? (
          <>
            <label htmlFor="setTakeoverSec">{t("takeoverSeconds")}</label>
            <input id="setTakeoverSec" type="number" min={0} max={600} inputMode="numeric" value={s.takeoverSeconds ?? 60} onChange={(e) => set("takeoverSeconds", e.target.value)} />
            <label htmlFor="setTakeoverModel">{t("takeoverModel")}</label>
            <select id="setTakeoverModel" value={s.takeoverModel ?? ""} onChange={(e) => set("takeoverModel", e.target.value)}>
              <option value="">{t("takeoverModelDefault")}</option>
              {(state.takeoverModels || []).map((m: string) => (
                <option key={m} value={m}>
                  {m === "bot" ? t("takeoverBot") : m}
                </option>
              ))}
            </select>
          </>
        ) : null}
      </fieldset>
      <div className="field">
        <label>
          <input type="checkbox" id="setSeatTakeover" checked={s.seatTakeover !== false} onChange={(e) => set("seatTakeover", e.target.checked)} aria-describedby="seatTakeoverHint" /> {t("rule_seatTakeover")}
        </label>
        <p className="hint" id="seatTakeoverHint">
          {t("seatTakeoverHelp")}
        </p>
      </div>
      {poolModels.length && aiSeats > 0 ? (
        <fieldset className="field" aria-describedby="setPoolHint">
          <legend>{t("roomPool")}</legend>
          <label>
            <input
              type="checkbox"
              id="setPoolOn"
              checked={!!s.modelPool}
              aria-controls="setPoolList"
              onChange={(e) => set("modelPool", e.target.checked ? poolModels.map((m, i) => ({ model: m, count: i === 0 ? aiSeats : 0 })) : null)}
            />{" "}
            {t("roomPoolOn")}
          </label>
          <p className="hint" id="setPoolHint">
            {s.modelPool ? t("roomPoolHelp") : t("roomPoolOff")}
          </p>
          {s.modelPool ? (
            <div id="setPoolList">
              {poolList.map((e, i) => (
                <div key={e.model} className="flex flex-wrap items-center justify-between gap-2 py-1">
                  <span title={e.model}>{e.model === "bot" ? t("takeoverBot") : shortModel(e.model)}</span>
                  <Stepper
                    id={`setPool${i}`}
                    label={e.model === "bot" ? t("takeoverBot") : shortModel(e.model)}
                    value={e.count}
                    min={0}
                    max={Math.max(0, aiSeats - (poolUsed - e.count))}
                    describedBy="setPoolStatus"
                    onChange={(n) => set("modelPool", poolList.map((x) => (x.model === e.model ? { ...x, count: n } : x)))}
                  />
                </div>
              ))}
              <p id="setPoolStatus" className={poolUsed > 0 ? "hint" : "hint error"} aria-live="polite">
                {t("roomPoolStatus", { used: poolUsed, seats: aiSeats })}
              </p>
            </div>
          ) : null}
        </fieldset>
      ) : null}
      {state.memories ? (
        <div className="field">
          <label htmlFor="setWriters">{t("memoryWriters")}</label>
          <select id="setWriters" value={Number(s.memoryWriters) > aiSeats ? "999" : String(s.memoryWriters ?? 0)} onChange={(e) => set("memoryWriters", e.target.value)} aria-describedby="setWritersHint">
            <option value="0">{t("writersNone")}</option>
            {Array.from({ length: aiSeats }, (_, i) => (
              <option key={i + 1} value={String(i + 1)}>
                {i === 0 ? t("writersMvp") : t("writersN", { n: i + 1, m: i })}
              </option>
            ))}
            <option value="999">{t("writersAll")}</option>
          </select>
          <p className="hint" id="setWritersHint">
            {t("memoryWritersHelp")}
          </p>
        </div>
      ) : null}
      {aiSeats > 0 ? (
        <fieldset className="field" aria-describedby="setPersonalitiesHint">
          <legend>{t("personalitiesLegend")}</legend>
          <p className="hint" id="setPersonalitiesHint">
            {t("personalitiesHelp")}
          </p>
          {personalities.map((v, i) => (
            <PersonalityPicker
              key={i}
              id={`setPersonality${i}`}
              n={i + 1}
              value={v}
              presets={state.personalityPresets || []}
              onChange={(x) => {
                const next = [...(s.personalities || [])];
                next[i] = x;
                set("personalities", next);
              }}
            />
          ))}
        </fieldset>
      ) : null}
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <button type="submit">{t("saveSettings")}</button>
        <button
          type="button"
          className="btn-primary"
          aria-describedby="startHint"
          onClick={async () => {
            try {
              if (draft) {
                await api(roomApi("settings"), read());
                setDraft(null);
              }
              await api(roomApi("start"), {});
              setError("");
              announce(t("gameStarted"));
              void poll();
            } catch (ex: any) {
              setError(ex.message);
            }
          }}
        >
          {t("start")}
        </button>
        <button
          type="button"
          className="btn-danger"
          onClick={async () => {
            if (!confirm(t("closeConfirm"))) return;
            try {
              await api(roomApi("stop"), {});
              void poll();
            } catch (ex: any) {
              setError(ex.message);
            }
          }}
        >
          {t("closeRoom")}
        </button>
      </div>
      <p className="text-muted" id="startHint">
        {t("startNowHelp")}
      </p>
    </form>
  );
}

// ---------- the game ----------

/** Say tokens left in the current conversation, beside a player, when this viewer may see them. */
function TokensBadge({ st, id }: { st: any; id: string }) {
  if (!st || st.left[id] === undefined) return null;
  return (
    <>
      {" "}
      <TokensPill st={st} id={id} />
    </>
  );
}

/** The player's own say tokens, always in view during a conversation with a token limit. */
function MySayTokens({ st, id }: { st: any; id: string }) {
  if (!st || st.left[id] === undefined) return null;
  const n = st.left[id];
  const c = st.next?.[id] ?? 1;
  return (
    <p className={`mb-1 font-bold ${n < c ? "text-wolf" : ""}`} title={t("sayTokensTip")}>
      {t(st.channel === "wolves" ? "mySayTokensWolves" : "mySayTokens", { n, max: st.max, c })}
    </p>
  );
}

/** The icon a known role (or a known wolf) shows in the table. */
const knownRole = (k: Known | undefined) => k?.role ?? (k?.team === "wolves" ? "werewolf" : null);

/** In the table: a known role or side in words, and what a check found. */
function KnownTag({ k }: { k: Known | undefined }) {
  if (!k) return null;
  return (
    <>
      {k.role ? <span className="text-muted"> · {roleName(k.role)}</span> : k.team ? <span className="text-muted"> · {t("knownSide", { team: teamName(k.team) })}</span> : null}
      <KnownMarks k={k} />
    </>
  );
}

function SeatItem({ id, highlighted, className = "", children }: { id: string; highlighted: string | null; className?: string; children: React.ReactNode }) {
  const on = highlighted === id;
  return (
    <li data-seat={id} className={`list-none px-1 py-1.5 ${className} ${on ? "hl" : ""}`} aria-current={on ? "true" : undefined}>
      {children}
    </li>
  );
}

const playerName = (view: any, id: string) => {
  const p = view?.players.find((x: any) => x.id === id);
  return p ? `${p.name} (${p.id})` : id;
};

function Game(props: Ctx) {
  const { state, highlighted, lines, standIns, handovers, knows } = props;
  const v = state.view;
  const me = v.me;
  const order = speakOrderOf(v.events);
  const exSheriffs = exSheriffsOf(v.events);
  const causes = deathsNow(v.events);
  const [notes, setNotes] = useState<string | null>(null);
  const notesValue = notes ?? state.notes ?? "";
  const offline = new Set((state.members || []).filter((m: any) => !m.connected && m.seatId).map((m: any) => m.seatId));
  const others = useMemo(() => v.players.filter((p: any) => p.id !== me.id), [v.players, me.id]);
  const gl = gameLang(state);
  return (
    <>
      <RoomBar {...props} />
      <div className="grid gap-3.5 md:grid-cols-[280px_1fr]">
        <div className="flex flex-col gap-3.5">
          <div className="panel">
            <h2 className="panel-title">{t("role")}</h2>
            <p>
              <b>
                {me.name} ({me.id})
              </b>
            </p>
            <p>
              {roleName(me.role)} · {t("team")}: {teamName(me.team)}
            </p>
            <p className="hint">{roleDesc(me.role)}</p>
            {v.teammates.length ? (
              <p>
                {t("teammates")}: {v.teammates.map((id: string) => playerName(v, id)).join(", ")}
              </p>
            ) : null}
            {v.private?.lover ? (
              <p>
                <Icon name="term-lovers" className="mr-1.5 text-wolf" />
                {t("yourPartner", { name: playerName(v, v.private.lover.partner) })} ({roleName(v.private.lover.partnerRole)})
              </p>
            ) : null}
          </div>
          <div className="panel table-panel">
            <h2 id="tableTitle" className="panel-title">{t("table")}</h2>
            <div className="table-fill" style={{ "--rows": v.players.length } as React.CSSProperties}>
            <ul className="players-list -mx-1.5 my-0 p-1.5" tabIndex={0} aria-labelledby="tableTitle">
              {v.players.map((p: any) => (
                <SeatItem key={p.id} id={p.id} highlighted={highlighted} className={`${p.alive ? "" : "dead"} ${p.id === me.id ? "text-accent" : ""}`}>
                  <OrderTag so={order} id={p.id} speaking={lines.find((l: SpeechChunk) => !l.done && l.channel === "public")?.actor ?? null} />
                  <MarkWithCross id={p.id} role={knownRole(knows.get(p.id))} dead={!p.alive && (causes.get(p.id) ?? true)} />
                  {p.name} ({p.id}){p.id === me.id ? ` · ${t("you")}` : ""}
                  <KnownTag k={knows.get(p.id)} />
                  <SheriffMark id={p.id} sheriff={!!p.sheriff} ex={exSheriffs} />
                  {standIns.has(p.id) ? <StandInTag name={p.name} /> : handovers.has(p.id) && p.id !== me.id ? <HandoverTag by={handovers.get(p.id)!} /> : null}
                  {p.id !== me.id && offline.has(p.id) ? (
                    <>
                      {" · "}
                      <span className="text-muted">{t("offline")}</span>
                    </>
                  ) : null}
                  {p.alive ? "" : ` · ${t("dead")}`}
                  {p.revealed ? ` · ${p.revealed}` : ""}
                  {p.alive && !p.canVote ? ` · ${t("cannotVote")}` : ""}
                  <TokensBadge st={v.sayTokens} id={p.id} />
                </SeatItem>
              ))}
            </ul>
            </div>
          </div>
          <div className="panel">
            <h2 className="panel-title">
              <label htmlFor="notes">{t("notes")}</label>
            </h2>
            <MentionTextarea id="notes" className="min-h-30 w-full" value={notesValue} onChange={setNotes} players={others} announce={announce} />
          </div>
        </div>
        <div className="flex flex-col gap-3.5">
          {state.you?.away ? <AwayPanel {...props} /> : null}
          <Turn {...props} notes={notesValue} others={others} />
          <section className="panel" aria-labelledby="logTitle">
            <h2 id="logTitle" className="panel-title">
              {t("log")}
            </h2>
            <LogBox lang={gl} count={v.events.length} live={lines.length ? <StreamLines lines={lines} lang={gl} /> : null}>
              {v.events.map((e: GameEvent, _i: number, all: GameEvent[]) => (
                <EventLine key={e.seq} e={e} players={v.players} meId={me.id} dead={deadOf(all).get(e.seq)} order={speechOrderOf(all).get(e.seq)} />
              ))}
            </LogBox>
          </section>
        </div>
      </div>
    </>
  );
}

function Timer({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(Date.now());
  const warned = useRef<Record<number, boolean>>({});
  useEffect(() => {
    warned.current = {};
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const s = Math.max(0, Math.round((deadline - now) / 1000));
  useEffect(() => {
    // Spoken warnings at a few points instead of a ticking live region.
    for (const mark of [60, 15])
      if (s <= mark && s > mark - 3 && !warned.current[mark]) {
        warned.current[mark] = true;
        announce(t("secondsLeft", { s }));
      }
  }, [s]);
  return (
    <span className="font-normal normal-case tracking-normal text-muted" aria-hidden="true">
      {t("timeLeft", { s })}
    </span>
  );
}

function Turn({ state, setError, poll, notes, others }: Ctx & { notes: string; others: Player[] }) {
  const turn = state.turn;
  const [speech, setSpeech] = useState("");
  const [long, setLong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const turnId = turn?.id ?? null;
  useEffect(() => {
    setSpeech("");
    setLong(false);
    setPicked([]);
  }, [turnId]);
  const myTokens = <MySayTokens st={state.view.sayTokens} id={state.view.me.id} />;
  if (!turn)
    return (
      <div className="panel">
        {myTokens}
        <p className="text-muted">{state.view.me.alive ? t("waitTurn") : t("dead")}</p>
      </div>
    );
  const r = turn.request;
  const act = async (decision: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api(roomApi("act"), { turnId: turn.id, decision: { notes, ...decision } });
      setError("");
      setSpeech("");
      void poll();
    } catch (e: any) {
      setError(e.message);
    }
    setBusy(false);
  };
  const choices = "mt-2 flex flex-wrap gap-2";
  let body: React.ReactNode;
  if (["speak", "last_words", "wolf_chat"].includes(r.kind)) {
    body = (
      <>
        {r.maxChars ? <p className="text-muted">{t("speechLimit", { n: r.maxChars })}</p> : null}
        {r.speechCost != null && r.tokensLeft != null ? <p>{t("speechCostLine", { c: r.speechCost, n: r.tokensLeft })}</p> : null}
        <MentionTextarea
          id="speech"
          className="min-h-20 w-full"
          aria-labelledby="turnPrompt"
          placeholder={t("speechPlaceholder")}
          value={speech}
          onChange={setSpeech}
          players={others}
          announce={announce}
        />
        <TermPicker
          id="speechTerm"
          onPick={(token) => {
            setSpeech((s) => (s && !/\s$/.test(s) ? s + " " : s) + token + " ");
            document.getElementById("speech")?.focus();
          }}
        />
        {r.longSpeechCost ? (
          <div className="field-inline">
            <input type="checkbox" id="longSpeech" checked={long} onChange={(e) => setLong(e.target.checked)} />
            <label htmlFor="longSpeech">{t("longSpeech", { n: r.longSpeechCost, chars: r.maxChars * 2 })}</label>
          </div>
        ) : null}
        <div className={choices}>
          <button className="btn-primary" disabled={busy} onClick={() => act(long ? { speech, long_speech: true } : { speech })}>
            {t("send")}
          </button>
          {r.canPass ? (
            <button disabled={busy} aria-describedby="passHelp" onClick={() => act({ pass: true, speech: "" })}>
              {t("passSpeech")}
            </button>
          ) : null}
        </div>
        {r.canPass ? (
          <p id="passHelp" className="text-muted">
            {t("passHelp")}
          </p>
        ) : null}
      </>
    );
  } else if (r.kind === "raise_hand") {
    body = (
      <>
        <p>
          {t("raiseHandHelp")}
          {r.tokensLeft != null ? " " + t("tokensLeft", { n: r.tokensLeft, c: r.speechCost ?? 1 }) : ""}
          {r.interruptCost ? " " + t("interruptHelp", { n: r.interruptCost }) : r.canInterrupt ? " " + t("interruptFreeHelp") : ""}
        </p>
        <div className={choices}>
          <button className="btn-primary" disabled={busy} onClick={() => act({ raise_hand: true })}>
            {t("raiseHand")}
          </button>
          {r.canInterrupt || r.interruptCost ? (
            <button disabled={busy} onClick={() => act({ raise_hand: true, interrupt: true })}>
              {t("interrupt")}
            </button>
          ) : null}
          <button disabled={busy} onClick={() => act({ raise_hand: false })}>
            {t("passTurn")}
          </button>
        </div>
      </>
    );
  } else if (r.kind === "interrupt") {
    body = (
      <>
        <p>{r.interruptCost ? t("interruptNowHelp", { n: r.interruptCost, left: r.tokensLeft }) : t("interruptNowFreeHelp")}</p>
        <div className={choices}>
          <button disabled={busy} onClick={() => act({ interrupt: true })}>
            {t("interrupt")}
          </button>
          <button className="btn-primary" disabled={busy} onClick={() => act({ interrupt: false })}>
            {t("letContinue")}
          </button>
        </div>
      </>
    );
  } else if (r.kind === "sheriff_run" || r.kind === "sheriff_withdraw" || r.kind === "sheriff_order" || r.kind === "wolf_self_destruct") {
    const pairs: [string, Record<string, unknown>][] =
      r.kind === "wolf_self_destruct"
        ? [["waitDontDestruct", { destruct: false }], ["selfDestruct", { destruct: true }]]
        : r.kind === "sheriff_run"
        ? [["runForSheriff", { run: true }], ["dontRun", { run: false }]]
        : r.kind === "sheriff_withdraw"
          ? [["stayInRace", { withdraw: false }], ["withdrawRace", { withdraw: true }]]
          : [["clockwise", { direction: "clockwise" }], ["counterclockwise", { direction: "counterclockwise" }]];
    body = (
      <div className={choices}>
        {pairs.map(([label, d], i) => (
          <button key={label} className={i === 0 ? "btn-primary" : ""} disabled={busy} onClick={() => act(d)}>
            {t(label)}
          </button>
        ))}
      </div>
    );
  } else if (r.kind === "cupid_link") {
    // Cupid picks two different players: toggle buttons, then confirm.
    const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 2 ? [...p, id] : p));
    body = (
      <>
        <p aria-live="polite">{t("pickTwo", { n: picked.length })}</p>
        <div className={choices}>
          {r.options.map((id: string) => (
            <button key={id} aria-pressed={picked.includes(id)} className={picked.includes(id) ? "btn-primary" : ""} disabled={busy} onClick={() => toggle(id)}>
              {playerName(state.view, id)}
            </button>
          ))}
        </div>
        <div className={choices}>
          <button className="btn-primary" disabled={busy || picked.length !== 2} onClick={() => act({ target: picked[0], second_target: picked[1] })}>
            {t("linkLovers")}
          </button>
        </div>
      </>
    );
  } else if (r.kind === "witch_act") {
    const w = r.witch;
    body = (
      <>
        <p>{w.victim ? t("victimTonight", { name: playerName(state.view, w.victim) }) : t("victimUnknown")}</p>
        <div className={choices}>
          {w.canSave ? (
            <button disabled={busy} onClick={() => act({ action: "save" })}>
              {t("save")}
            </button>
          ) : null}
          {w.canPoison
            ? r.options.map((id: string) => (
                <button key={id} disabled={busy} onClick={() => act({ action: "poison", target: id })}>
                  {t("poison")} {playerName(state.view, id)}
                </button>
              ))
            : null}
          <button disabled={busy} onClick={() => act({ action: "none" })}>
            {t("doNothing")}
          </button>
        </div>
      </>
    );
  } else if (r.kind === "white_wolf_explode") {
    // Self-destruct taking one player, self-destruct alone, or wait.
    body = (
      <>
        <p>{t("explodeTakeHint")}</p>
        <div className={choices}>
          {r.options.map((id: string) => (
            <button key={id} disabled={busy} onClick={() => act({ destruct: true, target: id })}>
              {playerName(state.view, id)}
            </button>
          ))}
        </div>
        <div className={choices}>
          <button disabled={busy} onClick={() => act({ destruct: true, target: "none" })}>
            {t("explodeAlone")}
          </button>
          <button disabled={busy} onClick={() => act({ destruct: false, target: "none" })}>
            {t("noExplode")}
          </button>
        </div>
      </>
    );
  } else {
    const noneLabel: Record<string, string> = {
      sheriff_pass: "tearBadge",
      wolf_kill: "noKill",
      hunter_shoot: "shootNoOne",
      wolf_king_shoot: "shootNoOne",
      knight_duel: "noDuel",
    };
    body = (
      <div className={choices}>
        {r.options.map((id: string) => (
          <button key={id} disabled={busy} onClick={() => act({ target: id })}>
            {playerName(state.view, id)}
            {r.kind === "wolf_kill" && (id === state.view.me.id || state.view.teammates?.includes(id)) ? ` (${t("wolfMate")})` : ""}
          </button>
        ))}
        {r.allowNone ? (
          <button disabled={busy} onClick={() => act({ target: "none" })}>
            {t(noneLabel[r.kind] ?? "none")}
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <section className="panel border-accent" aria-labelledby="turnTitle">
      <h2 id="turnTitle" className="panel-title">
        {t("yourTurn")} {turn.deadline ? <Timer deadline={turn.deadline} /> : null}
      </h2>
      {myTokens}
      <p id="turnPrompt">{turnPrompt(r)}</p>
      {body}
    </section>
  );
}

// ---------- the end, and spectating ----------

function Over(props: Ctx & { result: any; mySeat: string | null }) {
  const { state, result, mySeat, highlighted } = props;
  const team = result.players.find((p: any) => p.id === mySeat)?.team;
  const mine = result.events.filter(
    (e: GameEvent) =>
      e.visibility.kind === "public" ||
      (mySeat && e.visibility.kind === "players" && e.visibility.ids.includes(mySeat)) ||
      (mySeat && e.visibility.kind === "team" && team === e.visibility.team),
  );
  useEffect(() => {
    try {
      localStorage.setItem("werewolf.lastResult", JSON.stringify(result));
    } catch {}
  }, [result]);
  return (
    <>
      <RoomBar {...props} />
      <div className="grid gap-3.5 md:grid-cols-[280px_1fr]">
        <div className="flex flex-col gap-3.5">
          <div className="panel">
            <h2 className="panel-title">{t("gameOver")}</h2>
            <p>
              <b>{t("winner", { w: t(result.winner) })}</b>
            </p>
            <p>
              <a href="/viewer" target="_blank">
                {t("replay")}
              </a>
            </p>
          </div>
          <div className="panel">
            <h2 id="rolesTitle" className="panel-title">{t("roles")}</h2>
            <ul className="players-list -mx-1.5 my-0 p-1.5" tabIndex={0} aria-labelledby="rolesTitle">
              {result.players.map((p: any) => (
                <SeatItem key={p.id} id={p.id} highlighted={highlighted} className={`${p.alive ? "" : "dead"} ${p.id === mySeat ? "text-accent" : ""}`}>
                  <PlayerMark id={p.id} role={p.role} />
                  {p.name} ({p.id}): <b>{roleName(p.role)}</b> <span className="text-muted" title={p.agent}>{shortModel(p.agent)}</span>
                </SeatItem>
              ))}
            </ul>
          </div>
        </div>
        <section className="panel" aria-labelledby="logTitle">
          <h2 id="logTitle" className="panel-title">
            {t("log")}
          </h2>
          <LogBox lang={gameLang(state)} count={mine.length}>
            {mine.map((e: GameEvent) => (
              <EventLine key={e.seq} e={e} players={result.players} meId={mySeat} dead={deadOf(result.events).get(e.seq)} order={speechOrderOf(result.events).get(e.seq)} />
            ))}
          </LogBox>
        </section>
      </div>
    </>
  );
}

function Spectate(props: Ctx) {
  const { state, highlighted, lines, standIns, handovers, knows } = props;
  if (state.result) return <Over {...props} result={state.result} mySeat={null} />;
  const gl = gameLang(state);
  const events: GameEvent[] = state.events || [];
  const order = speakOrderOf(events);
  const sheriff = sheriffOf(events);
  const exSheriffs = exSheriffsOf(events);
  const causes = deathsNow(events);
  return (
    <>
      <RoomBar {...props} />
      <p className="text-muted">{state.you ? t("noSeatWatching") : t("spectating")}</p>
      <div className="mb-3.5 empty:hidden">
        <TakeOverPanel {...props} />
      </div>
      <div className="grid gap-3.5 md:grid-cols-[280px_1fr]">
        <div className="panel table-panel">
          <h2 id="tableTitle" className="panel-title">{t("table")}</h2>
          <div className="table-fill" style={{ "--rows": (state.players || []).length } as React.CSSProperties}>
          <ul className="players-list -mx-1.5 my-0 p-1.5" tabIndex={0} aria-labelledby="tableTitle">
            {(state.players || []).map((p: any) => (
              <SeatItem key={p.id} id={p.id} highlighted={highlighted} className={p.alive ? "" : "dead"}>
                <OrderTag so={order} id={p.id} speaking={lines.find((l: SpeechChunk) => !l.done && l.channel === "public")?.actor ?? null} />
                <MarkWithCross id={p.id} role={knownRole(knows.get(p.id))} dead={!p.alive && (causes.get(p.id) ?? true)} />
                {p.name} ({p.id})
                <KnownTag k={knows.get(p.id)} />
                <SheriffMark id={p.id} sheriff={sheriff} ex={exSheriffs} />
                {p.alive ? "" : ` · ${t("dead")}`}
                {standIns.has(p.id) ? <StandInTag name={p.name} /> : handovers.has(p.id) ? <HandoverTag by={handovers.get(p.id)!} /> : null}
                <TokensBadge st={state.sayTokens} id={p.id} />
              </SeatItem>
            ))}
          </ul>
          </div>
        </div>
        <section className="panel" aria-labelledby="logTitle">
          <h2 id="logTitle" className="panel-title">
            {t("log")}
          </h2>
          <LogBox lang={gl} count={events.length} live={lines.length ? <StreamLines lines={lines} lang={gl} /> : null}>
            {events.map((e, _i, all) => (
              <EventLine key={e.seq} e={e} players={state.players} dead={deadOf(all).get(e.seq)} order={speechOrderOf(all).get(e.seq)} />
            ))}
          </LogBox>
        </section>
      </div>
    </>
  );
}

// With the dev server (--dev), edits re-render in place and keep the page's state (React Fast Refresh).
const root = document.getElementById("root")!;
if (import.meta.hot) (import.meta.hot.data.root ??= createRoot(root)).render(<App />);
else createRoot(root).render(<App />);
