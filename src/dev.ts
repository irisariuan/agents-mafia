// Dev runner: `bun run dev`. Runs the web server with hot reload for ui/, and restarts it when a
// file under src/ changes. Games run in their own processes, so a restart doesn't end them: the
// new server picks them up again, and open pages reconnect by themselves.
//
// Kept across restarts: the admin link (same key), the create link for serve, and keys typed in
// the browser (handed to the new server in memory, never written to disk unless "remember" is on).
// Changes to the engine only apply to games started after them; running games keep the old code.
import { randomBytes } from "node:crypto";
import { watch } from "node:fs";
import type { Subprocess } from "bun";

const args = process.argv.slice(2);
if (!args.length) args.push("ui");
const env = {
  ...process.env,
  WEREWOLF_ADMIN_KEY: process.env.WEREWOLF_ADMIN_KEY || randomBytes(12).toString("hex"),
  WEREWOLF_CREATE_KEY: process.env.WEREWOLF_CREATE_KEY || randomBytes(12).toString("hex"),
};
const cli = new URL("./cli.ts", import.meta.url).pathname;
const srcDir = new URL(".", import.meta.url).pathname;

let state: unknown;
let child: Subprocess | undefined;
let stopping = false;

function start() {
  const proc = Bun.spawn([process.execPath, cli, ...args, ...(args.includes("--dev") ? [] : ["--dev"])], {
    env,
    stdio: ["inherit", "inherit", "inherit"],
    ipc(message) {
      const m = message as { type?: string; state?: unknown };
      if (m?.type === "hello" && state) proc.send({ type: "state", state });
      if (m?.type === "state") state = m.state;
    },
  });
  child = proc;
  proc.exited.then((code) => {
    if (child !== proc || stopping) return;
    // The server stopped by itself (a startup error, say). Wait for the next change.
    console.log(`\x1b[33m[dev] The server exited (code ${code}). Fix the error and save to restart.\x1b[0m`);
    child = undefined;
  });
}

let timer: ReturnType<typeof setTimeout> | undefined;
let restarting = false;
async function restart(file: string) {
  if (restarting || stopping) return;
  restarting = true;
  const old = child;
  child = undefined;
  if (old) {
    console.log(`\x1b[2m[dev] ${file} changed, restarting the server (games keep running)\x1b[0m`);
    old.kill("SIGTERM");
    await old.exited;
  }
  start();
  restarting = false;
}

watch(srcDir, { recursive: true }, (_event, file) => {
  const name = String(file ?? "");
  if (!/\.(ts|tsx|json)$/.test(name) || name.endsWith("dev.ts")) return;
  clearTimeout(timer);
  timer = setTimeout(() => void restart(`src/${name}`), 150);
});

// Ctrl-C reaches the server too, which closes every room. Wait for it, then leave.
async function stop(signal: NodeJS.Signals) {
  if (stopping) return;
  stopping = true;
  if (child) {
    child.kill(signal);
    await Promise.race([child.exited, Bun.sleep(8000)]);
  }
  process.exit(0);
}
process.on("SIGINT", () => void stop("SIGINT"));
process.on("SIGTERM", () => void stop("SIGINT"));

start();
