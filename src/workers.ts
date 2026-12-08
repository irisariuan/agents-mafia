// Game worker processes: each room's game runs in its own process (src/worker.ts), so the web server
// can restart (in dev, on every change under src/) without ending any game.
//
// Workers aren't children that die with the server. Each one listens on a unix socket in the run
// folder, next to a small file with its room code, process id and a secret worker key. A server that
// starts on the same run folder reads those files and talks to the same workers again (attach), so
// rooms, seats, tokens and turns waiting for a person are all still there; browsers reconnect their
// live streams by themselves. A worker ends when its room is closed, when the room expires (finished
// or an untouched lobby, after 2 hours), or when no server has checked on it for a while and its game
// is not running. Ctrl-C in the terminal closes every room; any other way of ending the server
// (SIGTERM, a crash, the dev runner's restart) leaves them running.
//
// The code a worker runs is the code from when it started: changes to the engine or the room code
// only apply to rooms created after them.
import { randomBytes } from "node:crypto";
import { closeSync, openSync } from "node:fs";
import { chmod, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { HttpError, ROOM_TTL_MS, callJson, type RoomCall, type RoomHandle, type RoomOptions, type WorkerSettings } from "./server.ts";

/** What the web server sends a new worker on its stdin. Holds API keys: never written to disk. */
export interface WorkerInit {
  room: Omit<RoomOptions, "memory"> & { code: string };
  memory?: { path: string | null; settings: { agents: number; each: number }; writers?: number };
  sock: string;
  key: string;
  ttlMs: number;
  orphanMs: number;
}

/** The file a worker's server writes next to its socket, so a later server can find it again. */
export interface WorkerMeta {
  code: string;
  sock: string;
  key: string;
  pid: number;
  hostKey: string;
  createdAt: number;
}

/** Headers a browser request may pass on to a worker. Everything else stays at the web server. */
const FORWARD = ["x-player-token", "x-host-key", "x-spectator-id"];
const START_TIMEOUT_MS = 20_000;
export const ORPHAN_MS = 30 * 60 * 1000;

export class WorkerRoom implements RoomHandle {
  private gone = false;

  constructor(
    readonly meta: WorkerMeta,
    private runDir: string,
    private onGone: (code: string) => void,
    proc?: { exited: Promise<number> },
  ) {
    proc?.exited.then(() => this.markGone());
  }

  get code() {
    return this.meta.code;
  }
  get hostKey() {
    return this.meta.hostKey;
  }
  get createdAt() {
    return this.meta.createdAt;
  }
  get pid() {
    return this.meta.pid;
  }

  alive(): boolean {
    if (this.gone) return false;
    try {
      process.kill(this.meta.pid, 0);
      return true;
    } catch {
      return false;
    }
  }

  private markGone() {
    if (this.gone) return;
    this.gone = true;
    this.onGone(this.meta.code);
    void cleanup(this.runDir, this.meta);
  }

  async call(c: RoomCall): Promise<Response> {
    if (this.gone) throw new HttpError(410, "This room's game has stopped.");
    const headers = new Headers();
    for (const h of FORWARD) {
      const v = c.headers?.get(h);
      if (v) headers.set(h, v);
    }
    if (c.trusted) headers.set("x-worker-key", this.meta.key);
    const init: RequestInit & { unix: string } = { method: c.method, headers, unix: this.meta.sock, signal: c.signal };
    if (c.method === "POST") {
      headers.set("content-type", "application/json");
      init.body = JSON.stringify(c.body ?? {});
    }
    const qs = c.query?.toString();
    let res: Response;
    try {
      res = await fetch(`http://room/${c.sub}${qs ? `?${qs}` : ""}`, init);
    } catch (e) {
      if (c.signal?.aborted) throw e;
      if (!this.alive()) {
        this.markGone();
        throw new HttpError(410, "This room's game has stopped.");
      }
      throw new HttpError(502, "The room's game process did not answer. Try again.");
    }
    // Pass the body through as a stream, so live updates (server-sent events) flow as they come.
    return new Response(res.body, { status: res.status, headers: res.headers });
  }
}

async function cleanup(runDir: string, meta: Pick<WorkerMeta, "code" | "sock">) {
  await rm(join(runDir, `${meta.code}.json`), { force: true }).catch(() => {});
  await rm(meta.sock, { force: true }).catch(() => {});
}

async function prepare(runDir: string) {
  await mkdir(runDir, { recursive: true, mode: 0o700 });
  // The folder holds worker keys and sockets that accept host commands: only this user may enter.
  await chmod(runDir, 0o700);
}

/** Start a worker process for a new room and wait until it answers. */
export async function spawnWorker(
  w: WorkerSettings,
  room: WorkerInit["room"] & { memory?: RoomOptions["memory"] },
  onGone: (code: string) => void,
): Promise<WorkerRoom> {
  await prepare(w.runDir);
  const { memory, ...rest } = room;
  const sock = join(w.runDir, `${room.code}.sock`);
  await rm(sock, { force: true });
  const init: WorkerInit = {
    room: rest,
    memory: memory ? { path: memory.store.path, settings: memory.settings, writers: memory.writers } : undefined,
    sock,
    key: randomBytes(24).toString("hex"),
    ttlMs: w.ttlMs ?? ROOM_TTL_MS,
    orphanMs: w.orphanMs ?? ORPHAN_MS,
  };
  const log = join(w.runDir, `${room.code}.log`);
  const fd = openSync(log, "a", 0o600);
  const proc = Bun.spawn([process.execPath, new URL("./worker.ts", import.meta.url).pathname], {
    stdin: "pipe",
    stdout: fd,
    stderr: fd,
    env: process.env,
  });
  closeSync(fd);
  proc.stdin.write(JSON.stringify(init));
  await proc.stdin.end();
  const meta: WorkerMeta = { code: room.code, sock, key: init.key, pid: proc.pid, hostKey: "", createdAt: Date.now() };
  const handle = new WorkerRoom(meta, w.runDir, onGone, proc);
  const deadline = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    if (proc.exitCode !== null || proc.signalCode) {
      const tail = (await Bun.file(log).text().catch(() => "")).trim().split("\n").slice(-3).join(" ");
      throw new HttpError(500, `The game process for room ${room.code} stopped while starting.${tail ? ` ${tail}` : ""}`);
    }
    try {
      const info = await callJson(handle, "GET", "_info");
      meta.hostKey = info.hostKey;
      meta.createdAt = info.createdAt;
      break;
    } catch {
      if (Date.now() > deadline) {
        proc.kill();
        throw new HttpError(500, `The game process for room ${room.code} did not start.`);
      }
      await Bun.sleep(25);
    }
  }
  const file = join(w.runDir, `${room.code}.json`);
  await Bun.write(file, JSON.stringify(meta));
  await chmod(file, 0o600);
  return handle;
}

/** Find the workers a previous server left running in this run folder. Clears out the ones that are gone. */
export async function findWorkers(w: WorkerSettings, onGone: (code: string) => void): Promise<WorkerRoom[]> {
  await prepare(w.runDir);
  const out: WorkerRoom[] = [];
  for (const f of await readdir(w.runDir)) {
    if (!/^[A-Z0-9]{1,12}\.json$/.test(f)) continue;
    let meta: WorkerMeta;
    try {
      meta = (await Bun.file(join(w.runDir, f)).json()) as WorkerMeta;
    } catch {
      continue;
    }
    if (!meta?.code || !meta.sock || !meta.key || !meta.pid) continue;
    const h = new WorkerRoom(meta, w.runDir, onGone);
    try {
      if (!h.alive()) throw new Error("gone");
      const info = await callJson(h, "GET", "_info");
      if (info.code !== meta.code) throw new Error("not this room");
      out.push(h);
    } catch {
      await cleanup(w.runDir, meta);
    }
  }
  return out;
}
