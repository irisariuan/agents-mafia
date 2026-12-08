// One room's game, in a process of its own. Started by the web server (src/workers.ts), which sends
// the room's settings on stdin and then passes each request for the room over a unix socket.
// Server-only requests (room info, moderator view, admin start/stop) need the worker key.
import { chmod, rm } from "node:fs/promises";
import { MemoryStore } from "./memory.ts";
import { HttpError, Room, errorResponse, isStale, readBody, roomCall } from "./server.ts";
import type { WorkerInit } from "./workers.ts";

const init = JSON.parse(await Bun.stdin.text()) as WorkerInit;
const memory = init.memory
  ? { store: await new MemoryStore(init.memory.path).load(), settings: init.memory.settings, reflect: init.memory.reflect }
  : undefined;
const room = new Room({ ...init.room, memory });
/** Last time a web server checked on this worker. */
let contact = Date.now();
let closing = false;

const server = Bun.serve({
  unix: init.sock,
  // Live streams send a heartbeat every few seconds, which keeps the connection open.
  async fetch(req) {
    try {
      const url = new URL(req.url);
      const sub = url.pathname.slice(1);
      const trusted = req.headers.get("x-worker-key") === init.key;
      if (sub.startsWith("_") && !trusted) throw new HttpError(403, "Forbidden");
      if (trusted) contact = Date.now();
      const body = await readBody(req);
      const res = roomCall(room, { method: req.method, sub, headers: req.headers, query: url.searchParams, body, signal: req.signal, trusted });
      if (sub === "_close" && res.ok) setTimeout(() => void close(), 50);
      return res;
    } catch (e) {
      return errorResponse(e);
    }
  },
});
await chmod(init.sock, 0o600);

async function close() {
  if (closing) return;
  closing = true;
  room.stop();
  room.closeStreams();
  // Give a stopped game a moment to save its log.
  const until = Date.now() + 3000;
  while (room.status === "running" && Date.now() < until) await Bun.sleep(50);
  await Bun.sleep(100);
  server.stop(true);
  await rm(init.sock, { force: true }).catch(() => {});
  await rm(init.sock.replace(/\.sock$/, ".json"), { force: true }).catch(() => {});
  process.exit(0);
}

// Ctrl-C in the terminal reaches every process in it. The web server decides what happens to rooms then.
process.on("SIGINT", () => {});
process.on("SIGTERM", () => void close());

const tick = setInterval(() => {
  const info = room.info();
  const now = Date.now();
  if (isStale(info, now, init.ttlMs)) return void close();
  // Nobody can reach this room without a web server. Once no server has checked in for a while,
  // let a running game finish (its log is saved), and close otherwise.
  if (now - contact > init.orphanMs && info.status !== "running") void close();
}, Math.min(60_000, Math.max(200, Math.floor(Math.min(init.ttlMs, init.orphanMs) / 4))));
tick.unref?.();
// Keep the process alive while the socket server runs (the server alone keeps it alive; this is for clarity).
void server;
