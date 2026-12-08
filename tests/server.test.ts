import { describe, expect, test } from "bun:test";
import { GameServer } from "../src/server.ts";

async function call(server: GameServer, path: string, body?: unknown) {
  const res = await server.handle(
    new Request(`http://x${path}`, body ? { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
  );
  return { status: res.status, data: (await res.json()) as any };
}

/** Play a person's seat by answering every turn with the first legal option. */
async function autoPlay(server: GameServer, token: string, stop: () => boolean) {
  while (!stop()) {
    const { data } = await call(server, `/api/state?token=${token}`);
    if (data.turn) {
      const r = data.turn.request;
      const decision: Record<string, unknown> = { notes: "my notes" };
      if (["speak", "last_words", "wolf_chat"].includes(r.kind)) decision.speech = "hello from a person";
      else if (r.kind === "witch_act") decision.action = "none";
      else if (r.kind === "raise_hand") decision.raise_hand = false;
      else decision.target = r.options[0];
      await call(server, "/api/act", { token, turnId: data.turn.id, decision });
    }
    await new Promise((res) => setTimeout(res, 1));
  }
}

describe("people joining a game", () => {
  test("lobby, join rules, host start", async () => {
    const server = new GameServer({ config: {}, overrides: { bots: true, preset: "6", seed: 2 }, humanSeats: 2 });
    expect((await call(server, "/api/join", { name: "" })).status).toBe(400);
    const a = await call(server, "/api/join", { name: "Ann" });
    expect(a.status).toBe(200);
    expect((await call(server, "/api/join", { name: "ann" })).status).toBe(409);
    expect((await call(server, "/api/start", { hostKey: "wrong" })).status).toBe(403);
    expect((await call(server, `/api/state?token=nope`)).status).toBe(401);
    const lobby = await call(server, "/api/lobby");
    expect(lobby.data.joined).toEqual(["Ann"]);
    expect((await call(server, "/api/start", { hostKey: server.hostKey, language: "zh" })).status).toBe(200);
    expect((await call(server, "/api/join", { name: "Late" })).status).toBe(409);
    expect(server.language).toBe("zh");
    server.shutdown();
  });

  test("two people play a full game with bots; each sees only their own view", async () => {
    const server = new GameServer({ config: {}, overrides: { bots: true, preset: "9", seed: 4 }, humanSeats: 2, autoStart: true, turnSeconds: null });
    const ann = (await call(server, "/api/join", { name: "Ann" })).data.token;
    const bob = (await call(server, "/api/join", { name: "Bob" })).data.token;
    expect(server.status).toBe("running");

    const s = (await call(server, `/api/state?token=${ann}`)).data;
    expect(s.you.seat).toMatch(/^P\d+$/);
    expect(s.view.me.name).toBe("Ann");
    for (const p of s.view.players) expect(p).not.toHaveProperty("role");
    const otherAssignments = s.view.events.filter((e: any) => e.type === "role_assigned" && e.actor !== s.you.seat);
    expect(otherAssignments).toEqual([]);

    const spect = (await call(server, "/api/spectate")).data;
    expect(spect.events.every((e: any) => e.visibility.kind === "public")).toBe(true);

    const done = () => server.status === "over";
    await Promise.all([autoPlay(server, ann, done), autoPlay(server, bob, done)]);
    const final = (await call(server, `/api/state?token=${bob}`)).data;
    expect(["village", "wolves", "draw"]).toContain(final.result.winner);
    const humanSeat = final.result.players.find((p: any) => p.name === "Bob");
    expect(humanSeat.agent).toBe("human/Bob");
    const speeches = final.result.events.filter((e: any) => e.type === "speech" && e.actor === humanSeat.id);
    expect(speeches.length).toBeGreaterThan(0);
    expect(final.result.brains[humanSeat.id].notebook).toBe("my notes");
  });

  test("an illegal move from a person is rejected with a reason", async () => {
    const server = new GameServer({ config: {}, overrides: { bots: true, preset: "6", seed: 9 }, humanSeats: 1, autoStart: true, turnSeconds: null });
    const tok = (await call(server, "/api/join", { name: "Cy" })).data.token;
    let turn: any;
    for (let i = 0; i < 200 && !turn; i++) {
      turn = (await call(server, `/api/state?token=${tok}`)).data.turn;
      if (!turn) await new Promise((r) => setTimeout(r, 2));
    }
    expect(turn).toBeTruthy();
    const bad = turn.request.options ? { target: "P99" } : { speech: "" };
    const res = await call(server, "/api/act", { token: tok, turnId: turn.id, decision: bad });
    expect(res.status).toBe(400);
    expect(res.data.error).toBeTruthy();
    server.shutdown();
  });

  test("a person who runs out of time gets the safe default move", async () => {
    const server = new GameServer({ config: {}, overrides: { bots: true, preset: "6", seed: 9 }, humanSeats: 1, autoStart: true, turnSeconds: 0.01 });
    await call(server, "/api/join", { name: "Slow" });
    for (let i = 0; i < 500 && server.status !== "over"; i++) await new Promise((r) => setTimeout(r, 20));
    expect(server.status).toBe("over");
  });
});
