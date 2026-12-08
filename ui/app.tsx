// The admin app: providers and keys, game setup, the games running, replays and memories.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Header, Icon, MAX_PERSONALITY_CHARS, PersonalityPicker, ROLE_ICONS, Stepper } from "./components/common.tsx";
import type { IconName } from "./lib/icons.ts";
import { announce, copyText } from "./lib/a11y.ts";
import { formatUsd } from "../src/providers/pricing.ts";
import { formatDate, gameLangName, presetName, presetRoles, roleDesc, roleName, t, teamName, useLang } from "./lib/i18n.ts";

const ADMIN = "werewolf.admin." + location.host;
const SETUP = "werewolf.setup";

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function makeApi(key: string | null) {
  return async function api<T = any>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", "x-admin-key": key || "" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || res.statusText, res.status);
    return data as T;
  };
}
type Api = ReturnType<typeof makeApi>;

const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

/** A game's API cost from a room or replay summary: "$0.12", "+ N tokens with no known price", or a dash. */
function costCell(c: { usd: number; unpricedTokens: number } | null | undefined): string {
  if (!c || (!c.usd && !c.unpricedTokens)) return "—";
  if (!c.usd) return t("costUnknown");
  return formatUsd(c.usd) + (c.unpricedTokens ? " " + t("costUnpriced", { n: c.unpricedTokens.toLocaleString() }) : "");
}

// Secrets arrive in the link (?admin=). Keep the key in this browser and take it out of the address bar.
function initialKey(): string | null {
  const urlKey = new URLSearchParams(location.search).get("admin");
  if (urlKey) {
    localStorage.setItem(ADMIN, urlKey);
    history.replaceState(null, "", location.pathname + location.hash);
  }
  return localStorage.getItem(ADMIN);
}

interface ModelGroup {
  provider: string;
  models: { id: string; displayName?: string; capabilities?: { fastMode?: boolean } }[];
  error?: string;
}

function App() {
  useLang();
  const [adminKey, setAdminKey] = useState(initialKey);
  const api = useMemo(() => makeApi(adminKey), [adminKey]);
  const [opts, setOpts] = useState<any>(null);
  const [models, setModels] = useState<ModelGroup[]>([]);
  const [loginError, setLoginError] = useState("");
  const [needLogin, setNeedLogin] = useState(false);

  useEffect(() => {
    if (!adminKey) return setNeedLogin(true);
    let gone = false;
    (async () => {
      try {
        const o = await api("/api/admin/options");
        const m = await api<ModelGroup[]>("/api/admin/models");
        if (gone) return;
        setOpts(o);
        setModels(m);
        setNeedLogin(false);
      } catch (e: any) {
        if (gone) return;
        setLoginError(e.status === 403 ? t("adminBad") : e.message);
        setNeedLogin(true);
      }
    })();
    return () => {
      gone = true;
    };
  }, [adminKey, api]);

  const refreshOptions = useCallback(async () => setOpts(await api("/api/admin/options")), [api]);

  return (
    <>
      <Header title={t("title")}>
        {opts ? (
          <nav aria-label={t("navLabel")}>
            <ul className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1 p-0">
              {(
                [
                  ["providers", "navProviders"],
                  ["setup", "navSetup"],
                  ["game", "navGame"],
                  ["replays", "navReplays"],
                  ["memories", "navMemories"],
                ] as const
              ).map(([id, key]) => (
                <li key={id}>
                  <a className="inline-block px-0.5 py-1.5" href={`#${id}`}>
                    {t(key)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </Header>
      <main id="main" tabIndex={-1} className="mx-auto flex max-w-[1000px] flex-col gap-4.5 p-4">
        {needLogin && !opts ? (
          <Login
            error={loginError}
            onKey={(k) => {
              localStorage.setItem(ADMIN, k);
              setLoginError("");
              setAdminKey(k);
            }}
          />
        ) : null}
        {opts ? (
          <>
            <Providers api={api} opts={opts} refresh={refreshOptions} onModels={setModels} />
            <Setup api={api} opts={opts} models={models} />
            <CurrentGame api={api} />
            <Replays api={api} />
            <Memories api={api} opts={opts} />
          </>
        ) : null}
      </main>
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="panel" id={id} aria-labelledby={`${id}Title`} tabIndex={-1}>
      <h2 id={`${id}Title`} className="mb-2 text-lg">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Login({ error, onKey }: { error: string; onKey: (k: string) => void }) {
  const [v, setV] = useState("");
  useEffect(() => void focusSoon("adminInput"), []);
  return (
    <Section id="login" title={t("adminTitle")}>
      <p className="hint" id="loginHelp">
        {t("adminHelp")}
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          let key = v.trim();
          try {
            key = new URL(key).searchParams.get("admin") || key;
          } catch {}
          onKey(key);
        }}
      >
        <div className="field min-w-[220px] flex-1">
          <label htmlFor="adminInput">{t("adminKey")}</label>
          <input id="adminInput" autoComplete="off" required aria-describedby="loginHelp loginError" value={v} onChange={(e) => setV(e.target.value)} />
        </div>
        <button className="btn-primary" type="submit">
          {t("adminGo")}
        </button>
      </form>
      <p id="loginError" className="error" role="alert">
        {error}
      </p>
    </Section>
  );
}

// ---------- providers ----------

function keyText(p: any) {
  if (p.key === "ui") return t("keyFromUi");
  if (p.key === "env") return t("keyFromEnv", { env: p.apiKeyEnv || "" });
  if (p.key === "not-needed") return t("keyNotNeeded");
  return t("keyNone");
}

function Providers({ api, opts, refresh, onModels }: { api: Api; opts: any; refresh: () => Promise<void>; onModels: (m: ModelGroup[]) => void }) {
  const [finding, setFinding] = useState(false);
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState<ModelGroup[]>([]);
  const findModels = async () => {
    setFinding(true);
    setStatus(t("findingModels"));
    try {
      const m = await api<ModelGroup[]>("/api/admin/models", {});
      setStatus(t("modelsFound", { n: m.reduce((a, g) => a + g.models.length, 0) }));
      setErrors(m.filter((g) => g.error));
      await refresh();
      onModels(m);
    } catch (e: any) {
      setStatus(e.message);
    }
    setFinding(false);
  };
  return (
    <Section id="providers" title={t("providersTitle")}>
      <p className="hint">{t("providersHelp")}</p>
      {opts.providers.map((p: any) => (
        <ProviderCard key={p.name} p={p} api={api} refresh={refresh} />
      ))}
      <AddProvider api={api} refresh={refresh} />
      <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
        <button className="btn-primary" id="findModels" type="button" disabled={finding} aria-busy={finding || undefined} onClick={findModels}>
          {t("findModels")}
        </button>
        <span role="status" className="text-muted">
          {status}
        </span>
      </div>
      <ul className="error my-1.5 pl-5">
        {errors.map((m) => (
          <li key={m.provider}>{t("modelsError", { provider: m.provider, error: m.error })}</li>
        ))}
      </ul>
    </Section>
  );
}

function ProviderCard({ p, api, refresh }: { p: any; api: Api; refresh: () => Promise<void> }) {
  const id = "pk-" + p.name;
  const [key, setKey] = useState("");
  const [remember, setRemember] = useState(!!p.remembered);
  useEffect(() => setRemember(!!p.remembered), [p.remembered]);
  const act = async (body: any, done: string, focus?: string) => {
    try {
      await api("/api/admin/provider", { name: p.name, ...body });
      await refresh();
      announce(done);
      if (focus) focusSoon(focus);
    } catch (e: any) {
      announce(e.message, true);
    }
  };
  return (
    <div className="mb-2.5 rounded-lg border border-line px-3.5 py-2.5" role="group" aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="mb-1 text-[1.05rem]">
        {p.name}
      </h3>
      <p className="hint">
        {t("address")}: {p.baseURL}
      </p>
      <p className="my-1.5" id={`${id}-status`}>
        <span className={p.key === "none" ? "" : "text-ok"}>{keyText(p)}</span>
        {p.models ? (
          <>
            {" · "}
            {p.models.error ? <span className="error">{p.models.error}</span> : t("modelsCount", { n: p.models.count })}
          </>
        ) : null}
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const body: any = { remember };
          if (key.trim()) body.apiKey = key;
          await act(body, t("keySaved", { name: p.name }));
          setKey("");
        }}
      >
        <div className="field min-w-[220px] flex-1">
          <label htmlFor={id}>{t("apiKeyFor", { name: p.name })}</label>
          <input id={id} type="password" autoComplete="off" spellCheck={false} aria-describedby={`${id}-status`} value={key} onChange={(e) => setKey(e.target.value)} />
        </div>
        <div className="field-inline">
          <input type="checkbox" id={`${id}-rem`} checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <label htmlFor={`${id}-rem`}>{t("remember")}</label>
        </div>
        <button type="submit">{t("saveKey")}</button>
        {p.key === "ui" ? (
          <button type="button" onClick={() => act({ apiKey: "" }, t("keyCleared", { name: p.name }), id)}>
            {t("clearKey")}
          </button>
        ) : null}
        {p.custom ? (
          <button type="button" className="btn-danger" onClick={() => act({ remove: true }, t("providerRemoved", { name: p.name }), "findModels")}>
            {t("removeProvider")}
          </button>
        ) : null}
      </form>
      <Prices p={p} save={(prices) => act({ prices }, t("pricesSaved", { name: p.name }))} />
    </div>
  );
}

type PriceRow = { model: string; input: string; output: string };

/** Custom prices for this provider's models (USD per million tokens), for the cost counter. */
function Prices({ p, save }: { p: any; save: (prices: Record<string, { input: number; output: number }>) => Promise<void> }) {
  const id = "pr-" + p.name;
  const fromProps = (): PriceRow[] =>
    Object.entries((p.prices ?? {}) as Record<string, { input: number; output: number }>).map(([model, v]) => ({ model, input: String(v.input), output: String(v.output) }));
  const [rows, setRows] = useState<PriceRow[]>(fromProps);
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  useEffect(() => setRows(fromProps()), [JSON.stringify(p.prices ?? {})]);
  const send = (list: PriceRow[]) => save(Object.fromEntries(list.map((r) => [r.model, { input: Number(r.input), output: Number(r.output) }])));
  const set = (i: number, k: "input" | "output", v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <details className="mt-2">
      <summary className="text-muted">
        {t("pricesTitle")}
        {rows.length ? ` (${rows.length})` : ""}
      </summary>
      <p className="hint" id={`${id}-help`}>
        {t("pricesHelp")}
      </p>
      {rows.length ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await send(rows);
          }}
        >
          <table>
            <caption className="sr-only">{t("pricesTitle")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("priceModel")}</th>
                <th scope="col">{t("priceInput")}</th>
                <th scope="col">{t("priceOutput")}</th>
                <th scope="col">
                  <span className="sr-only">{t("priceRemove")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.model}>
                  <td>
                    <code>{r.model}</code>
                  </td>
                  <td>
                    <input className="w-24" type="number" min="0" step="any" required aria-label={t("priceInputFor", { model: r.model })} value={r.input} onChange={(e) => set(i, "input", e.target.value)} />
                  </td>
                  <td>
                    <input className="w-24" type="number" min="0" step="any" required aria-label={t("priceOutputFor", { model: r.model })} value={r.output} onChange={(e) => set(i, "output", e.target.value)} />
                  </td>
                  <td>
                    <button type="button" aria-label={t("priceRemoveFor", { model: r.model })} onClick={() => send(rows.filter((_, j) => j !== i))}>
                      {t("priceRemove")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="submit" className="mt-2">
            {t("pricesSave")}
          </button>
        </form>
      ) : (
        <p className="text-muted">{t("pricesNone")}</p>
      )}
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        aria-describedby={`${id}-help`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!model.trim()) return;
          await send([...rows.filter((r) => r.model !== model.trim()), { model: model.trim(), input, output }]);
          setModel("");
          setInput("");
          setOutput("");
          focusSoon(`${id}-model`);
        }}
      >
        <div className="field min-w-[200px] flex-1">
          <label htmlFor={`${id}-model`}>{t("priceModel")}</label>
          <input id={`${id}-model`} spellCheck={false} autoComplete="off" required value={model} onChange={(e) => setModel(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-in`}>{t("priceInput")}</label>
          <input id={`${id}-in`} className="w-24" type="number" min="0" step="any" required value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-out`}>{t("priceOutput")}</label>
          <input id={`${id}-out`} className="w-24" type="number" min="0" step="any" required value={output} onChange={(e) => setOutput(e.target.value)} />
        </div>
        <button type="submit">{t("priceAdd")}</button>
      </form>
    </details>
  );
}

function AddProvider({ api, refresh }: { api: Api; refresh: () => Promise<void> }) {
  const empty = { name: "", type: "openai", baseURL: "", apiKey: "", remember: false };
  const [f, setF] = useState(empty);
  const set = (k: keyof typeof empty, v: any) => setF((x) => ({ ...x, [k]: v }));
  return (
    <details className="mb-2.5 rounded-lg border border-line px-3.5 py-2.5">
      <summary>{t("addProvider")}</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const name = f.name.trim().toLowerCase();
          try {
            await api("/api/admin/provider", { ...f, name });
            setF(empty);
            await refresh();
            announce(t("providerAdded", { name }));
            focusSoon("pk-" + name);
          } catch (err: any) {
            announce(err.message, true);
          }
        }}
      >
        <div className="flex flex-wrap items-end gap-2">
          <div className="field">
            <label htmlFor="npName">{t("providerName")}</label>
            <input id="npName" required pattern="[a-z0-9][a-z0-9_\-]{0,30}" autoComplete="off" spellCheck={false} value={f.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="npType">{t("providerType")}</label>
            <select id="npType" value={f.type} onChange={(e) => set("type", e.target.value)}>
              <option value="openai">{t("typeOpenai")}</option>
              <option value="anthropic">{t("typeAnthropic")}</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="field min-w-[220px] flex-1">
            <label htmlFor="npUrl">{t("baseUrl")}</label>
            <input id="npUrl" type="url" placeholder="http://localhost:1234/v1" spellCheck={false} value={f.baseURL} onChange={(e) => set("baseURL", e.target.value)} />
          </div>
          <div className="field min-w-[220px] flex-1">
            <label htmlFor="npKey">{t("apiKeyFor", { name: "" }).trim()}</label>
            <input id="npKey" type="password" autoComplete="off" value={f.apiKey} onChange={(e) => set("apiKey", e.target.value)} />
          </div>
        </div>
        <div className="field-inline">
          <input type="checkbox" id="npRemember" checked={f.remember} onChange={(e) => set("remember", e.target.checked)} />
          <label htmlFor="npRemember">{t("remember")}</label>
        </div>
        <button type="submit">{t("add")}</button>
      </form>
    </details>
  );
}

// ---------- game setup ----------

/** A model choice: a known model, the scripted bot, or a model id typed in by hand. */
interface Pick {
  sel: string;
  typed: string;
}
const pickValue = (p: Pick) => (p.sel === "__typed" ? p.typed.trim() || "bot" : p.sel);
/** Might this pick take fast mode? Known models say so; typed ones count as maybe unless their provider's
 *  models are all known not to (OpenAI-compatible servers other than OpenAI). */
function mayBeFast(p: Pick, models: ModelGroup[]): boolean {
  const v = pickValue(p);
  if (v === "bot") return false;
  const slash = v.indexOf("/");
  const group = models.find((g) => g.provider === v.slice(0, slash));
  const m = group?.models.find((x) => x.id === v.slice(slash + 1));
  if (m) return m.capabilities?.fastMode !== false;
  return !(group && group.models.length && group.models.every((x) => x.capabilities?.fastMode === false));
}
function toPick(v: unknown, models: ModelGroup[]): Pick {
  if (v && typeof v === "object" && "sel" in (v as any)) return v as Pick;
  const s = typeof v === "string" ? v : "";
  if (!s || s === "bot") return { sel: "bot", typed: "" };
  return models.some((m) => m.models.some((x) => `${m.provider}/${x.id}` === s)) ? { sel: s, typed: "" } : { sel: "__typed", typed: s };
}

/** One model in the model pool and how many AI seats it plays. */
interface PoolRow {
  pick: Pick;
  count: number;
  effort: string;
  fast: boolean;
}
type ModelMode = "all" | "seat" | "pool";

interface Form {
  preset: string;
  roles: Record<string, string>;
  language: string;
  languageOther: string;
  humanSeats: string;
  turnSeconds: string;
  autoStart: boolean;
  modelAll: Pick;
  effort: string;
  nativeThinking: boolean;
  fast: boolean;
  perSeat: boolean;
  /** One model for all, one per seat, or a pool of models with counts. */
  modelMode: ModelMode;
  pool: PoolRow[];
  seats: Pick[];
  /** Personality per AI player: "" for a random preset. */
  personalities: string[];
  shuffle: boolean;
  rules: Record<string, string | boolean>;
  seed: string;
  memoryAgents: string;
  memoriesEach: string;
  /** How many AI players write lessons when the game ends: "0".."n" or "all". */
  memoryWriters: string;
}

function initialForm(opts: any, models: ModelGroup[]): Form {
  let s: any = {};
  try {
    s = JSON.parse(localStorage.getItem(SETUP) || "{}");
  } catch {}
  const preset = s.roles ? (s.preset ?? "") : opts.presets.find((p: any) => p.key === "12") ? "12" : opts.presets[0].key;
  const roles = s.roles || opts.presets.find((p: any) => p.key === preset)?.roles || {};
  const rules: Record<string, string | boolean> = {};
  for (const [k, def] of Object.entries<any>(opts.rules)) {
    if (k === "language") continue;
    const v = s.rules && k in s.rules ? s.rules[k] : def;
    rules[k] = typeof def === "boolean" ? !!v : String(v);
  }
  const language = opts.languages.some((l: any) => l.code === s.language) || s.language === "__other" ? s.language : "en";
  return {
    preset,
    roles: Object.fromEntries(opts.roles.map((r: any) => [r.name, String(roles[r.name] || 0)])),
    language,
    languageOther: s.languageOther || "",
    humanSeats: String(s.humanSeats ?? 0),
    turnSeconds: String(s.turnSeconds ?? 300),
    autoStart: !!s.autoStart,
    modelAll: toPick(s.modelAll || opts.defaultModel || "bot", models),
    effort: s.effort || "",
    nativeThinking: !!s.nativeThinking,
    fast: !!s.fast,
    perSeat: !!s.perSeat,
    modelMode: s.modelMode === "pool" || s.modelMode === "seat" || s.modelMode === "all" ? s.modelMode : s.perSeat ? "seat" : "all",
    pool: Array.isArray(s.pool)
      ? s.pool.map((r: any) => ({ pick: toPick(r?.pick, models), count: Math.max(0, Math.trunc(Number(r?.count)) || 0), effort: typeof r?.effort === "string" ? r.effort : "", fast: !!r?.fast }))
      : [],
    seats: (s.seats || []).map((x: unknown) => toPick(x, models)),
    personalities: Array.isArray(s.personalities) ? s.personalities.map((x: unknown) => (typeof x === "string" ? x : "")) : [],
    shuffle: s.shuffle !== false,
    rules,
    seed: s.seed || "",
    memoryAgents: String(s.memoryAgents ?? 0),
    memoriesEach: String(s.memoriesEach ?? (opts.memoriesEachDefault || 3)),
    memoryWriters: s.memoryWriters !== undefined ? String(s.memoryWriters) : s.reflect === false ? "0" : String(opts.memoryWritersDefault ?? 3),
  };
}

function ModelPicker({ id, label, value, models, onChange }: { id: string; label: string; value: Pick; models: ModelGroup[]; onChange: (p: Pick) => void }) {
  return (
    <>
      <div className="field min-w-[220px] flex-1">
        <label htmlFor={id}>{label}</label>
        <select
          id={id}
          value={value.sel}
          onChange={(e) => {
            onChange({ ...value, sel: e.target.value });
            if (e.target.value === "__typed") focusSoon(id + "Typed");
          }}
        >
          <option value="bot">{t("bot")}</option>
          {models
            .filter((m) => m.models.length)
            .map((m) => (
              <optgroup key={m.provider} label={m.provider}>
                {m.models.map((x) => (
                  <option key={x.id} value={`${m.provider}/${x.id}`}>
                    {x.displayName && x.displayName !== x.id ? `${x.displayName} (${x.id})` : x.id}
                  </option>
                ))}
              </optgroup>
            ))}
          {value.sel !== "bot" && value.sel !== "__typed" && !models.some((m) => m.models.some((x) => `${m.provider}/${x.id}` === value.sel)) ? (
            <option value={value.sel}>{value.sel}</option>
          ) : null}
          <option value="__typed">{t("otherModel")}</option>
        </select>
      </div>
      {value.sel === "__typed" ? (
        <div className="field min-w-[220px] flex-1">
          <label htmlFor={id + "Typed"}>{t("typedModel")}</label>
          <input id={id + "Typed"} spellCheck={false} placeholder="openrouter/meta-llama/llama-4" value={value.typed} onChange={(e) => onChange({ ...value, typed: e.target.value })} />
        </div>
      ) : null}
    </>
  );
}

/** Add, change, remove or reset the personality presets that random picks come from. Saved on the server. */
function PresetEditor({ api, presets, onChange }: { api: Api; presets: { id: string; text: string }[]; onChange: (p: { id: string; text: string }[]) => void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [fresh, setFresh] = useState("");
  const [error, setError] = useState("");
  const call = async (op: string, body: Record<string, unknown> = {}) => {
    setError("");
    try {
      const r = await api(`/api/admin/personalities/${op}`, body);
      onChange(r.personalities);
      announce(t("presetsSaved"));
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    }
  };
  return (
    <details className="mt-2">
      <summary>{t("presetsSummary", { n: presets.length })}</summary>
      <ol className="m-0 list-none p-0">
        {presets.map((p, i) => {
          const draft = drafts[p.id] ?? p.text;
          return (
            <li key={p.id} className="my-1 flex flex-wrap items-center gap-2">
              <input
                className="min-w-0 flex-1"
                aria-label={t("presetText", { n: i + 1 })}
                maxLength={MAX_PERSONALITY_CHARS}
                value={draft}
                onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
              />
              <button
                type="button"
                disabled={draft.trim() === p.text || !draft.trim()}
                onClick={async () => {
                  if (await call("update", { id: p.id, text: draft })) setDrafts(({ [p.id]: _, ...rest }) => rest);
                }}
              >
                {t("presetSave")}
              </button>
              <button type="button" onClick={() => void call("delete", { id: p.id })} aria-label={`${t("presetDelete")}: ${t("presetText", { n: i + 1 })}`}>
                {t("presetDelete")}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="my-1 flex flex-wrap items-center gap-2">
        <input className="min-w-0 flex-1" aria-label={t("presetNew")} placeholder={t("personalityPlaceholder")} maxLength={MAX_PERSONALITY_CHARS} value={fresh} onChange={(e) => setFresh(e.target.value)} />
        <button
          type="button"
          disabled={!fresh.trim()}
          onClick={async () => {
            if (await call("add", { text: fresh })) setFresh("");
          }}
        >
          {t("presetAdd")}
        </button>
      </div>
      <button type="button" onClick={() => void call("reset")}>
        {t("presetReset")}
      </button>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </details>
  );
}

function Setup({ api, opts, models }: { api: Api; opts: any; models: ModelGroup[] }) {
  const [form, setForm] = useState<Form>(() => initialForm(opts, models));
  const [check, setCheck] = useState<any>(null);
  const [checkError, setCheckError] = useState("");
  const [error, setError] = useState("");
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const players = opts.roles.reduce((a: number, r: any) => a + (Number(form.roles[r.name]) || 0), 0);
  const humans = Number(form.humanSeats) || 0;
  const aiSeats = Math.max(0, players - humans);
  const seats = Array.from({ length: aiSeats }, (_, i) => form.seats[i] ?? form.modelAll);
  const [presets, setPresets] = useState<{ id: string; text: string }[]>(opts.personalities || []);
  const presetTexts = presets.map((p) => p.text);
  const personalities = Array.from({ length: aiSeats }, (_, i) => form.personalities[i] ?? "");
  const rolesNum = () => Object.fromEntries(opts.roles.map((r: any) => [r.name, Number(form.roles[r.name]) || 0]));
  const rulesNum = () =>
    Object.fromEntries(
      Object.entries(form.rules).map(([k, v]) => [k, typeof v === "boolean" || opts.ruleChoices[k] ? v : Number(v)]),
    );

  // Model pool: each row's counter can go up to what the other rows leave of the AI seats.
  const mode = form.modelMode;
  const poolUsed = form.pool.reduce((a, r) => a + r.count, 0);
  const setPool = (pool: PoolRow[]) => set("pool", pool);
  const perSeatPicks = mode === "seat" ? seats : seats.map(() => form.modelAll);

  // Memory counts are bounded by what the game can use: AI seats that play with a model (bots
  // can't hold or write memories) and the number of memories saved now.
  const llmSeats = mode === "pool" ? Math.min(aiSeats, form.pool.filter((r) => pickValue(r.pick) !== "bot").reduce((a, r) => a + r.count, 0)) : perSeatPicks.filter((p) => pickValue(p) !== "bot").length;
  const [memoryCount, setMemoryCount] = useState<number>(opts.memoryCount || 0);
  useEffect(() => {
    const onCount = (e: Event) => setMemoryCount((e as CustomEvent<number>).detail);
    window.addEventListener("werewolf:memory-count", onCount);
    return () => window.removeEventListener("werewolf:memory-count", onCount);
  }, []);
  const bounded = (v: string, max: number) => (v === "" ? "" : String(Math.min(Math.max(0, Math.trunc(Number(v)) || 0), max)));
  const memoryAgents = bounded(form.memoryAgents, llmSeats);
  const memoriesEach = bounded(form.memoriesEach, memoryCount);
  const memoryWriters = form.memoryWriters === "all" ? String(llmSeats) : bounded(form.memoryWriters, llmSeats);

  // Save the form in this browser, so it comes back next time.
  useEffect(() => {
    localStorage.setItem(SETUP, JSON.stringify({ ...form, seats }));
  });

  // Ask the server whether the setup works, a moment after the last change.
  const checkKey = JSON.stringify([form.roles, form.rules]);
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setCheck(await api("/api/admin/check", { roles: rolesNum(), rules: rulesNum() }));
        setCheckError("");
      } catch (e: any) {
        setCheckError(e.message);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [checkKey]);

  const matchingPreset = (roles: Record<string, string>) =>
    opts.presets.find((p: any) => opts.roles.every((x: any) => (p.roles[x.name] || 0) === (Number(roles[x.name]) || 0)))?.key ?? "";

  const choosePreset = (key: string) => {
    const p = opts.presets.find((x: any) => x.key === key);
    if (!p) return set("preset", key);
    const rules = { ...form.rules };
    for (const [k, def] of Object.entries<any>(opts.rules)) {
      if (!(k in rules)) continue;
      const v = p.rules && k in p.rules ? p.rules[k] : def;
      rules[k] = typeof def === "boolean" ? !!v : String(v);
    }
    setForm((f) => ({ ...f, preset: key, roles: Object.fromEntries(opts.roles.map((r: any) => [r.name, String(p.roles[r.name] || 0)])), rules }));
  };

  const lang = opts.languages.find((l: any) => l.code === form.language);
  // Offer fast mode only when a chosen model may take it.
  const fastShown = mode !== "pool" && (mode === "seat" ? seats : [form.modelAll]).some((p) => mayBeFast(p, models));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const effort = form.effort || undefined;
    const all = pickValue(form.modelAll);
    if (mode === "pool" && poolUsed !== aiSeats) {
      setError(poolUsed < aiSeats ? t("poolStatus", { used: poolUsed, seats: aiSeats }) + " " + t("poolShort", { left: aiSeats - poolUsed }) : t("poolOver", { used: poolUsed, seats: aiSeats }));
      focusSoon("poolStatus");
      return;
    }
    const seatList =
      mode === "pool"
        ? seats.map((_, i) => ({ personality: personalities[i]!.trim() }))
        : seats.map((s, i) => ({ model: mode === "seat" ? pickValue(s) : all, effort, showThinking: form.nativeThinking, ...(form.fast && fastShown ? { fast: true } : {}), personality: personalities[i]!.trim() }));
    const modelPool =
      mode === "pool"
        ? form.pool
            .filter((r) => r.count > 0)
            .map((r) => ({ model: pickValue(r.pick), count: r.count, ...(r.effort ? { effort: r.effort } : {}), ...(r.fast && mayBeFast(r.pick, models) ? { fast: true } : {}), showThinking: form.nativeThinking }))
        : undefined;
    const language = form.language === "__other" ? form.languageOther.trim() : form.language;
    try {
      await api("/api/admin/game", {
        roles: rolesNum(),
        rules: rulesNum(),
        language,
        humanSeats: humans,
        turnSeconds: Number(form.turnSeconds),
        autoStart: form.autoStart,
        seats: seatList,
        ...(modelPool ? { modelPool } : {}),
        shuffleSeats: form.shuffle,
        seed: form.seed,
        memoryAgents: Number(memoryAgents) || 0,
        memoriesEach: Number(memoriesEach) || 0,
        memoryWriters: Number(memoryWriters) || 0,
      });
      announce(humans > 0 ? t("gameCreated") : t("gameStarted"));
      window.dispatchEvent(new Event("werewolf:game"));
      document.getElementById("gameTitle")?.scrollIntoView();
      focusSoon("game");
    } catch (ex: any) {
      setError(ex.message);
    }
  };

  const num = (id: keyof Form, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="number" min={0} inputMode="numeric" value={form[id] as string} onChange={(e) => set(id, e.target.value as any)} {...extra} />
    </div>
  );
  const box = (id: keyof Form, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field-inline">
      <input type="checkbox" id={id} checked={form[id] as boolean} onChange={(e) => set(id, e.target.checked as any)} {...extra} />
      <label htmlFor={id}>{label}</label>
    </div>
  );
  const row = "flex flex-wrap items-end gap-2";

  return (
    <Section id="setup" title={t("setupTitle")}>
      <form noValidate onSubmit={submit}>
        <div className="field">
          <label htmlFor="preset">{t("preset")}</label>
          <select id="preset" value={form.preset} onChange={(e) => choosePreset(e.target.value)}>
            {opts.presets.map((p: any) => (
              <option key={p.key} value={p.key}>
                {presetName(p.key, p.name)}: {presetRoles(p.roles)}
              </option>
            ))}
            <option value="">{t("custom")}</option>
          </select>
        </div>

        <fieldset>
          <legend>{t("rolesLegend")}</legend>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-4.5 gap-y-2.5">
            {opts.roles.map((r: any) => (
              <div key={r.name} className="grid grid-cols-[1fr_90px] items-center gap-x-2.5 gap-y-0.5">
                <label htmlFor={`role-${r.name}`}>
                  {roleName(r.name)} <span className="text-muted">({teamName(r.team)})</span>
                </label>
                <input
                  id={`role-${r.name}`}
                  type="number"
                  min={0}
                  max={50}
                  inputMode="numeric"
                  aria-describedby={`role-${r.name}-hint checkResult`}
                  value={form.roles[r.name]}
                  onChange={(e) => {
                    const roles = { ...form.roles, [r.name]: e.target.value };
                    setForm((f) => ({ ...f, roles, preset: matchingPreset(roles) }));
                  }}
                />
                <p className="hint col-span-full" id={`role-${r.name}-hint`}>
                  {roleDesc(r.name)}
                </p>
              </div>
            ))}
          </div>
          <div id="checkResult" aria-live="polite" aria-atomic="true">
            {checkError ? (
              <p>{checkError}</p>
            ) : check ? (
              <>
                <p>
                  <b>{t("players", { n: check.players })}</b>
                  {check.errors.length ? null : (
                    <>
                      {" · "}
                      <span className="text-ok">{t("setupOk")}</span>
                    </>
                  )}
                </p>
                {check.errors.length || check.warnings.length ? (
                  <ul className="my-1.5 pl-5">
                    {check.errors.map((e: string) => (
                      <li key={"e" + e} className="error">
                        {t("problem")}: {e}
                      </li>
                    ))}
                    {check.warnings.map((w: string) => (
                      <li key={"w" + w}>
                        {t("warning")}: {w}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : null}
          </div>
        </fieldset>

        <fieldset>
          <legend>{t("languageLegend")}</legend>
          <div className={row}>
            <div className="field">
              <label htmlFor="language" className="sr-only">
                {t("languageLegend")}
              </label>
              <select id="language" aria-describedby="langHint" value={form.language} onChange={(e) => set("language", e.target.value)}>
                {opts.languages.map((l: any) => (
                  <option key={l.code} value={l.code}>
                    {gameLangName(l.code, l.name)}
                  </option>
                ))}
                <option value="__other">{t("otherOption")}</option>
              </select>
            </div>
            {form.language === "__other" ? (
              <div className="field min-w-[220px] flex-1">
                <label htmlFor="languageOther">{t("languageOther")}</label>
                <input id="languageOther" maxLength={40} value={form.languageOther} onChange={(e) => set("languageOther", e.target.value)} />
              </div>
            ) : null}
          </div>
          <p className="hint" id="langHint">
            {lang && lang.moderatorTranslated ? "" : t("moderatorEnglish")}
          </p>
          {opts.ruleChoices.playerNames ? (
            <div className={row}>
              <div className="field">
                <label htmlFor="rule-playerNames">{t("rule_playerNames")}</label>
                <select id="rule-playerNames" value={String(form.rules.playerNames ?? "auto")} onChange={(e) => set("rules", { ...form.rules, playerNames: e.target.value })}>
                  {opts.ruleChoices.playerNames.map((c: string) => (
                    <option key={c} value={c}>
                      {t("names_" + c)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}
        </fieldset>

        <fieldset>
          <legend>{t("seatsLegend")}</legend>
          <div className={row}>
            {num("humanSeats", t("humanSeats"), { max: players, "aria-describedby": "humanHint" })}
            {num("turnSeconds", t("turnSeconds"))}
          </div>
          <p className="hint" id="humanHint">
            {t("humanSeatsHelp")}
          </p>
          {box("autoStart", t("autoStart"))}
        </fieldset>

        <fieldset>
          <legend>{t("modelsLegend")}</legend>
          {models.some((m) => m.models.length) ? null : <p className="hint">{t("noModelsYet")}</p>}
          <fieldset className="border-0 p-0 m-0 mb-2">
            <legend className="px-0 font-semibold">{t("modelMode")}</legend>
            {(["all", "seat", "pool"] as const).map((m) => (
              <div key={m} className="field-inline my-1.5">
                <input
                  type="radio"
                  name="modelMode"
                  id={`modelMode-${m}`}
                  value={m}
                  checked={mode === m}
                  onChange={() => {
                    setForm((f) => ({
                      ...f,
                      modelMode: m,
                      perSeat: m === "seat",
                      // Opening the pool for the first time: start with the chosen model on every AI seat.
                      pool: m === "pool" && !f.pool.length ? [{ pick: f.modelAll, count: aiSeats, effort: f.effort, fast: f.fast }] : f.pool,
                    }));
                  }}
                />
                <label htmlFor={`modelMode-${m}`}>{t("modelMode_" + m)}</label>
              </div>
            ))}
          </fieldset>
          {mode !== "pool" ? (
            <div className={row}>
              <ModelPicker id="modelAll" label={t("modelAll")} value={form.modelAll} models={models} onChange={(p) => set("modelAll", p)} />
              <div className="field">
                <label htmlFor="effort">{t("effort")}</label>
                <select id="effort" value={form.effort} onChange={(e) => set("effort", e.target.value)}>
                  <option value="">{t("effortDefault")}</option>
                  {["low", "medium", "high", "xhigh", "max"].map((x) => (
                    <option key={x} value={x}>
                      {t("effort_" + x)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}
          {mode === "pool" ? (
            <div id="poolList">
              <p className="hint" id="poolHint">
                {t("poolHelp")} {humans > 0 ? t("poolEmptySeats") : ""}
              </p>
              {form.pool.map((r, i) => (
                <div key={i} className="pool-row">
                  <ModelPicker
                    id={`pool${i}`}
                    label={t("poolModelN", { n: i + 1 })}
                    value={r.pick}
                    models={models}
                    onChange={(p) => setPool(form.pool.map((x, k) => (k === i ? { ...x, pick: p } : x)))}
                  />
                  <div className="field">
                    <span aria-hidden="true">{t("poolCount")}</span>
                    <Stepper
                      id={`poolCount${i}`}
                      label={t("poolCountFor", { n: i + 1 })}
                      value={r.count}
                      min={0}
                      max={Math.max(0, aiSeats - (poolUsed - r.count))}
                      describedBy="poolStatus"
                      onChange={(n) => setPool(form.pool.map((x, k) => (k === i ? { ...x, count: n } : x)))}
                    />
                  </div>
                  {pickValue(r.pick) !== "bot" ? (
                    <div className="field">
                      <label htmlFor={`poolEffort${i}`}>{t("poolEffort")}</label>
                      <select id={`poolEffort${i}`} value={r.effort} onChange={(e) => setPool(form.pool.map((x, k) => (k === i ? { ...x, effort: e.target.value } : x)))}>
                        <option value="">{t("effortDefault")}</option>
                        {["low", "medium", "high", "xhigh", "max"].map((x) => (
                          <option key={x} value={x}>
                            {t("effort_" + x)}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  {mayBeFast(r.pick, models) ? (
                    <div className="field-inline">
                      <input type="checkbox" id={`poolFast${i}`} checked={r.fast} aria-describedby="fastModeHint" onChange={(e) => setPool(form.pool.map((x, k) => (k === i ? { ...x, fast: e.target.checked } : x)))} />
                      <label htmlFor={`poolFast${i}`}>{t("poolFast")}</label>
                    </div>
                  ) : form.pool.some((x) => mayBeFast(x.pick, models)) ? (
                    // Keeps the rows lined up when only some models take fast mode.
                    <div className="field-inline invisible max-sm:hidden" aria-hidden="true">
                      <input type="checkbox" tabIndex={-1} disabled />
                      <span>{t("poolFast")}</span>
                    </div>
                  ) : null}
                  <div className="field">
                    <button type="button" aria-label={t("poolRemoveN", { n: i + 1 })} onClick={() => setPool(form.pool.filter((_, k) => k !== i))}>
                      {t("poolRemove")}
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-3 mt-2">
                <button type="button" onClick={() => setPool([...form.pool, { pick: form.modelAll, count: Math.max(0, Math.min(1, aiSeats - poolUsed)), effort: "", fast: false }])}>
                  {t("poolAdd")}
                </button>
                <p id="poolStatus" tabIndex={-1} className={poolUsed === aiSeats ? "m-0 text-ok" : "m-0 error"} aria-live="polite">
                  {poolUsed === aiSeats ? t("poolStatusFull", { seats: aiSeats }) : poolUsed > aiSeats ? t("poolOver", { used: poolUsed, seats: aiSeats }) : t("poolStatus", { used: poolUsed, seats: aiSeats }) + " " + t("poolShort", { left: aiSeats - poolUsed })}
                </p>
              </div>
              {form.pool.some((r) => mayBeFast(r.pick, models)) ? (
                <p className="hint mt-2" id="fastModeHint">
                  {t("fastModeHint")}
                </p>
              ) : null}
            </div>
          ) : null}
          {box("nativeThinking", t("nativeThinking"), { "aria-describedby": "nativeThinkingHint" })}
          <p className="hint" id="nativeThinkingHint">
            {t("nativeThinkingHint")}
          </p>
          {fastShown ? (
            <>
              {box("fast", t("fastMode"), { "aria-describedby": "fastModeHint" })}
              <p className="hint" id="fastModeHint">
                {t("fastModeHint")}
              </p>
            </>
          ) : null}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-x-4 gap-y-2" id="seatList" hidden={mode !== "seat"}>
            {seats.map((s, i) => (
              <div key={i}>
                <ModelPicker
                  id={`seat${i}`}
                  label={t("seatN", { n: i + 1 })}
                  value={s}
                  models={models}
                  onChange={(p) => {
                    const next = [...seats];
                    next[i] = p;
                    set("seats", next);
                  }}
                />
              </div>
            ))}
          </div>
          {mode !== "pool" ? box("shuffle", t("shuffle")) : null}
        </fieldset>

        <fieldset>
          <legend>{t("personalitiesLegend")}</legend>
          <p className="hint" id="personalitiesHint">
            {t("personalitiesHelp")}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-x-4 gap-y-2" aria-describedby="personalitiesHint">
            {personalities.map((v, i) => (
              <PersonalityPicker
                key={i}
                id={`personality${i}`}
                n={i + 1}
                value={v}
                presets={presetTexts}
                onChange={(x) => {
                  const next = [...personalities];
                  next[i] = x;
                  set("personalities", next);
                }}
              />
            ))}
          </div>
          <PresetEditor api={api} presets={presets} onChange={setPresets} />
        </fieldset>

        <fieldset>
          <legend>{t("memoriesLegend")}</legend>
          <div className={row}>
            {num("memoryAgents", t("memoryAgents"), { max: llmSeats, value: memoryAgents, disabled: !llmSeats, "aria-describedby": "memoriesHint" })}
            {num("memoriesEach", t("memoriesEach"), { max: memoryCount, value: memoriesEach, disabled: !memoryCount, "aria-describedby": "memoriesHint" })}
          </div>
          <p className="hint" id="memoriesHint">
            {t("memoriesHelp", { n: memoryCount })} {llmSeats ? t("memoriesLimit", { n: llmSeats }) : t("memoriesNoModel")}
          </p>
          <div className={row}>
            <div className="field">
              <label htmlFor="memoryWriters">{t("memoryWriters")}</label>
              <input
                id="memoryWriters"
                type="number"
                min={0}
                max={llmSeats}
                inputMode="numeric"
                value={memoryWriters}
                disabled={!llmSeats}
                onChange={(e) => set("memoryWriters", e.target.value)}
                aria-describedby="memoryWritersNow memoryWritersHint"
              />
            </div>
          </div>
          <p className="hint" id="memoryWritersNow" aria-live="polite">
            {writersMeaning(Number(memoryWriters) || 0, llmSeats)}
          </p>
          <p className="hint" id="memoryWritersHint">
            {t("memoryWritersHelp")}
          </p>
        </fieldset>

        <details>
          <summary>{t("rulesLegend")}</summary>
          {Object.entries(form.rules).map(([k, v]) => {
            const id = "rule-" + k;
            if (k === "playerNames") return null; // shown with the language
            const setRule = (x: string | boolean) => set("rules", { ...form.rules, [k]: x });
            if (opts.ruleChoices[k])
              return (
                <div key={k} className="field">
                  <label htmlFor={id}>{t("rule_" + k)}</label>
                  <select id={id} value={String(v)} onChange={(e) => setRule(e.target.value)}>
                    {opts.ruleChoices[k].map((c: string) => (
                      <option key={c} value={c}>
                        {t("choice_" + c)}
                      </option>
                    ))}
                  </select>
                </div>
              );
            if (typeof v === "boolean")
              return (
                <div key={k} className="field-inline">
                  <input type="checkbox" id={id} checked={v} onChange={(e) => setRule(e.target.checked)} />
                  <label htmlFor={id}>{t("rule_" + k)}</label>
                </div>
              );
            return (
              <div key={k} className="field">
                <label htmlFor={id}>{t("rule_" + k)}</label>
                <input id={id} type="number" min={0} inputMode="numeric" value={v} onChange={(e) => setRule(e.target.value)} />
              </div>
            );
          })}
          {num("seed", t("seed"))}
        </details>

        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <button className="btn-primary" type="submit" aria-describedby="checkResult">
            {humans > 0 ? t("createGame") : t("createAndStart")}
          </button>
        </div>
        <p className="error" role="alert">
          {error}
        </p>
      </form>
    </Section>
  );
}

// ---------- current game and rooms ----------

function statusText(g: any) {
  if (!g) return t("noGame");
  if (g.status === "lobby") return t("statusLobby", { joined: g.joined.length, humans: g.humanSeats });
  if (g.status === "running") return t("statusRunning");
  if (g.reflecting) return t("statusReflecting");
  return t("statusOver") + (g.error ? " " + g.error : "");
}

function CurrentGame({ api }: { api: Api }) {
  const [game, setGame] = useState<any>(undefined);
  const [rooms, setRooms] = useState<any[]>([]);
  const [inviteBase, setInviteBase] = useState(location.origin);
  const last = useRef<string | undefined>(undefined);

  const show = useCallback((g: any) => {
    const key = JSON.stringify(g);
    if (last.current !== undefined && key !== last.current) {
      announce(statusText(g));
      if (g && g.status === "over") window.dispatchEvent(new Event(g.reflecting ? "werewolf:over" : "werewolf:lessons"));
    }
    last.current = key;
    setGame(g);
  }, []);
  const poll = useCallback(async () => {
    try {
      show(await api("/api/admin/game"));
    } catch {}
    try {
      setRooms(await api("/api/admin/rooms"));
    } catch {}
  }, [api, show]);

  useEffect(() => {
    fetch("/api/server")
      .then((r) => r.json())
      .then((d) => d.inviteBase && setInviteBase(d.inviteBase))
      .catch(() => {});
    void poll();
    const timer = setInterval(poll, 2000);
    window.addEventListener("werewolf:game", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("werewolf:game", poll);
    };
  }, [poll]);

  const g = game;
  const call = async (path: string, done: string) => {
    try {
      const r = await api(path, { room: g.code });
      announce(done);
      show(r.game);
    } catch (e: any) {
      announce(e.message, true);
    }
  };
  const joinUrl = g ? `${inviteBase}/r/${g.code}` : "";
  const hostUrl = g ? `${joinUrl}?host=${g.hostKey}` : "";
  const room = g ? encodeURIComponent(g.code) : "";
  const stop = () => confirm(t("stopConfirm")) && call("/api/admin/game/stop", t("stopped"));
  const file = g && g.savedFile ? String(g.savedFile).split("/").pop() : null;

  return (
    <Section id="game" title={t("gameTitle")}>
      {g ? (
        <p>
          {t("roomTitle", { code: g.code })}
          {g.spectators ? ` · ${t("watchers", { n: g.spectators })}` : ""}
        </p>
      ) : null}
      {game === undefined ? null : (
        <p className="my-1.5">
          <b>{statusText(g)}</b>
        </p>
      )}
      {g && g.cost && (g.cost.usd || g.cost.unpricedTokens) ? <p className="my-1.5">{t(g.status === "over" ? "costTotal" : "costSoFar", { usd: costCell(g.cost) })}</p> : null}
      {g && g.status === "lobby" ? (
        <>
          <p>{t("joinLink")}:</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="code-link" id="joinUrl">
              {joinUrl}
            </code>
            <button type="button" aria-describedby="joinUrl" onClick={() => copyText(joinUrl, t("copied"))}>
              {t("copy")}
            </button>
          </div>
          <p>{t("hostLink")}:</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => copyText(hostUrl, t("copied"))}>
              {t("copy")}
            </button>{" "}
            <a href={hostUrl} target="_blank" rel="noopener">
              {t("openHostPage")}
            </a>
          </div>
          {g.members?.length ? (
            <p>
              {t("joined")}:{" "}
              {g.members
                .map((m: any) => `${m.name}${m.seat != null ? ` (${t("seatNumber", { n: m.seat })})` : ""}${m.connected ? "" : ` · ${t("offline")}`}`)
                .join(", ")}
            </p>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <button className="btn-primary" type="button" aria-describedby="startHint" onClick={() => call("/api/admin/game/start", t("gameStarted"))}>
              {t("startNow")}
            </button>
            <button type="button" className="btn-danger" onClick={stop}>
              {t("stopGame")}
            </button>
          </div>
          <p className="hint" id="startHint">
            {t("startNowHelp")}
          </p>
        </>
      ) : null}
      {g && g.status === "running" ? (
        <>
          <ul>
            <li>
              <a href={`/viewer?live=1&room=${room}`} target="_blank" rel="noopener">
                {t("watchLive")}
              </a>
            </li>
            <li>
              <a href={`/r/${room}?spectate`} target="_blank" rel="noopener">
                {t("watchPublic")}
              </a>
            </li>
          </ul>
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <button type="button" className="btn-danger" onClick={stop}>
              {t("stopGame")}
            </button>
          </div>
        </>
      ) : null}
      {g && g.status === "over" && file ? (
        <p>
          <a href={`/viewer?file=${encodeURIComponent(file)}`} target="_blank" rel="noopener">
            {t("openReplay")}
          </a>
        </p>
      ) : null}

      <h3 className="mt-4 mb-1 text-base">{t("roomsTitle")}</h3>
      {rooms.length ? (
        <table>
          <caption className="sr-only">{t("roomsTitle")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("roomCode")}</th>
              <th scope="col">{t("colStatus")}</th>
              <th scope="col">{t("colPlayers")}</th>
              <th scope="col">{t("colCost")}</th>
              <th scope="col">
                <span className="sr-only">{t("viewRoom")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.code}>
                <td>
                  <code>{r.code}</code>
                </td>
                <td>{statusText(r)}</td>
                <td>{r.totalSeats}</td>
                <td>{costCell(r.cost)}</td>
                <td>
                  {r.current ? (
                    <span className="text-muted">{t("showing")}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const x = await api("/api/admin/game/select", { room: r.code });
                          show(x.game);
                          void poll();
                        } catch (e: any) {
                          announce(e.message, true);
                        }
                      }}
                    >
                      {t("viewRoom")}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-muted">{t("noGame")}</p>
      )}
    </Section>
  );
}

// ---------- replays ----------

function Replays({ api }: { api: Api }) {
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setList(await api("/api/games"));
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }, [api]);
  useEffect(() => {
    void load();
    window.addEventListener("werewolf:over", load);
    window.addEventListener("werewolf:lessons", load);
    return () => {
      window.removeEventListener("werewolf:over", load);
      window.removeEventListener("werewolf:lessons", load);
    };
  }, [load]);
  return (
    <Section id="replays" title={t("replaysTitle")}>
      <button type="button" onClick={load}>
        {t("refresh")}
      </button>
      {error ? (
        <p className="error">{error}</p>
      ) : list && !list.length ? (
        <p className="text-muted">{t("noReplays")}</p>
      ) : list ? (
        <table>
          <caption className="sr-only">{t("replaysTitle")}</caption>
          <thead>
            <tr>
              {["colDate", "colWinner", "colDays", "colPlayers", "colLanguage", "colCost", "colOpen"].map((k) => (
                <th key={k} scope="col">
                  {t(k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((g) => (
              <tr key={g.file}>
                <td>{formatDate(g.modified)}</td>
                <td>{g.winner ? t(g.winner) : "—"}</td>
                <td>{g.days ?? "—"}</td>
                <td>{g.players ?? "—"}</td>
                <td>{g.language ?? "—"}</td>
                <td>{costCell(g.cost)}</td>
                <td>
                  <a href={`/viewer?file=${encodeURIComponent(g.file)}`} target="_blank" rel="noopener" aria-label={`${t("open")}: ${formatDate(g.modified)}`}>
                    {t("open")}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </Section>
  );
}

// ---------- memories ----------

/** What a number of lesson writers means: nobody, the MVP, the MVP and some more, or everyone. */
function writersMeaning(n: number, max: number): string {
  if (n <= 0) return t("writersNone");
  if (n >= max && max > 1) return t("writersAll");
  return n === 1 ? t("writersMvp") : t("writersN", { n, m: n - 1 });
}

/** How many AI players write lessons: none, a number, or all of them. The winners' MVP comes first. */
function WritersPicker({ id, value, max, onChange, label }: { id: string; value: string; max: number; onChange: (v: string) => void; label?: string }) {
  const top = Math.max(max, 1);
  const shown = value === "all" || Number(value) <= top ? value : "all";
  return (
    <div className="field">
      <label htmlFor={id}>{label ?? t("memoryWriters")}</label>
      <select id={id} value={shown} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}Hint`}>
        <option value="0">{t("writersNone")}</option>
        {Array.from({ length: top }, (_, i) => (
          <option key={i + 1} value={String(i + 1)}>
            {i === 0 ? t("writersMvp") : t("writersN", { n: i + 1, m: i })}
          </option>
        ))}
        <option value="all">{t("writersAll")}</option>
      </select>
      <p className="hint" id={`${id}Hint`}>
        {t("memoryWritersHelp")}
      </p>
    </div>
  );
}


/** Write lessons from a game that already finished, using its saved log. */
function FromReplay({ api, onDone }: { api: Api; onDone: () => Promise<void> }) {
  const [games, setGames] = useState<any[]>([]);
  const [file, setFile] = useState("");
  const [seats, setSeats] = useState<any[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [writers, setWriters] = useState("3");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const loadGames = useCallback(async () => {
    try {
      setGames((await api("/api/games")).filter((g: any) => g.winner));
    } catch {}
  }, [api]);
  const loadSeats = useCallback(
    async (f: string) => {
      setSeats(null);
      setChosen([]);
      if (!f) return;
      try {
        setSeats((await api(`/api/admin/memories/seats?file=${encodeURIComponent(f)}`)).seats);
      } catch (e: any) {
        setStatus(e.message);
      }
    },
    [api],
  );
  useEffect(() => {
    void loadGames();
    window.addEventListener("werewolf:lessons", loadGames);
    return () => window.removeEventListener("werewolf:lessons", loadGames);
  }, [loadGames]);
  const askable = seats ? seats.filter((x) => x.canAsk) : [];
  const why = (x: any) => (x.reason === "done" ? t("seatDone") : x.reason === "not-ai" ? t("seatNotAi") : x.reason === "no-key" ? t("seatNoKey") : "");
  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(t("writingLessons"));
    try {
      const r = await api("/api/admin/memories/extract", chosen.length ? { file, players: chosen } : { file, memoryWriters: writers });
      const ok = r.reflections.filter((x: any) => x.lesson).length;
      const failed = r.reflections.length - ok;
      const msg = r.reflections.length ? t("lessonsWritten", { n: ok }) + (failed ? " " + t("lessonsFailed", { n: failed }) + ` (${r.reflections.find((x: any) => x.error)?.error ?? ""})` : "") : t("nobodyNew");
      setStatus(msg);
      announce(msg);
      await onDone();
      await loadSeats(file);
    } catch (ex: any) {
      setStatus(ex.message);
      announce(ex.message, true);
    }
    setBusy(false);
  };
  return (
    <details className="mt-3">
      <summary>{t("fromReplayTitle")}</summary>
      <p className="hint">{t("fromReplayHelp")}</p>
      <form onSubmit={run}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="field grow">
            <label htmlFor="replayFile">{t("fromReplayGame")}</label>
            <select
              id="replayFile"
              value={file}
              onChange={(e) => {
                setFile(e.target.value);
                setStatus("");
                void loadSeats(e.target.value);
              }}
            >
              <option value="">{t("fromReplayPick")}</option>
              {games.map((g) => (
                <option key={g.file} value={g.file}>
                  {formatDate(g.modified)} · {t(g.winner)} · {t("players", { n: g.players })}
                </option>
              ))}
            </select>
          </div>
          {file ? <WritersPicker id="replayWriters" value={writers} max={askable.length} onChange={setWriters} label={t("fromReplayCount")} /> : null}
        </div>
        {seats ? (
          <fieldset>
            <legend>{t("fromReplaySeats")}</legend>
            <ul className="m-0 list-none p-0">
              {seats.map((x) => (
                <li key={x.id} className="field-inline">
                  <input
                    type="checkbox"
                    id={`rs-${x.id}`}
                    disabled={!x.canAsk}
                    checked={chosen.includes(x.id)}
                    onChange={(e) => setChosen(e.target.checked ? [...chosen, x.id] : chosen.filter((c) => c !== x.id))}
                  />
                  <label htmlFor={`rs-${x.id}`}>
                    {x.name} ({x.id}), {roleName(x.role)}, {x.model}
                    {x.canAsk ? "" : ` · ${why(x)}`}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <button type="submit" className="btn-primary" disabled={!file || busy || !askable.length} aria-busy={busy || undefined}>
            {chosen.length ? t("writeLessonsChosen", { n: chosen.length }) : t("writeLessons")}
          </button>
          <span role="status" className="text-muted">
            {status}
          </span>
        </div>
      </form>
    </details>
  );
}

/** The start of a lesson on one line, for the list: CSS cuts it at the row's width, and this keeps a
 *  screen reader's name for the row short too. The dialog shows the whole lesson. */
const oneLine = (s: string, max = 140) => {
  const line = s.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max).trimEnd()}…` : line;
};

const roleTone = (team: string) => (team === "wolves" ? "wolf" : team === "neutral" ? "other" : "good");

/** Who wrote a lesson and how their game went: role and side, result, date, model. */
function MemoryMeta({ m }: { m: any }) {
  return (
    <span className="memory-meta">
      <span className={`sm-role ${roleTone(m.team)}`}>
        {ROLE_ICONS[m.role] || m.role === "villager" ? <Icon name={(ROLE_ICONS[m.role] ?? "role-villager") as IconName} /> : null}
        {roleName(m.role)}
        <span className="sr-only">, </span>
        <span className="font-normal">· {teamName(m.team)}</span>
      </span>
      <span className={m.won ? "text-ok" : "text-muted"}>
        {t(m.won ? "won" : "lost")}
        {m.pickedAs === "winner" ? ` (${t("winnersPick")})` : ""}
      </span>
      <span>{formatDate(m.createdAt)}</span>
      <span className="memory-model">{m.model}</span>
    </span>
  );
}

/**
 * One lesson in full, in a modal dialog. The native <dialog> opened with showModal() keeps focus inside it
 * (the rest of the page is inert), closes on Escape and is announced as a dialog by its heading.
 */
function MemoryDialog({ m, onClose, onDelete }: { m: any; onClose: () => void; onDelete: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="memory-dialog"
      aria-labelledby="memoryDialogTitle"
      aria-describedby="memoryDialogMeta"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="memory-dialog-body">
        <div className="flex items-start justify-between gap-3">
          <h3 id="memoryDialogTitle" className="text-lg">
            {t("memoryDialogTitle")}
          </h3>
          <button type="button" className="memory-x" aria-label={t("closeDialog")} onClick={onClose}>
            ×
          </button>
        </div>
        <p id="memoryDialogMeta" className="memory-dialog-meta">
          <MemoryMeta m={m} />
          <span className="block mt-1">{t("memoryGame", { players: m.players, days: m.days, lang: gameLangName(m.language) })}</span>
        </p>
        <div className="memory-lesson" lang={m.language} tabIndex={0} role="region" aria-label={t("colLesson")}>
          {m.lesson}
        </div>
        <div className="mt-3 flex flex-wrap justify-end gap-2.5">
          <button type="button" className="btn-danger" onClick={onDelete}>
            {t("deleteMemory")}
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            {t("closeDialog")}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Memories({ api, opts }: { api: Api; opts: any }) {
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setList((await api("/api/admin/memories")).memories);
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }, [api]);
  useEffect(() => {
    void load();
    window.addEventListener("werewolf:lessons", load);
    return () => window.removeEventListener("werewolf:lessons", load);
  }, [load]);
  const act = async (path: string, body: unknown, done: string) => {
    try {
      await api(path, body);
      await load();
      announce(done);
      focusSoon("refreshMemories");
    } catch (e: any) {
      announce(e.message, true);
    }
  };
  const [open, setOpen] = useState<any | null>(null);
  // Deleting takes focus to the row that moves into the deleted one's place (or the one before it), so
  // keyboard users stay in the list; with no rows left it goes to Refresh.
  const remove = async (m: any, i: number) => {
    const rest = (list ?? []).filter((x) => x.id !== m.id);
    const next = rest[Math.min(Math.max(i, 0), rest.length - 1)];
    setOpen(null);
    try {
      await api("/api/admin/memories/delete", { id: m.id });
      await load();
      announce(t("memoryDeleted"));
      focusSoon(next ? `mem-${next.id}` : "refreshMemories");
    } catch (e: any) {
      announce(e.message, true);
    }
  };
  // Closing the dialog puts focus back on the row that opened it.
  const closeDialog = (m: any) => {
    setOpen(null);
    focusSoon(`mem-${m.id}`);
  };
  const n = list ? list.length : opts.memoryCount || 0;
  // Tell the setup form how many memories there are, so its counters stay within them.
  useEffect(() => {
    if (list) window.dispatchEvent(new CustomEvent("werewolf:memory-count", { detail: list.length }));
  }, [list]);
  return (
    <Section id="memories" title={t("memoriesTitle")}>
      <p className="hint">{t("memoriesIntro")}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
        <button type="button" id="refreshMemories" onClick={load}>
          {t("refresh")}
        </button>
        <button type="button" className="btn-danger" disabled={!n} onClick={() => confirm(t("clearMemoriesConfirm", { n })) && act("/api/admin/memories/clear", {}, t("memoriesCleared"))}>
          {t("clearMemories")}
        </button>
      </div>
      <FromReplay api={api} onDone={load} />
      {error ? (
        <p className="error">{error}</p>
      ) : list && !list.length ? (
        <p className="text-muted">{t("noMemories")}</p>
      ) : list ? (
        <ul className="memory-list" aria-label={t("memoriesTitle")}>
          {list.map((m, i) => (
            <li key={m.id} className="memory-row">
              <button type="button" id={`mem-${m.id}`} className="memory-open" aria-haspopup="dialog" onClick={() => setOpen(m)}>
                <MemoryMeta m={m} />
                <span className="memory-preview">
                  <span className="sr-only">{t("colLesson")}: </span>
                  {oneLine(m.lesson)}
                </span>
              </button>
              <button
                type="button"
                className="btn-danger memory-delete"
                aria-label={t("deleteMemoryLabel", { date: formatDate(m.createdAt) })}
                onClick={() => remove(m, i)}
              >
                {t("deleteMemory")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {open ? <MemoryDialog m={open} onClose={() => closeDialog(open)} onDelete={() => remove(open, list?.findIndex((x) => x.id === open.id) ?? -1)} /> : null}
    </Section>
  );
}

// With the dev server (--dev), edits re-render in place and keep the page's state (React Fast Refresh).
const root = document.getElementById("root")!;
if (import.meta.hot) (import.meta.hot.data.root ??= createRoot(root)).render(<App />);
else createRoot(root).render(<App />);
