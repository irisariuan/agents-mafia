import { describe, expect, test } from "bun:test";
import { LLMAgent, partialJsonString } from "../src/agents/llm.ts";
import { PRESETS } from "../src/engine/config.ts";
import { Game, type Agent, type AgentResult, type DecideHooks, type DraftStream, type SpeechStream } from "../src/engine/game.ts";
import type { DecisionRequest, PlayerView } from "../src/engine/types.ts";
import type { CompletionRequest, CompletionResult, LLMProvider } from "../src/providers/types.ts";
import { RoomServer } from "../src/server.ts";
import { defaultMove } from "./helpers.ts";

describe("partialJsonString", () => {
  const full = JSON.stringify({ assessment: 'I think "speech": is a trap', notes: "P3 lies", speech: 'Hi "all",\nI\'m é \\ sure' });
  test("reads a field that is still arriving", () => {
    expect(partialJsonString(full.slice(0, 20), "speech")).toBeNull();
    const cut = full.indexOf("all", full.indexOf('"speech"')) + 3;
    expect(partialJsonString(full.slice(0, cut), "speech")).toBe("Hi \"all");
    expect(partialJsonString(full, "speech")).toBe('Hi "all",\nI\'m é \\ sure');
  });
  test("stops before a cut-off escape", () => {
    expect(partialJsonString('{"speech":"ab\\', "speech")).toBe("ab");
    expect(partialJsonString('{"speech":"ab\\u00', "speech")).toBe("ab");
  });
});

/** A provider that streams its reply a few characters at a time. */
class StreamingProvider implements LLMProvider {
  readonly name = "fake";
  readonly type = "openai" as const;
  constructor(private reply: string) {}
  async listModels() {
    return [];
  }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    if (req.onText) for (let i = 0; i < this.reply.length; i += 3) req.onText(this.reply.slice(i, i + 3));
    return { text: this.reply, model: req.model };
  }
}

describe("LLM agent streaming", () => {
  test("streams only the speech, never the assessment or notes", async () => {
    const reply = JSON.stringify({ assessment: "P2 is the wolf, keep it quiet", notes: "secret notes", speech: "Good morning, everyone. I have a feeling about P4." });
    const agent = new LLMAgent({ provider: new StreamingProvider(reply), model: "m" });
    const seen: string[] = [];
    const game = new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => agent), seed: 1 });
    const view = game.viewFor("P1");
    const req: DecisionRequest = { kind: "speak", day: 1, prompt: "Speak." };
    const res = await agent.decide(view, req, { onSpeech: (t) => seen.push(t) });
    expect(res.decision.speech).toBe("Good morning, everyone. I have a feeling about P4.");
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.at(-1)).toBe(res.decision.speech!);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!.startsWith(seen[i - 1]!)).toBe(true);
    for (const s of seen) {
      expect(s).not.toContain("secret");
      expect(s).not.toContain("keep it quiet");
    }
  });

  test("no hooks means no streaming request", async () => {
    let asked = false;
    const provider: LLMProvider = {
      name: "fake",
      type: "openai",
      listModels: async () => [],
      complete: async (req) => {
        asked = !!req.onText;
        return { text: JSON.stringify({ speech: "hi" }), model: "m" };
      },
    };
    const agent = new LLMAgent({ provider, model: "m" });
    const game = new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => agent), seed: 1 });
    await agent.decide(game.viewFor("P1"), { kind: "speak", day: 1, prompt: "Speak." });
    expect(asked).toBe(false);
  });
});

/** Streams every speech in two pieces. */
class TypingAgent implements Agent {
  readonly label = "test/typing";
  async decide(view: PlayerView, req: DecisionRequest, hooks?: DecideHooks): Promise<AgentResult> {
    const d = defaultMove(view, req);
    if (d.speech !== undefined) {
      d.speech = `${req.kind} from ${view.me.id}`;
      hooks?.onSpeech?.(d.speech.slice(0, 4));
      hooks?.onSpeech?.(d.speech);
    }
    return { decision: d };
  }
}

describe("game speech streams", () => {
  test("wolf chat streams to wolves only; day speeches to everyone; each ends with done", async () => {
    const game = new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => new TypingAgent()), seed: 3, rules: { maxDays: 1 } });
    const streams: SpeechStream[] = [];
    game.onStream((s) => streams.push(s));
    await game.run();
    const wolf = streams.filter((s) => s.kind === "wolf_chat");
    const day = streams.filter((s) => s.kind === "speak");
    expect(wolf.length).toBeGreaterThan(0);
    expect(day.length).toBeGreaterThan(0);
    for (const s of wolf) expect(s.visibility).toEqual({ kind: "team", team: "wolves" });
    for (const s of day) expect(s.visibility).toEqual({ kind: "public" });
    const firstSpeaker = day[0]!.actor;
    const own = day.filter((s) => s.actor === firstSpeaker).slice(0, 3);
    expect(own.map((s) => s.done)).toEqual([false, false, true]);
    expect(own[0]!.text).toBe("spea");
  });
});

async function readFor(res: Response, ms: number): Promise<string> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let out = "";
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = await Promise.race([reader.read(), new Promise<null>((ok) => setTimeout(() => ok(null), end - Date.now()))]);
    if (!r || r.done) break;
    out += dec.decode(r.value);
  }
  await reader.cancel().catch(() => {});
  return out;
}

function events(text: string) {
  return text
    .split("\n\n")
    .map((block) => {
      const ev = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      return ev && data ? { event: ev, data: JSON.parse(data) } : null;
    })
    .filter(Boolean) as { event: string; data: any }[];
}

describe("server-sent events", () => {
  test("each viewer gets their own snapshots and only the speeches they may see", async () => {
    const rooms = new RoomServer();
    const server = rooms.create({ config: {}, overrides: { bots: true, preset: "6", seed: 5 }, humanSeats: 6, turnSeconds: null });
    const base = `http://x/api/rooms/${server.code}`;
    const tokens: string[] = [];
    for (const name of ["Ann", "Bob", "Cat", "Dan", "Eve", "Fay"]) {
      const res = await rooms.handle(new Request(`${base}/join`, { method: "POST", body: JSON.stringify({ name }) }));
      tokens.push(((await res.json()) as any).token);
    }
    server.start();
    const teams = tokens.map((tk) => (server.state(tk) as any).view.me.team as string);
    const wolfTok = tokens[teams.indexOf("wolves")]!;
    const villTok = tokens[teams.indexOf("village")]!;
    const wolfSeat = (server.state(wolfTok) as any).you.seat;

    // Tokens go in a header, as the page sends them with fetch.
    const open = (token?: string, q = "") => rooms.handle(new Request(`${base}/stream${q}`, { headers: token ? { "x-player-token": token } : {} }));
    const [w, v, sp] = await Promise.all([open(wolfTok), open(villTok), open(undefined, "?spectate")]);
    expect(w.headers.get("content-type")).toContain("text/event-stream");
    expect((await open("nope")).status).toBe(401);
    // A token from this room doesn't open a stream in another room.
    const other = rooms.create({ config: {}, overrides: { bots: true, preset: "6" }, humanSeats: 1 });
    expect((await rooms.handle(new Request(`http://x/api/rooms/${other.code}/stream`, { headers: { "x-player-token": wolfTok } }))).status).toBe(401);

    const push = (s: Partial<SpeechStream>) =>
      (server as any).onSpeech({ actor: wolfSeat, speaker: "X", kind: "wolf_chat", day: 1, visibility: { kind: "team", team: "wolves" }, text: "", done: false, ...s });
    setTimeout(() => {
      push({ text: "kill P" });
      push({ text: "kill P2 tonight" });
      push({ kind: "speak", visibility: { kind: "public" }, text: "good morning" });
    }, 20);
    const [wt, vt, st] = await Promise.all([readFor(w, 300), readFor(v, 300), readFor(sp, 300)]);
    const wolfEv = events(wt), villEv = events(vt), specEv = events(st);

    // Everyone gets a first snapshot, scoped to them.
    expect(wolfEv[0]!.event).toBe("state");
    expect(wolfEv[0]!.data.view.me.team).toBe("wolves");
    expect(villEv[0]!.data.view.me.team).toBe("village");
    expect(specEv[0]!.data.events.every((e: any) => e.visibility.kind === "public")).toBe(true);

    const speech = (list: typeof wolfEv) => list.filter((e) => e.event === "speech").map((e) => e.data.text);
    // Updates close together are merged: the wolf sees the latest wolf-chat text, not every piece.
    expect(speech(wolfEv)).toContain("kill P2 tonight");
    expect(speech(wolfEv)).not.toContain("kill P");
    expect(speech(wolfEv)).toContain("good morning");
    expect(speech(villEv)).toEqual(["good morning"]);
    expect(speech(specEv)).toEqual(["good morning"]);
    server.shutdown();
    server.closeStreams();
  });

  test("lobby streams push joins and presence; a removed player's stream is told and closed", async () => {
    const rooms = new RoomServer();
    const room = rooms.create({ config: {}, overrides: { bots: true, preset: "6" }, humanSeats: 3 });
    const base = `http://x/api/rooms/${room.code}`;
    const join = async (name: string) => ((await (await rooms.handle(new Request(`${base}/join`, { method: "POST", body: JSON.stringify({ name }) }))).json()) as any);
    const ann = await join("Ann");
    const hostStream = await rooms.handle(new Request(`${base}/stream`, { headers: { "x-host-key": room.hostKey } }));
    const annStream = await rooms.handle(new Request(`${base}/stream`, { headers: { "x-player-token": ann.token } }));
    setTimeout(async () => {
      await join("Bob");
      room.kick(ann.id);
    }, 20);
    const [ht, at] = await Promise.all([readFor(hostStream, 300), readFor(annStream, 300)]);
    const host = events(ht).filter((e) => e.event === "state");
    expect(host[0]!.data.isHost).toBe(true);
    expect(host.some((e) => e.data.members.some((m: any) => m.name === "Bob"))).toBe(true);
    expect(host.at(-1)!.data.members.map((m: any) => m.name)).toEqual(["Bob"]);
    const annEv = events(at).filter((e) => e.event === "state");
    expect(annEv[0]!.data.members.find((m: any) => m.name === "Ann").connected).toBe(true);
    expect(annEv.at(-1)!.data.error).toContain("Unknown player");
    room.closeStreams();
  });
});

describe("decision drafts (moderator view)", () => {
  test("every decision announces itself; LLM drafts carry the raw reply and thinking", async () => {
    const reply = JSON.stringify({ assessment: "P2 looks off", notes: "n", speech: "Hello there." });
    const provider: LLMProvider = {
      name: "fake",
      type: "openai",
      listModels: async () => [],
      complete: async (req) => {
        req.onThinking?.("considering ");
        req.onThinking?.("P2");
        if (req.onText) for (let i = 0; i < reply.length; i += 5) req.onText(reply.slice(i, i + 5));
        return { text: reply, model: "m" };
      },
    };
    // Thinking text reaches the draft only when the seat shows thinking (off by default).
    const agent = new LLMAgent({ provider, model: "m", showThinking: true });
    const game = new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => agent), seed: 1 });
    const seen: { text: string; thinking: string }[] = [];
    await agent.decide(game.viewFor("P1"), { kind: "vote", day: 1, prompt: "Vote.", options: ["P2"] }, { onDraft: (d) => seen.push(d) });
    expect(seen.some((d) => d.thinking === "considering P2")).toBe(true);
    expect(seen.at(-1)!.text).toBe(reply);
    const quiet: { text: string; thinking: string }[] = [];
    await new LLMAgent({ provider, model: "m" }).decide(game.viewFor("P1"), { kind: "vote", day: 1, prompt: "Vote.", options: ["P2"] }, { onDraft: (d) => quiet.push(d) });
    expect(quiet.every((d) => d.thinking === "")).toBe(true);
    expect(quiet.at(-1)!.text).toBe(reply);

    const g2 = new Game({ roles: PRESETS["6"]!.roles, agents: Array.from({ length: 6 }, () => new TypingAgent()), seed: 2, rules: { maxDays: 1 } });
    const drafts: DraftStream[] = [];
    g2.onDraft((d) => drafts.push(d));
    await g2.run();
    const starts = drafts.filter((d) => !d.done && !d.text);
    const ends = drafts.filter((d) => d.done);
    expect(starts.length).toBeGreaterThan(0);
    expect(starts.length).toBe(ends.length);
  });

  test("drafts go only to the moderator stream", async () => {
    const rooms = new RoomServer();
    const server = rooms.create({ config: {}, overrides: { bots: true, preset: "6", seed: 5 }, humanSeats: 1, turnSeconds: null });
    const base = `http://x/api/rooms/${server.code}`;
    const tok = ((await (await rooms.handle(new Request(`${base}/join`, { method: "POST", body: JSON.stringify({ name: "Ann" }) }))).json()) as any).token;
    server.start();
    const mod = server.stream({ kind: "moderator" });
    const [s, p] = await Promise.all([
      rooms.handle(new Request(`${base}/stream?spectate`)),
      rooms.handle(new Request(`${base}/stream`, { headers: { "x-player-token": tok } })),
    ]);
    setTimeout(() => (server as any).onDraft({ actor: "P1", speaker: "X", kind: "vote", day: 1, text: '{"assessment":"secret"', thinking: "", done: false }), 20);
    const [mt, st, pt] = await Promise.all([readFor(mod, 400), readFor(s, 400), readFor(p, 400)]);
    expect(events(mt).some((e) => e.event === "draft" && e.data.text.includes("secret"))).toBe(true);
    expect(st).not.toContain("draft");
    expect(pt).not.toContain("secret");
    server.shutdown();
    server.closeStreams();
  });
});
