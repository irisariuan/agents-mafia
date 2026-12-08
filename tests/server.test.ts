import { describe, expect, test } from "bun:test";
import { MemoryStore } from "../src/memory.ts";
import { RoomServer, normalizeCode, type Room } from "../src/server.ts";

type Auth = { token?: string; host?: string; spectator?: string };

async function call(server: RoomServer, path: string, body?: unknown, auth: Auth = {}, base = "http://x") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (auth.token) headers["x-player-token"] = auth.token;
  if (auth.host) headers["x-host-key"] = auth.host;
  if (auth.spectator) headers["x-spectator-id"] = auth.spectator;
  const res = await server.handle(new Request(`${base}${path}`, body ? { method: "POST", body: JSON.stringify(body), headers } : { headers }));
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, data };
}

function botRoom(server: RoomServer, preset: string, humanSeats: number, extra: Partial<Parameters<RoomServer["create"]>[0]> = {}): Room {
  return server.create({ config: {}, overrides: { bots: true, preset, seed: 4 }, humanSeats, ...extra });
}

/** Play a person's seat by answering every turn with the first legal option. */
async function autoPlay(server: RoomServer, code: string, token: string, stop: () => boolean) {
  while (!stop()) {
    const { data } = await call(server, `/api/rooms/${code}/state`, undefined, { token });
    if (data.turn) {
      const r = data.turn.request;
      const decision: Record<string, unknown> = { notes: "my notes" };
      if (["speak", "last_words", "wolf_chat"].includes(r.kind)) decision.speech = "hello from a person";
      else if (r.kind === "witch_act") decision.action = "none";
      else if (r.kind === "raise_hand") decision.raise_hand = false;
      else if (r.kind === "interrupt") decision.interrupt = false;
      else if (r.kind === "wolf_self_destruct") decision.destruct = false;
      else if (r.kind === "sheriff_run") decision.run = false;
      else if (r.kind === "sheriff_withdraw") decision.withdraw = false;
      else if (r.kind === "sheriff_order") decision.direction = "clockwise";
      else if (r.kind === "cupid_link") Object.assign(decision, { target: r.options[0], second_target: r.options[1] });
      else decision.target = r.options[0];
      await call(server, `/api/rooms/${code}/act`, { turnId: data.turn.id, decision }, { token });
    }
    await new Promise((res) => setTimeout(res, 1));
  }
}

describe("rooms", () => {
  test("room codes are short, unambiguous and case-insensitive", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "6", 1);
    expect(room.code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
    expect(server.get(room.code.toLowerCase())).toBe(room);
    expect(normalizeCode(" ab-c 12 ")).toBe("ABC12");
    expect((await call(server, "/api/rooms/ZZZZZZ")).status).toBe(404);
  });

  test("several rooms run at once and don't see each other", async () => {
    const server = new RoomServer();
    const a = botRoom(server, "6", 1, { autoStart: true, turnSeconds: null });
    const b = botRoom(server, "6", 1, { autoStart: true, turnSeconds: null });
    expect(a.code).not.toBe(b.code);
    const ta = (await call(server, `/api/rooms/${a.code}/join`, { name: "Ann" })).data.token;
    const tb = (await call(server, `/api/rooms/${b.code}/join`, { name: "Ann" })).data.token;
    expect(a.status).toBe("running");
    expect(b.status).toBe("running");
    // A token is only good in its own room.
    expect((await call(server, `/api/rooms/${b.code}/state`, undefined, { token: ta })).status).toBe(401);
    expect((await call(server, `/api/rooms/${a.code}/state`, undefined, { token: ta })).data.view.me.name).toBe("Ann");
    expect((await call(server, `/api/rooms/${b.code}/state`, undefined, { token: tb })).status).toBe(200);
    server.shutdown();
  });

  test("join rules, host-only actions, and the host's settings", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "6", 2);
    const r = `/api/rooms/${room.code}`;
    expect((await call(server, `${r}/join`, { name: "" })).status).toBe(400);
    const ann = await call(server, `${r}/join`, { name: "Ann" });
    expect(ann.status).toBe(200);
    expect((await call(server, `${r}/join`, { name: "ann" })).status).toBe(409);
    expect((await call(server, `${r}/start`, {}, { host: "wrong" })).status).toBe(403);
    expect((await call(server, `${r}/settings`, { language: "ja" }, { token: ann.data.token })).status).toBe(403);
    expect((await call(server, `${r}/state`)).status).toBe(401);

    const set = await call(server, `${r}/settings`, { language: "ja", turnSeconds: 90, allowSpectators: false, humanSeats: 3 }, { host: room.hostKey });
    expect(set.status).toBe(200);
    expect(room.settings).toMatchObject({ language: "ja", turnSeconds: 90, allowSpectators: false, humanSeats: 3 });
    expect((await call(server, `${r}/settings`, { humanSeats: 0 }, { host: room.hostKey })).status).toBe(400);
    expect((await call(server, `${r}/spectate`)).status).toBe(403);

    const lobby = await call(server, r);
    expect(lobby.data.members.map((m: any) => m.name)).toEqual(["Ann"]);
    expect(lobby.data.isHost).toBe(false);
    expect(JSON.stringify(lobby.data)).not.toContain(ann.data.token);
    expect(JSON.stringify(lobby.data)).not.toContain(room.hostKey);
    expect((await call(server, r, undefined, { host: room.hostKey })).data.isHost).toBe(true);

    expect((await call(server, `${r}/start`, { language: "zh" }, { host: room.hostKey })).status).toBe(200);
    expect((await call(server, `${r}/join`, { name: "Late" })).status).toBe(409);
    expect((await call(server, `${r}/settings`, { language: "en" }, { host: room.hostKey })).status).toBe(409);
    expect(room.language).toBe("zh");
    server.shutdown();
  });

  test("people claim seats, can change or drop them, and the game puts them there", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "9", 3, { turnSeconds: null });
    const r = `/api/rooms/${room.code}`;
    const ann = (await call(server, `${r}/join`, { name: "Ann", seat: 7 })).data.token;
    expect((await call(server, `${r}/join`, { name: "Bob", seat: 7 })).status).toBe(409);
    expect((await call(server, `${r}/join`, { name: "Bob", seat: 99 })).status).toBe(400);
    const bob = (await call(server, `${r}/join`, { name: "Bob" })).data.token;
    expect((await call(server, `${r}/seat`, { seat: 7 }, { token: bob })).status).toBe(409);
    expect((await call(server, `${r}/seat`, { seat: 2 }, { token: bob })).data.seat).toBe(2);
    const cy = (await call(server, `${r}/join`, { name: "Cy", seat: 4 })).data.token;
    expect((await call(server, `${r}/seat`, { seat: null }, { token: cy })).data.seat).toBe(null);
    expect((await call(server, r)).data.members.map((m: any) => m.seat)).toEqual([7, 2, null]);

    await call(server, `${r}/start`, {}, { host: room.hostKey });
    const seatOf = async (token: string) => (await call(server, `${r}/state`, undefined, { token })).data.you.seat;
    expect(await seatOf(ann)).toBe("P7");
    expect(await seatOf(bob)).toBe("P2");
    expect(await seatOf(cy)).toMatch(/^P\d+$/);
    expect(["P7", "P2"]).not.toContain(await seatOf(cy));
    server.shutdown();
  });

  test("players can leave and the host can kick in the lobby; a kicked token stops working", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "6", 2);
    const r = `/api/rooms/${room.code}`;
    const ann = (await call(server, `${r}/join`, { name: "Ann" })).data;
    const bob = (await call(server, `${r}/join`, { name: "Bob" })).data;
    expect((await call(server, `${r}/join`, { name: "Cy" })).status).toBe(409);
    expect((await call(server, `${r}/kick`, { member: ann.id }, { token: bob.token })).status).toBe(403);
    expect((await call(server, `${r}/kick`, { member: ann.id }, { host: room.hostKey })).status).toBe(200);
    expect((await call(server, `${r}/state`, undefined, { token: ann.token })).status).toBe(401);
    expect((await call(server, `${r}/leave`, {}, { token: bob.token })).status).toBe(200);
    expect((await call(server, r)).data.members).toEqual([]);
    expect((await call(server, `${r}/join`, { name: "Ann" })).status).toBe(200);
    server.shutdown();
  });

  test("reconnecting: the same token picks up where the person left off, and presence is shown", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "6", 2, { turnSeconds: null });
    const r = `/api/rooms/${room.code}`;
    const ann = (await call(server, `${r}/join`, { name: "Ann" })).data.token;
    await call(server, `${r}/join`, { name: "Bob" });
    let members = (await call(server, r)).data.members;
    expect(members.every((m: any) => m.connected)).toBe(true);
    // Pretend Bob closed the tab a while ago.
    const realNow = Date.now;
    Date.now = () => realNow() + 60_000;
    try {
      await call(server, `${r}/state`, undefined, { token: ann });
      members = (await call(server, r)).data.members;
      expect(members.find((m: any) => m.name === "Ann").connected).toBe(true);
      expect(members.find((m: any) => m.name === "Bob").connected).toBe(false);
    } finally {
      Date.now = realNow;
    }
    await call(server, `${r}/start`, {}, { host: room.hostKey });
    const first = (await call(server, `${r}/state`, undefined, { token: ann })).data;
    const again = (await call(server, `${r}/state`, undefined, { token: ann })).data;
    expect(again.you.seat).toBe(first.you.seat);
    expect(again.view.me.role).toBe(first.view.me.role);
    server.shutdown();
  });

  test("two people play a full game with bots; each sees only their own view; spectators see public events", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "9", 2, { autoStart: true, turnSeconds: null });
    const r = `/api/rooms/${room.code}`;
    const ann = (await call(server, `${r}/join`, { name: "Ann" })).data.token;
    const bob = (await call(server, `${r}/join`, { name: "Bob" })).data.token;
    expect(room.status).toBe("running");

    const s = (await call(server, `${r}/state`, undefined, { token: ann })).data;
    expect(s.you.seat).toMatch(/^P\d+$/);
    expect(s.view.me.name).toBe("Ann");
    for (const p of s.view.players) expect(p).not.toHaveProperty("role");
    const otherAssignments = s.view.events.filter((e: any) => e.type === "role_assigned" && e.actor !== s.you.seat);
    expect(otherAssignments).toEqual([]);

    const spect = (await call(server, `${r}/spectate`, undefined, { spectator: "viewer-12345" })).data;
    expect(spect.events.every((e: any) => e.visibility.kind === "public")).toBe(true);
    expect(spect).not.toHaveProperty("view");
    expect((await call(server, r)).data.spectators).toBe(1);

    const done = () => room.status === "over";
    await Promise.all([autoPlay(server, room.code, ann, done), autoPlay(server, room.code, bob, done)]);
    const final = (await call(server, `${r}/state`, undefined, { token: bob })).data;
    expect(["village", "wolves", "draw"]).toContain(final.result.winner);
    const humanSeat = final.result.players.find((p: any) => p.name === "Bob");
    expect(humanSeat.agent).toBe("human/Bob");
    const speeches = final.result.events.filter((e: any) => e.type === "speech" && e.actor === humanSeat.id);
    expect(speeches.length).toBeGreaterThan(0);
    expect(final.result.brains[humanSeat.id].notebook).toBe("my notes");
  });

  test("an illegal move from a person is rejected with a reason", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "6", 1, { autoStart: true, turnSeconds: null });
    const r = `/api/rooms/${room.code}`;
    const tok = (await call(server, `${r}/join`, { name: "Cy" })).data.token;
    let turn: any;
    for (let i = 0; i < 200 && !turn; i++) {
      turn = (await call(server, `${r}/state`, undefined, { token: tok })).data.turn;
      if (!turn) await new Promise((res) => setTimeout(res, 2));
    }
    expect(turn).toBeTruthy();
    const bad = turn.request.options ? { target: "P99" } : { speech: "" };
    const res = await call(server, `${r}/act`, { turnId: turn.id, decision: bad }, { token: tok });
    expect(res.status).toBe(400);
    expect(res.data.error).toBeTruthy();
    server.shutdown();
  });

  test("a person who runs out of time gets the safe default move", async () => {
    const server = new RoomServer();
    const room = botRoom(server, "6", 1, { autoStart: true, turnSeconds: 0.01 });
    await call(server, `/api/rooms/${room.code}/join`, { name: "Slow" });
    for (let i = 0; i < 500 && room.status !== "over"; i++) await new Promise((res) => setTimeout(res, 20));
    expect(room.status).toBe("over");
  });
});

describe("memories in rooms", () => {
  test("each room collects end-of-game lessons with the server's memory settings", async () => {
    const store = new MemoryStore(null);
    const server = new RoomServer({ overrides: { bots: true }, open: true, memory: { store, settings: { agents: 2, each: 1 }, writers: 3 } });
    const made = (await call(server, "/api/rooms", { preset: "6", humanSeats: 1, name: "Ann" })).data;
    const room = server.get(made.code)!;
    await call(server, `/api/rooms/${made.code}/settings`, { turnSeconds: 0 }, { host: made.hostKey });
    room.start();
    await autoPlay(server, made.code, made.token, () => room.status === "over");
    for (let i = 0; i < 200 && room.lobby().reflecting; i++) await new Promise((r) => setTimeout(r, 5));
    const final = (await call(server, `/api/rooms/${made.code}/state`, undefined, { token: made.token })).data;
    expect(final.reflecting).toBe(false);
    // Scripted bots can't write lessons, so none are saved, but the room asked for them.
    expect(Array.isArray(final.result.reflections)).toBe(true);
  });
});

describe("memory writers setting", () => {
  test("defaults to the server's count; the host can change it from 0 to all", async () => {
    const store = new MemoryStore(null);
    const server = new RoomServer({ overrides: { bots: true }, open: true, memory: { store, settings: { agents: 0, each: 1 }, writers: 2 } });
    const made = (await call(server, "/api/rooms", { preset: "6", humanSeats: 1, name: "Ann" })).data;
    const room = server.get(made.code)!;
    expect(room.settings.memoryWriters).toBe(2);
    expect((await call(server, `/api/rooms/${made.code}/settings`, { memoryWriters: 999 }, { host: made.hostKey })).status).toBe(200);
    expect(room.settings.memoryWriters).toBe(999);
    expect((await call(server, `/api/rooms/${made.code}/settings`, { memoryWriters: -1 }, { host: made.hostKey })).status).toBe(400);
    expect((await call(server, `/api/rooms/${made.code}/settings`, { memoryWriters: 0, turnSeconds: 0 }, { host: made.hostKey })).status).toBe(200);
    room.start();
    await autoPlay(server, made.code, made.token, () => room.status === "over");
    const final = (await call(server, `/api/rooms/${made.code}/state`, undefined, { token: made.token })).data;
    expect(final.result.reflections).toBeUndefined();
  });
});

describe("creating rooms from the home page", () => {
  test("needs the create key unless the server is open; the creator becomes host and first player", async () => {
    const server = new RoomServer({ overrides: { bots: true }, createKey: "ck" });
    expect((await call(server, "/api/server")).data.open).toBe(false);
    expect((await call(server, "/api/rooms", { preset: "6", humanSeats: 2 })).status).toBe(403);
    expect((await call(server, "/api/rooms", { preset: "6", humanSeats: 2, createKey: "nope" })).status).toBe(403);
    expect((await call(server, "/api/rooms", { preset: "7x", humanSeats: 2, createKey: "ck" })).status).toBe(400);
    expect((await call(server, "/api/rooms", { preset: "6", humanSeats: 0, createKey: "ck" })).status).toBe(400);
    const made = await call(server, "/api/rooms", { preset: "6", humanSeats: 2, createKey: "ck", name: "Host", language: "ko" });
    expect(made.status).toBe(200);
    const { code, hostKey, token } = made.data;
    expect(token).toBeTruthy();
    const lobby = (await call(server, `/api/rooms/${code}/state`, undefined, { token, host: hostKey })).data;
    expect(lobby.isHost).toBe(true);
    expect(lobby.you.name).toBe("Host");
    expect(lobby.language).toBe("ko");
    expect(lobby.totalSeats).toBe(6);

    const open = new RoomServer({ overrides: { bots: true }, open: true });
    expect((await call(open, "/api/server")).data.open).toBe(true);
    expect((await call(open, "/api/rooms", { preset: "8", humanSeats: 1 })).status).toBe(200);
  });

  test("a bad host name doesn't leave an empty room behind", async () => {
    const server = new RoomServer({ overrides: { bots: true }, open: true });
    expect((await call(server, "/api/rooms", { preset: "6", humanSeats: 1, name: "<script>" })).status).toBe(400);
    expect(server.size).toBe(0);
  });

  test("the room limit holds, and finished or abandoned rooms are cleared", async () => {
    const server = new RoomServer({ overrides: { bots: true }, open: true, maxRooms: 2 });
    const a = botRoom(server, "6", 1);
    botRoom(server, "6", 1);
    expect((await call(server, "/api/rooms", { preset: "6", humanSeats: 1 })).status).toBe(503);
    server.sweep(Date.now() + 3 * 60 * 60 * 1000);
    expect(server.size).toBe(0);
    expect(server.get(a.code)).toBeUndefined();
  });

  test("invite links use the public URL, else a LAN address when the host is on localhost", async () => {
    const lan = new RoomServer({ lanUrls: ["http://192.168.1.5:3000"] });
    expect((await call(lan, "/api/server", undefined, {}, "http://localhost:3000")).data.inviteBase).toBe("http://192.168.1.5:3000");
    expect((await call(lan, "/api/server", undefined, {}, "http://game.example:3000")).data.inviteBase).toBe("http://game.example:3000");
    const pub = new RoomServer({ publicUrl: "https://wolf.example.org/", lanUrls: ["http://192.168.1.5:3000"] });
    expect((await call(pub, "/api/server", undefined, {}, "http://localhost:3000")).data.inviteBase).toBe("https://wolf.example.org");
  });

  test("oversized and malformed requests are refused", async () => {
    const server = new RoomServer({ open: true });
    const res = await server.handle(new Request("http://x/api/rooms", { method: "POST", body: "{nope", headers: { "content-type": "application/json" } }));
    expect(res.status).toBe(400);
    const big = await server.handle(new Request("http://x/api/rooms", { method: "POST", body: JSON.stringify({ name: "x".repeat(70000) }) }));
    expect(big.status).toBe(413);
  });
});
