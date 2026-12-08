import { afterEach, describe, expect, test } from "bun:test";
import { HumanAgent } from "../src/agents/human.ts";
import { Game } from "../src/engine/game.ts";
import { translator } from "../src/engine/i18n.ts";
import type { RoleName } from "../src/engine/types.ts";
import { CONNECTED_MS, RoomServer, type Room } from "../src/server.ts";
import { STAND_IN_BOT, standInModels } from "../src/setup.ts";
import { UI } from "../ui/lib/strings.ts";
import { ScriptAgent } from "./helpers.ts";

type Auth = { token?: string; host?: string };

async function call(server: RoomServer, path: string, body?: unknown, auth: Auth = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (auth.token) headers["x-player-token"] = auth.token;
  if (auth.host) headers["x-host-key"] = auth.host;
  const res = await server.handle(new Request(`http://x${path}`, body ? { method: "POST", body: JSON.stringify(body), headers } : { headers }));
  return { status: res.status, data: (await res.json()) as any };
}

const realNow = Date.now;
afterEach(() => {
  Date.now = realNow;
});
/** Move the clock forward, as if this much time passed with nobody checking in. */
function later(ms: number) {
  const base = realNow() + ms;
  const start = realNow();
  Date.now = () => base + (realNow() - start);
}

async function until(cond: () => boolean, ms = 15000) {
  const end = realNow() + ms;
  while (!cond()) {
    if (realNow() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** Waits until the person owes a move, then returns it. */
async function turnOf(server: RoomServer, code: string, token: string) {
  let turn: any;
  for (let i = 0; i < 2000 && !turn; i++) {
    turn = (await call(server, `/api/rooms/${code}/state`, undefined, { token })).data.turn;
    if (!turn) await new Promise((r) => setTimeout(r, 2));
  }
  return turn;
}

function room(server: RoomServer, extra: Partial<Parameters<RoomServer["create"]>[0]> = {}): Room {
  return server.create({ config: {}, overrides: { bots: true, preset: "6", seed: 11 }, humanSeats: 2, turnSeconds: null, ...extra });
}

const deal: RoleName[] = ["werewolf", "seer", "witch", "guard", "villager", "villager"];

describe("a seat's AI stand-in", () => {
  test("gets the move the person owed, from the same view, with the person's own notes", async () => {
    const roles: Record<string, number> = {};
    for (const r of deal) roles[r] = (roles[r] ?? 0) + 1;
    const human = new HumanAgent("Ann", null);
    const agents = [human, ...deal.slice(1).map(() => new ScriptAgent())];
    const game = new Game({ roles, agents, deal, seed: 3, rules: { maxDays: 2 }, names: ["Ann", "Bo", "Cy", "Di", "Ed", "Fy"] });
    const run = game.run();
    // Ann is the wolf: her first move is the night kill. She writes a note with it, then leaves.
    await until(() => human.currentTurn() !== null);
    const first = human.currentTurn()!;
    human.submit(first.id, { target: first.request.options![0], notes: "P3 claims seer, watch them" });
    await until(() => human.currentTurn() !== null);
    const stand = new ScriptAgent();
    human.takeOver(stand);
    expect(human.away).toBe(true);
    expect(human.currentTurn()).toBeNull();
    await until(() => stand.views.length > 0);
    const { view } = stand.views[0]!;
    expect(view.me.id).toBe("P1");
    expect(view.me.role).toBe("werewolf");
    expect(view.notebook).toBe("P3 claims seer, watch them");
    for (const p of view.players) expect(p).not.toHaveProperty("role");
    game.noteStandIn("P1", true);
    human.handBack();
    expect(human.away).toBe(false);
    // The next move is the person's again.
    await until(() => human.currentTurn() !== null || stand.views.length > 3);
    human.cancel();
    game.stop();
    await run.catch(() => {});
    const r = game.result();
    expect(r.brains.P1!.entries.some((e) => e.standIn)).toBe(true);
    const note = r.events.find((e) => e.type === "stand_in")!;
    expect(note.visibility.kind).toBe("public");
    expect(note.text).toContain("Ann (P1)");
  });
});

describe("rooms with AI stand-ins", () => {
  test("someone disconnected past the grace period is played by an AI until they come back", async () => {
    const server = new RoomServer();
    const r = room(server, { standIn: { seconds: 30 } });
    const base = `/api/rooms/${r.code}`;
    const ann = (await call(server, `${base}/join`, { name: "Ann" })).data.token;
    const bob = (await call(server, `${base}/join`, { name: "Bob" })).data.token;
    await call(server, `${base}/start`, {}, { host: r.hostKey });
    const seat = (await call(server, `${base}/state`, undefined, { token: ann })).data.you.seat;

    // Within the grace period nothing changes.
    later(20_000);
    (r as any).checkPresence();
    expect(r.lobby().standIns).toEqual([]);

    // Past it, both are taken over (neither page checked in).
    later(31_000);
    (r as any).checkPresence();
    const lobby = (await call(server, base)).data;
    expect(lobby.standIns.length).toBe(2);
    expect(lobby.members.every((m: any) => m.standIn)).toBe(true);

    // Ann's page reconnects: her seat is hers again, and everyone is told.
    const back = (await call(server, `${base}/state`, undefined, { token: ann })).data;
    expect(back.you.away).toBeNull();
    expect(back.standIns).not.toContain(seat);
    const notes = back.view.events.filter((e: any) => e.type === "stand_in" && e.actor === seat);
    expect(notes.map((e: any) => e.data.standIn)).toEqual([true, false]);

    // Bob never comes back: the AI plays his seat to the end of the game; Ann's moves are still hers.
    Date.now = realNow;
    void bob;
    const stop = () => r.status === "over";
    const play = (async () => {
      while (!stop()) {
        const { data } = await call(server, `${base}/state`, undefined, { token: ann });
        if (data.turn) {
          const k = data.turn.request.kind;
          const d: any = { notes: "x" };
          if (["speak", "last_words", "wolf_chat"].includes(k)) d.speech = "hi";
          else if (k === "witch_act") d.action = "none";
          else if (k === "raise_hand") d.raise_hand = false;
          else if (k === "interrupt") d.interrupt = false;
          else if (k === "wolf_self_destruct") d.destruct = false;
          else d.target = data.turn.request.options?.[0] ?? null;
          await call(server, `${base}/act`, { turnId: data.turn.id, decision: d }, { token: ann });
        }
        await new Promise((res) => setTimeout(res, 1));
      }
    })();
    await play;
    const final = (await call(server, `${base}/state`, undefined, { token: ann })).data.result;
    const bobSeat = final.players.find((p: any) => p.name === "Bob").id;
    const bobMoves = final.brains[bobSeat].entries;
    expect(bobMoves.filter((e: any) => !e.standIn && !e.fallback).length).toBe(0);
    expect(bobMoves.filter((e: any) => e.standIn).length).toBeGreaterThan(0);
    expect(final.brains[seat].entries.some((e: any) => !e.standIn && e.notes === "x")).toBe(true);
    server.shutdown();
  });

  test("leaving mid-game hands the seat to the AI at once; the person can take it back", async () => {
    const server = new RoomServer();
    const r = room(server);
    const base = `/api/rooms/${r.code}`;
    const ann = (await call(server, `${base}/join`, { name: "Ann" })).data.token;
    await call(server, `${base}/join`, { name: "Bob" });
    await call(server, `${base}/start`, {}, { host: r.hostKey });
    const left = await call(server, `${base}/leave`, {}, { token: ann });
    expect(left.data.standIn).toBe(true);
    // Still in the room, still sees their own seat, but an AI plays it, even while their page is open.
    let st = (await call(server, `${base}/state`, undefined, { token: ann })).data;
    expect(st.you.away).toBe("quit");
    expect(st.turn ?? null).toBeNull();
    expect(st.standIns).toContain(st.you.seat);
    expect((await call(server, `${base}/reclaim`, {}, { token: ann })).status).toBe(200);
    st = (await call(server, `${base}/state`, undefined, { token: ann })).data;
    expect(st.you.away).toBeNull();
    expect(st.standIns).not.toContain(st.you.seat);
    server.shutdown();
  });

  test("the host can turn stand-ins off: then a seat only times out to the default move", async () => {
    const server = new RoomServer();
    const r = room(server, { humanSeats: 1 });
    const base = `/api/rooms/${r.code}`;
    const ann = (await call(server, `${base}/join`, { name: "Ann" })).data.token;
    expect((await call(server, `${base}/settings`, { aiTakeover: false }, { host: r.hostKey })).status).toBe(200);
    await call(server, `${base}/start`, {}, { host: r.hostKey });
    await call(server, `${base}/leave`, {}, { token: ann });
    later(10 * 60_000);
    (r as any).checkPresence();
    expect(r.lobby().standIns).toEqual([]);
    expect((await turnOf(server, r.code, ann))).toBeTruthy();
    server.shutdown();
  });

  test("host settings: grace period, model choices, validation", async () => {
    const server = new RoomServer();
    const r = server.create({
      config: { defaultModel: "openai/gpt-x", players: [{ model: "anthropic/claude-x" }, { model: "anthropic/claude-x" }] },
      overrides: { preset: "6" },
      humanSeats: 1,
    });
    const base = `/api/rooms/${r.code}`;
    expect(r.settings).toMatchObject({ aiTakeover: true, takeoverSeconds: 60, takeoverModel: "" });
    const host = (await call(server, base, undefined, { host: r.hostKey })).data;
    expect(host.takeoverModels).toEqual(["anthropic/claude-x", "openai/gpt-x", STAND_IN_BOT]);
    // Players don't get the model list.
    expect((await call(server, base)).data.takeoverModels).toBeUndefined();
    expect((await call(server, `${base}/settings`, { takeoverModel: "evil/model" }, { host: r.hostKey })).status).toBe(400);
    expect((await call(server, `${base}/settings`, { takeoverSeconds: 9999 }, { host: r.hostKey })).status).toBe(400);
    const ok = await call(server, `${base}/settings`, { takeoverModel: "bot", takeoverSeconds: 15 }, { host: r.hostKey });
    expect(ok.data.settings).toMatchObject({ takeoverModel: "bot", takeoverSeconds: 15 });
    expect(standInModels({}, { bots: true })).toEqual([STAND_IN_BOT]);
    expect(CONNECTED_MS).toBeLessThan(15_000);
  });
});

describe("taking over an AI seat", () => {
  test("someone new asks for an AI seat, sees only public events while waiting, and gets the seat with its notes when the round ends", async () => {
    const server = new RoomServer();
    const r = room(server, { humanSeats: 1 });
    const base = `/api/rooms/${r.code}`;
    const ann = (await call(server, `${base}/join`, { name: "Ann" })).data.token;
    await call(server, `${base}/start`, {}, { host: r.hostKey });
    // The game waits on Ann now, mid-phase.
    expect(await turnOf(server, r.code, ann)).toBeTruthy();
    const lobby = (await call(server, base)).data;
    const annSeat = (await call(server, `${base}/state`, undefined, { token: ann })).data.you.seat;
    const open: { id: string }[] = lobby.openSeats;
    expect(open.length).toBeGreaterThan(0);
    expect(open.map((x) => x.id)).not.toContain(annSeat);
    const seat = open[0]!.id;

    // Ann already has a seat (she knows its secrets), so she can't take another.
    expect((await call(server, `${base}/takeover`, { seat }, { token: ann })).status).toBe(409);
    // A name of a seat at the table is taken.
    const tableName = r.lobby().openSeats[0]!.name;
    expect((await call(server, `${base}/takeover`, { name: tableName, seat })).status).toBe(409);
    expect((await call(server, `${base}/takeover`, { name: "Zed", seat: "P99" })).status).toBe(409);

    const asked = await call(server, `${base}/takeover`, { name: "Zed", seat });
    expect(asked.status).toBe(200);
    const zed = asked.data.token as string;
    expect(zed).toBeTruthy();
    // One request per seat.
    expect((await call(server, `${base}/takeover`, { name: "Yu", seat })).status).toBe(409);
    expect(r.lobby().openSeats.map((x) => x.id)).not.toContain(seat);

    // Waiting: no seat yet, nothing but public events, and not before the round ends.
    let st = (await call(server, `${base}/state`, undefined, { token: zed })).data;
    expect(st.you).toMatchObject({ seat: null, pendingSeat: seat, canTakeOver: true });
    expect(st.view).toBeUndefined();
    expect(st.events.every((e: any) => e.visibility.kind === "public")).toBe(true);

    // The round ends (the engine calls this between night and day).
    (r as any).handOverSeats();
    st = (await call(server, `${base}/state`, undefined, { token: zed })).data;
    expect(st.you).toMatchObject({ seat, pendingSeat: null, canTakeOver: false });
    expect(st.view.me.id).toBe(seat);
    expect(st.notes).toBe(st.view.notebook);
    const handover = (r as any).game.result().events.find((e: any) => e.type === "seat_handover");
    expect(handover).toMatchObject({ actor: seat, visibility: { kind: "public" }, data: { by: "Zed" } });
    expect(handover.text).toContain("Zed");
    // Having played a seat, Zed can't ask for another.
    const other = r.lobby().openSeats[0]!.id;
    expect((await call(server, `${base}/takeover`, { seat: other }, { token: zed })).status).toBe(409);
    server.shutdown();
  });

  test("a stand-in seat can be taken over when the round ends; the person who left keeps watching", async () => {
    const server = new RoomServer();
    const r = room(server, { humanSeats: 2 });
    const base = `/api/rooms/${r.code}`;
    const ann = (await call(server, `${base}/join`, { name: "Ann" })).data.token;
    const bob = (await call(server, `${base}/join`, { name: "Bob" })).data.token;
    await call(server, `${base}/start`, {}, { host: r.hostKey });
    const annSeat = (await call(server, `${base}/state`, undefined, { token: ann })).data.you.seat;
    await call(server, `${base}/leave`, {}, { token: ann });
    const zed = (await call(server, `${base}/takeover`, { name: "Zed", seat: annSeat })).data.token as string;
    expect(zed).toBeTruthy();
    // Bob leaves too, so the AIs play on until the round ends and the seat changes hands.
    await call(server, `${base}/leave`, {}, { token: bob });
    await until(() => r.status !== "running" || r.lobby().members.some((m) => m.name === "Zed" && m.seatId === annSeat));
    expect(r.status).toBe("running");
    const st = (await call(server, `${base}/state`, undefined, { token: ann })).data;
    expect(st.you).toMatchObject({ seat: null, lostSeat: true, canTakeOver: false });
    expect(st.view).toBeUndefined();
    expect(r.lobby().standIns).not.toContain(annSeat);
    // Ann can't come back to a seat that is now Zed's.
    await call(server, `${base}/reclaim`, {}, { token: ann });
    expect(r.lobby().members.find((m) => m.name === "Zed")!.seatId).toBe(annSeat);
    server.shutdown();
  });

  test("the host can turn it off, and a request can be cancelled", async () => {
    const server = new RoomServer();
    const r = room(server, { humanSeats: 1 });
    const base = `/api/rooms/${r.code}`;
    const ann = (await call(server, `${base}/join`, { name: "Ann" })).data.token;
    expect(r.settings.seatTakeover).toBe(true);
    await call(server, `${base}/start`, {}, { host: r.hostKey });
    await turnOf(server, r.code, ann);
    const seat = r.lobby().openSeats[0]!.id;
    const zed = (await call(server, `${base}/takeover`, { name: "Zed", seat })).data.token;
    expect((await call(server, `${base}/takeover`, { cancel: true }, { token: zed })).status).toBe(200);
    expect(r.lobby().openSeats.map((x) => x.id)).toContain(seat);
    (r as any).handOverSeats();
    expect(r.lobby().members.find((m) => m.name === "Zed")!.seatId).toBeNull();
    server.shutdown();

    const s2 = new RoomServer();
    const r2 = room(s2, { humanSeats: 1, seatTakeover: false });
    const b2 = `/api/rooms/${r2.code}`;
    const a2 = (await call(s2, `${b2}/join`, { name: "Ann" })).data.token;
    await call(s2, `${b2}/start`, {}, { host: r2.hostKey });
    await turnOf(s2, r2.code, a2);
    expect(r2.lobby().openSeats).toEqual([]);
    expect((await call(s2, `${b2}/takeover`, { name: "Zed", seat: "P2" })).status).toBe(403);
    s2.shutdown();
  });
});

describe("stand-in strings", () => {
  test("the moderator line exists in every language and names the player", () => {
    for (const lang of ["en", "zh", "zh-TW", "ja", "ko"]) {
      const tr = translator(lang);
      expect(tr("seat_handover", { name: "Ann (P1)", by: "Zed" })).toContain("Zed");
      for (const k of ["stand_in_start", "stand_in_end"]) {
        const s = tr(k, { name: "Ann (P1)" });
        expect(s).toContain("Ann (P1)");
        if (lang !== "en") expect(s).not.toBe(translator("en")(k, { name: "Ann (P1)" }));
      }
    }
  });

  test("the interface strings exist in every language", () => {
    const keys = ["aiPlayingFor", "aiPlayingForYou", "takeBackSeat", "leaveGame", "leaveGameConfirm", "rule_aiTakeover", "takeoverSeconds", "takeoverModel", "takeoverModelDefault", "takeoverBot", "takeoverHelp", "leaveGameConfirmNoAi", "leftGame", "seatTakenBack", "standInMove", "playedBy", "rule_seatTakeover", "seatTakeoverHelp", "takeoverTitle", "takeoverHint", "takeoverSeat", "takeoverButton", "takeoverPending", "takeoverCancel", "takeoverCancelled", "noOpenSeats", "noSeatWatching", "seatGivenAway"];
    for (const lang of ["en", "zh", "zh-TW", "ja", "ko"]) for (const k of keys) expect({ lang, k, ok: !!UI[lang]![k] }).toEqual({ lang, k, ok: true });
  });
});
