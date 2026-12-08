import { describe, expect, test } from "bun:test";
import { LLMAgent, partialJsonString } from "../src/agents/llm.ts";
import { PRESETS } from "../src/engine/config.ts";
import { Game, type Agent, type AgentResult, type DecideHooks, type SpeechStream } from "../src/engine/game.ts";
import type { DecisionRequest, PlayerView } from "../src/engine/types.ts";
import type { CompletionRequest, CompletionResult, LLMProvider } from "../src/providers/types.ts";
import { GameServer } from "../src/server.ts";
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
    const server = new GameServer({ config: {}, overrides: { bots: true, preset: "6", seed: 5 }, humanSeats: 6, turnSeconds: null });
    const tokens: string[] = [];
    for (const name of ["Ann", "Bob", "Cat", "Dan", "Eve", "Fay"]) {
      const res = await server.handle(new Request("http://x/api/join", { method: "POST", body: JSON.stringify({ name }) }));
      tokens.push(((await res.json()) as any).token);
    }
    server.start();
    const teams = tokens.map((tk) => (server.state(tk) as any).view.me.team as string);
    const wolfTok = tokens[teams.indexOf("wolves")]!;
    const villTok = tokens[teams.indexOf("village")]!;
    const wolfSeat = (server.state(wolfTok) as any).you.seat;

    const open = (q: string) => server.handle(new Request(`http://x/api/stream${q}`));
    const [w, v, sp] = await Promise.all([open(`?token=${wolfTok}`), open(`?token=${villTok}`), open("?spectate")]);
    expect(w.headers.get("content-type")).toContain("text/event-stream");
    expect((await open("?token=nope")).status).toBe(401);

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
});
