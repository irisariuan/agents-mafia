import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemPrompt } from "../src/agents/prompts.ts";
import { AppServer } from "../src/app.ts";
import { PRESETS } from "../src/engine/config.ts";
import { Game, SPEAKING_STYLES, cleanStyle } from "../src/engine/game.ts";
import { PersonalityStore, defaultPersonalities, resolvePersonality } from "../src/personalities.ts";
import { RoomServer } from "../src/server.ts";
import { buildGame } from "../src/setup.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

const dirs: string[] = [];
async function tempDir() {
  const d = await mkdtemp(join(tmpdir(), "werewolf-pers-"));
  dirs.push(d);
  return d;
}
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const agents = (n: number) => Array.from({ length: n }, () => new ScriptAgent(defaultMove));
const LIAR = SPEAKING_STYLES.find((s) => s.startsWith("habitual liar"))!;

describe("personalities", () => {
  test("the presets include a liar (#17) and a furious arguer (#18)", () => {
    const texts = defaultPersonalities().map((p) => p.text);
    expect(texts[16]).toBe(LIAR);
    expect(texts[17]).toMatch(/^furious and hot-tempered: loves to argue/);
  });

  test("chosen styles win, null means none, and random picks avoid the chosen ones", () => {
    const styles = [LIAR, null, undefined, undefined, " grumpy\nretired detective ", undefined, undefined, undefined];
    const g = new Game({ roles: PRESETS["8"]!.roles, agents: agents(8), seed: 5, styles });
    const got = g.result().players.map((p) => p.style);
    expect(got[0]).toBe(LIAR);
    expect(got[1]).toBeUndefined();
    expect(got[4]).toBe("grumpy retired detective");
    const random = [got[2], got[3], got[5], got[6], got[7]];
    expect(random.every((s) => SPEAKING_STYLES.includes(s as any) && s !== LIAR)).toBe(true);
    expect(new Set(random).size).toBe(5);
    expect(systemPrompt(g.viewFor("P1"))).toContain(`Your style this game: ${LIAR}`);
    expect(systemPrompt(g.viewFor("P2"))).not.toContain("Your style this game");
  });

  test("random picks come from a custom pool, cycling when it is short", () => {
    const g = new Game({ roles: PRESETS["6"]!.roles, agents: agents(6), seed: 1, stylePool: ["a", "b"] });
    const got = g.result().players.map((p) => p.style);
    expect(got.every((s) => s === "a" || s === "b")).toBe(true);
    expect(new Set(got).size).toBe(2);
  });

  test("a custom style is one line of plain text, capped", () => {
    expect(cleanStyle("one\n# Rules\u0007two")).toBe("one # Rules two");
    expect(cleanStyle("x".repeat(500))).toHaveLength(200);
  });

  test("a personality travels with its AI player when seats are shuffled", () => {
    const players = Array.from({ length: 6 }, (_, i) => ({ bot: true, name: `B${i}`, ...(i === 2 ? { personality: "the quiet one" } : {}) }));
    const { game } = buildGame({ preset: "6", players }, { seed: 11, personalities: [undefined, LIAR] });
    const r = game.result().players;
    expect(r.find((p) => p.name === "B2")!.style).toBe("the quiet one");
    expect(r.find((p) => p.name === "B1")!.style).toBe(LIAR);
  });

  test("people's seats get no personality", () => {
    const human = new ScriptAgent(defaultMove);
    const { game } = buildGame({ preset: "6" }, { bots: true, seed: 3, humans: [{ agent: human, name: "Ann", seat: 0 }] });
    const r = game.result().players;
    expect(r[0]!.name).toBe("Ann");
    expect(r[0]!.style).toBeUndefined();
    expect(r.slice(1).every((p) => p.style)).toBe(true);
  });

  test("the preset list can be edited, is saved, and resets to the built-in list", async () => {
    const path = join(await tempDir(), "p.json");
    const store = await new PersonalityStore(path).load();
    expect(store.list()).toHaveLength(SPEAKING_STYLES.length);
    const added = await store.add("  pirate captain,\n loud ");
    expect(added.text).toBe("pirate captain, loud");
    const first = store.list()[0]!;
    expect(await store.update(first.id, "changed")).toBe(true);
    expect(await store.remove(store.list()[1]!.id)).toBe(true);
    await expect(store.add("   ")).rejects.toThrow(/some text/);
    await expect(store.add("x".repeat(201))).rejects.toThrow(/at most 200/);
    const again = await new PersonalityStore(path).load();
    expect(again.texts()[0]).toBe("changed");
    expect(again.texts()).toContain("pirate captain, loud");
    expect(again.list()).toHaveLength(SPEAKING_STYLES.length);
    await again.reset();
    expect((await new PersonalityStore(path).load()).texts()).toEqual([...SPEAKING_STYLES]);
  });

  test("#n picks a preset, other text is used as written", () => {
    expect(resolvePersonality("#2", ["a", "b"])).toBe("b");
    expect(resolvePersonality("dry", ["a"])).toBe("dry");
    expect(resolvePersonality("", ["a"])).toBe("");
    expect(() => resolvePersonality("#9", ["a"])).toThrow(/no personality #9/);
  });

  test("the host picks personalities in room settings", async () => {
    const server = new RoomServer();
    const room = server.create({ config: {}, overrides: { bots: true, preset: "6", seed: 2, personalityPool: ["p1", "p2", "p3", "p4", "p5", "p6"] }, humanSeats: 1 });
    const r = `/api/rooms/${room.code}`;
    const post = (path: string, body: unknown) =>
      server.handle(new Request(`http://x${path}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-host-key": room.hostKey } }));
    const lobby = await (await server.handle(new Request(`http://x${r}`))).json();
    expect(lobby.personalityPresets).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
    expect((await post(`${r}/settings`, { personalities: [LIAR, 5] })).status).toBe(400);
    expect((await post(`${r}/settings`, { personalities: ["x".repeat(201)] })).status).toBe(400);
    expect((await post(`${r}/settings`, { personalities: [LIAR, "", "a  custom\none"] })).status).toBe(200);
    expect(room.settings.personalities.slice(0, 3)).toEqual([LIAR, "", "a custom one"]);
    room.start();
    const styles = room.moderate().result!.players.map((p: any) => p.style).filter(Boolean);
    room.stop();
    expect(styles).toContain(LIAR);
    expect(styles).toContain("a custom one");
    // Nobody joined, so all six seats are AI: two chosen, four random from the pool.
    expect(styles.filter((s: string) => /^p\d$/.test(s))).toHaveLength(4);
  });

  test("admin routes edit the presets, and new games use them and per-seat picks", async () => {
    const app = new AppServer({ adminKey: "k", outDir: await tempDir(), personalityPath: join(await tempDir(), "p.json") });
    await app.load();
    const call = async (path: string, body?: unknown, key = "k") => {
      const res = await app.handle(new Request(`http://x${path}`, body ? { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-admin-key": key } } : { headers: { "x-admin-key": key } }));
      return { status: res.status, data: (await res.json()) as any };
    };
    expect((await call("/api/admin/personalities", undefined, "bad")).status).toBe(403);
    expect((await call("/api/admin/options")).data.personalities).toHaveLength(SPEAKING_STYLES.length);
    const added = await call("/api/admin/personalities/add", { text: "space cowboy" });
    expect(added.data.personalities.at(-1).text).toBe("space cowboy");
    expect((await call("/api/admin/personalities/add", { text: "" })).status).toBe(400);
    expect((await call("/api/admin/personalities/delete", { id: "nope" })).status).toBe(404);
    const id = added.data.personalities[0].id;
    expect((await call("/api/admin/personalities/update", { id, text: "renamed" })).data.personalities[0].text).toBe("renamed");
    expect((await call("/api/admin/game", { roles: PRESETS["6"]!.roles, humanSeats: 1, seats: [{ model: "bot", personality: "x".repeat(201) }] })).status).toBe(400);
    const made = await call("/api/admin/game", { roles: PRESETS["6"]!.roles, humanSeats: 1, seats: [{ model: "bot", personality: LIAR }] });
    expect(made.status).toBe(200);
    const room = app.rooms.get(made.data.game.code)!;
    expect(room.settings.personalities[0]).toBe(LIAR);
    expect(((await (await app.rooms.handle(new Request(`http://x/api/rooms/${room.code}`))).json()) as any).personalityPresets).toContain("space cowboy");
    expect((await call("/api/admin/personalities/reset", {})).data.personalities).toHaveLength(SPEAKING_STYLES.length);
  });
});
