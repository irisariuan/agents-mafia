import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppServer } from "../src/app.ts";

const dirs: string[] = [];
async function tempDir() {
  const d = await mkdtemp(join(tmpdir(), "werewolf-app-"));
  dirs.push(d);
  return d;
}
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

async function call(app: AppServer, path: string, body?: unknown, key: string | null = "k") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key) headers["x-admin-key"] = key;
  const res = await app.handle(new Request(`http://x${path}`, body ? { method: "POST", body: JSON.stringify(body), headers } : { headers }));
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text };
}

async function waitFor(cond: () => Promise<boolean>, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("timed out");
}

describe("web app", () => {
  test("admin routes need the admin key; player routes don't", async () => {
    const app = new AppServer({ adminKey: "k", outDir: await tempDir() });
    expect((await call(app, "/api/admin/options", undefined, null)).status).toBe(403);
    expect((await call(app, "/api/admin/options", undefined, "wrong")).status).toBe(403);
    expect((await call(app, "/api/games", undefined, null)).status).toBe(403);
    expect((await call(app, "/api/admin/options")).status).toBe(200);
    const info = await call(app, "/api/server", undefined, null);
    expect(info.status).toBe(200);
    // Rooms spend the admin's API keys, so nobody else can create them here.
    expect(info.data.open).toBe(false);
    expect((await call(app, "/api/rooms", { preset: "6", humanSeats: 1 }, null)).status).toBe(403);
    expect((await call(app, "/api/admin/rooms", undefined, null)).status).toBe(403);
  });

  test("keys typed in the UI are used but never sent back, and are saved only when remembered", async () => {
    const dir = await tempDir();
    const savePath = join(dir, "werewolf.local.json");
    const app = new AppServer({ adminKey: "k", savePath });
    const before = (await call(app, "/api/admin/options")).data.providers.find((p: any) => p.name === "openrouter");
    expect(["none", "env"]).toContain(before.key);
    let r = await call(app, "/api/admin/provider", { name: "openrouter", apiKey: "sk-secret-123" });
    expect(r.status).toBe(200);
    expect(r.text).not.toContain("sk-secret-123");
    const opts = await call(app, "/api/admin/options");
    expect(opts.text).not.toContain("sk-secret-123");
    expect(opts.data.providers.find((p: any) => p.name === "openrouter").key).toBe("ui");
    // Not remembered: not on disk.
    if (await Bun.file(savePath).exists()) expect(await Bun.file(savePath).text()).not.toContain("sk-secret-123");

    r = await call(app, "/api/admin/provider", { name: "lmstudio", type: "openai", baseURL: "http://localhost:1234/v1" });
    expect(r.status).toBe(200);
    expect(await Bun.file(savePath).text()).not.toContain("sk-secret-123");
    await call(app, "/api/admin/provider", { name: "openrouter", remember: true });
    expect(await Bun.file(savePath).text()).toContain("sk-secret-123");

    const again = new AppServer({ adminKey: "k", savePath });
    await again.load();
    const providers = (await call(again, "/api/admin/options")).data.providers;
    expect(providers.find((p: any) => p.name === "openrouter").key).toBe("ui");
    expect(providers.find((p: any) => p.name === "lmstudio").custom).toBe(true);

    expect((await call(app, "/api/admin/provider", { name: "Bad Name!" })).status).toBe(400);
    expect((await call(app, "/api/admin/provider", { name: "openai", remove: true })).status).toBe(400);
    expect((await call(app, "/api/admin/provider", { name: "lmstudio", remove: true })).status).toBe(200);
  });

  test("custom model prices are kept per provider, also for built-in providers, without saving keys", async () => {
    const dir = await tempDir();
    const savePath = join(dir, "werewolf.local.json");
    const app = new AppServer({ adminKey: "k", savePath });
    await call(app, "/api/admin/provider", { name: "anthropic", apiKey: "sk-ant-not-saved" });
    const r = await call(app, "/api/admin/provider", { name: "anthropic", prices: { "claude-test": { input: 2, output: "8" } } });
    expect(r.status).toBe(200);
    expect(r.data.providers.find((p: any) => p.name === "anthropic").prices).toEqual({ "claude-test": { input: 2, output: 8 } });
    const saved = await Bun.file(savePath).text();
    expect(saved).toContain("claude-test");
    expect(saved).not.toContain("sk-ant-not-saved");
    const again = new AppServer({ adminKey: "k", savePath });
    await again.load();
    expect((await call(again, "/api/admin/options")).data.providers.find((p: any) => p.name === "anthropic").prices).toEqual({ "claude-test": { input: 2, output: 8 } });
    expect((await call(app, "/api/admin/provider", { name: "anthropic", prices: { m: { input: -3, output: 1 } } })).status).toBe(400);
    await call(app, "/api/admin/provider", { name: "anthropic", prices: {} });
    expect((await call(app, "/api/admin/options")).data.providers.find((p: any) => p.name === "anthropic").prices).toEqual({});
  });

  test("checks a setup", async () => {
    const app = new AppServer({ adminKey: "k" });
    const ok = await call(app, "/api/admin/check", { roles: { werewolf: 2, villager: 3, seer: 1 } });
    expect(ok.data.players).toBe(6);
    expect(ok.data.errors).toEqual([]);
    const bad = await call(app, "/api/admin/check", { roles: { werewolf: 3, villager: 2 } });
    expect(bad.data.errors.length).toBeGreaterThan(0);
    expect((await call(app, "/api/admin/check", { roles: { dragon: 1 } })).status).toBe(400);
  });

  test("an all-bot game runs, is watched live, saved and listed as a replay", async () => {
    const outDir = await tempDir();
    const app = new AppServer({ adminKey: "k", outDir });
    const r = await call(app, "/api/admin/game", {
      roles: { werewolf: 2, villager: 2, seer: 1, guard: 1 },
      rules: { winCondition: "parity", deathReveal: "role", bogus: 1 },
      language: "zh",
      humanSeats: 0,
      seats: [],
      seed: 7,
    });
    expect(r.status).toBe(200);
    const live = await call(app, "/api/admin/live");
    expect(live.data.result.players.length).toBe(6);
    expect(live.data.result.players[0]).toHaveProperty("role");
    expect((await call(app, "/api/admin/live", undefined, null)).status).toBe(403);
    await waitFor(async () => (await call(app, "/api/admin/game")).data.savedFile !== null);
    const g = (await call(app, "/api/admin/game")).data;
    expect(g.status).toBe("over");
    // Bots make no model calls, so the cost counter shows nothing spent.
    expect(g.cost).toMatchObject({ usd: 0, unpricedTokens: 0 });
    const list = (await call(app, "/api/games")).data;
    expect(list.length).toBe(1);
    expect(list[0].language).toBe("zh");
    expect(list[0].cost).toEqual({ usd: 0, unpricedTokens: 0 });
    const log = await call(app, `/api/games/${encodeURIComponent(list[0].file)}`);
    expect(log.data.seed).toBe(7);
    expect(log.data.rules.deathReveal).toBe("role");
    expect((await call(app, "/api/games/..%2Fpackage.json")).status).toBe(400);
  });

  test("a room for people keeps the chosen agent seats, runs beside other rooms, and can be stopped", async () => {
    const app = new AppServer({ adminKey: "k", outDir: await tempDir() });
    const bad = await call(app, "/api/admin/game", { roles: { werewolf: 2, villager: 2, seer: 1, guard: 1 }, humanSeats: 1, seats: [{ model: "nobody/x" }] });
    expect(bad.status).toBe(400);
    const r = await call(app, "/api/admin/game", { roles: { werewolf: 2, villager: 2, seer: 1, guard: 1 }, humanSeats: 2, seats: [], turnSeconds: 0 });
    expect(r.data.game.status).toBe("lobby");
    const code = r.data.game.code;
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    const join = await call(app, `/api/rooms/${code}/join`, { name: "Ann" }, null);
    expect(join.status).toBe(200);
    const lobby = (await call(app, `/api/rooms/${code}`, undefined, null)).data;
    expect(lobby.joined).toEqual(["Ann"]);
    expect((await call(app, "/api/admin/game/start", {})).status).toBe(200);
    const live = (await call(app, "/api/admin/live")).data.result;
    expect(live.players.filter((p: any) => p.agent.startsWith("human/")).length).toBe(1);
    expect(live.players.filter((p: any) => p.agent.startsWith("bot/")).length).toBe(5);
    // A second game gets its own room while the first runs.
    const second = await call(app, "/api/admin/game", { roles: { werewolf: 1, villager: 3, seer: 1, guard: 1 }, humanSeats: 1, seats: [] });
    expect(second.status).toBe(200);
    expect(second.data.game.code).not.toBe(code);
    const rooms = (await call(app, "/api/admin/rooms")).data;
    expect(rooms.map((x: any) => x.code).sort()).toEqual([code, second.data.game.code].sort());
    expect(rooms.find((x: any) => x.current).code).toBe(second.data.game.code);
    expect((await call(app, `/api/admin/game?room=${code}`)).data.status).toBe("running");
    expect((await call(app, "/api/admin/game/stop", { room: code })).status).toBe(200);
    await waitFor(async () => (await call(app, `/api/admin/game?room=${code}`)).data.status === "over");
    expect((await call(app, `/api/admin/game?room=${code}`)).data.error).toContain("stopped");
    expect((await call(app, "/api/admin/game")).data.status).toBe("lobby");
  });
});
