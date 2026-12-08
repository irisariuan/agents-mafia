import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppServer } from "../src/app.ts";
import { RoomServer, callJson, type RoomHandle } from "../src/server.ts";

const dirs: string[] = [];
const servers: RoomServer[] = [];
function runDir() {
  const d = mkdtempSync(join(tmpdir(), "ww-workers-"));
  dirs.push(d);
  return d;
}
function server(dir: string) {
  const s = new RoomServer({ workers: { runDir: dir } });
  servers.push(s);
  return s;
}

afterAll(async () => {
  for (const s of servers) await s.shutdown();
  await Bun.sleep(300);
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

async function call(s: RoomServer, path: string, body?: unknown, auth: { token?: string; host?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (auth.token) headers["x-player-token"] = auth.token;
  if (auth.host) headers["x-host-key"] = auth.host;
  const res = await s.handle(new Request(`http://x${path}`, body ? { method: "POST", body: JSON.stringify(body), headers } : { headers }));
  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: res.status, data };
}

function botRoom(s: RoomServer, humanSeats = 1): Promise<RoomHandle> {
  return s.open({ config: {}, overrides: { bots: true, preset: "6", seed: 4 }, humanSeats, turnSeconds: null });
}

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, ms = 10_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > until) throw new Error("timed out");
    await Bun.sleep(20);
  }
}

describe("game worker processes", () => {
  test("each room runs in its own process and works through the web server", async () => {
    const s = server(runDir());
    await s.attach();
    const a = await botRoom(s);
    const b = await botRoom(s);
    expect(a.pid).toBeGreaterThan(0);
    expect(a.pid).not.toBe(process.pid);
    expect(a.pid).not.toBe(b.pid);
    const join = await call(s, `/api/rooms/${a.code}/join`, { name: "Ann" });
    expect(join.status).toBe(200);
    const st = await call(s, `/api/rooms/${a.code}/state`, undefined, { token: join.data.token });
    expect(st.data.you.name).toBe("Ann");
    // Tokens are only good in their own room, and server-only routes aren't reachable from outside.
    expect((await call(s, `/api/rooms/${b.code}/state`, undefined, { token: join.data.token })).status).toBe(401);
    expect((await call(s, `/api/rooms/${a.code}/_info`)).status).toBe(404);
    expect((await call(s, `/api/rooms/${a.code}/start`, {})).status).toBe(403);
  });

  test("a crashed game process takes only its own room down", async () => {
    const s = server(runDir());
    await s.attach();
    const a = await botRoom(s);
    const b = await botRoom(s);
    process.kill(a.pid!, "SIGKILL");
    await waitFor(async () => !s.roomHandle(a.code));
    expect((await call(s, `/api/rooms/${a.code}`)).status).toBe(404);
    const other = await call(s, `/api/rooms/${b.code}/join`, { name: "Bea" });
    expect(other.status).toBe(200);
    expect(s.size).toBe(1);
  });

  test("a restarted server picks up running games: seats, tokens and waiting turns", async () => {
    const dir = runDir();
    const first = server(dir);
    await first.attach();
    const room = await botRoom(first);
    const { token } = (await call(first, `/api/rooms/${room.code}/join`, { name: "Ann" })).data;
    expect((await call(first, `/api/rooms/${room.code}/start`, {}, { host: room.hostKey })).status).toBe(200);
    const before = await waitFor(async () => (await call(first, `/api/rooms/${room.code}/state`, undefined, { token })).data.turn);
    // The old server goes away without closing anything, as on a restart.
    first.detach();

    const second = server(dir);
    expect(await second.attach()).toBe(1);
    const h = second.roomHandle(room.code)!;
    expect(h.hostKey).toBe(room.hostKey);
    expect(h.pid).toBe(room.pid);
    const after = (await call(second, `/api/rooms/${room.code}/state`, undefined, { token })).data;
    expect(after.status).toBe("running");
    expect(after.turn.id).toBe(before.id);
    const r = after.turn.request;
    const decision: Record<string, unknown> = {};
    if (["speak", "last_words", "wolf_chat"].includes(r.kind)) decision.speech = "still here";
    else if (r.kind === "witch_act") decision.action = "none";
    else if (r.kind === "raise_hand") decision.raise_hand = false;
    else if (r.kind === "interrupt") decision.interrupt = false;
    else decision.target = r.options[0];
    expect((await call(second, `/api/rooms/${room.code}/act`, { turnId: after.turn.id, decision }, { token })).status).toBe(200);
    // Live streams work through the new server too.
    const res = await second.handle(new Request(`http://x/api/rooms/${room.code}/stream`, { headers: { "x-player-token": token } }));
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader();
    let text = "";
    while (!text.includes("event: state")) text += new TextDecoder().decode((await reader.read()).value);
    await reader.cancel();
  });

  test("closing a room ends its process and cleans up its files", async () => {
    const dir = runDir();
    const s = server(dir);
    await s.attach();
    const room = await botRoom(s);
    expect(readdirSync(dir).some((f) => f === `${room.code}.json`)).toBe(true);
    await s.remove(room.code);
    await waitFor(async () => {
      try {
        process.kill(room.pid!, 0);
        return false;
      } catch {
        return true;
      }
    });
    expect(readdirSync(dir).filter((f) => !f.endsWith(".log"))).toEqual([]);
    // A new server finds nothing to pick up.
    expect(await server(dir).attach()).toBe(0);
  });

  test("a finished or abandoned room's process closes by itself", async () => {
    const dir = runDir();
    const s = new RoomServer({ workers: { runDir: dir, ttlMs: 300, orphanMs: 60_000 } });
    servers.push(s);
    const room = await botRoom(s);
    await waitFor(async () => !s.roomHandle(room.code), 8000);
  });

  test("the admin app runs games in workers and finds them again after a restart", async () => {
    const dir = runDir();
    const app = new AppServer({ adminKey: "k", workers: { runDir: dir } });
    await app.load();
    servers.push(app.rooms);
    const post = (a: AppServer, path: string, body: unknown) =>
      a.handle(new Request(`http://x${path}`, { method: "POST", headers: { "x-admin-key": "k" }, body: JSON.stringify(body) }));
    const res = await post(app, "/api/admin/game", { roles: { werewolf: 2, villager: 3, seer: 1 }, humanSeats: 1, seats: [], turnSeconds: 0 });
    const made = (await res.json()) as any;
    expect(res.status).toBe(200);
    expect(made.game.pid).toBeGreaterThan(0);
    app.rooms.detach();

    const again = new AppServer({ adminKey: "k", workers: { runDir: dir } });
    await again.load();
    servers.push(again.rooms);
    const game = (await (await again.handle(new Request("http://x/api/admin/game", { headers: { "x-admin-key": "k" } }))).json()) as any;
    expect(game.code).toBe(made.game.code);
    const started = await post(again, "/api/admin/game/start", {});
    expect(started.status).toBe(200);
    const info = await callJson(again.rooms.roomHandle(game.code)!, "GET", "_info");
    expect(info.status).not.toBe("lobby");
  });
});
