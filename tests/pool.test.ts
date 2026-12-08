import { describe, expect, test } from "bun:test";
import { activePool, buildGame, parsePool, poolProblems, poolSeats, standInModels, type GameConfig } from "../src/setup.ts";
import { RoomServer } from "../src/server.ts";
import { AppServer } from "../src/app.ts";

const HAIKU = "ollama/haiku-like";
const OPUS = "ollama/opus-like";
const FABLE = "ollama/fable-like";

function count(list: string[]) {
  const m = new Map<string, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}

describe("model pool", () => {
  test("parses provider/model=count with optional effort and fast", () => {
    expect(parsePool(`${HAIKU}=3, ${OPUS}=5:high, ${FABLE}=1:fast:max`)).toEqual([
      { model: HAIKU, count: 3 },
      { model: OPUS, count: 5, effort: "high" },
      { model: FABLE, count: 1, fast: true, effort: "max" },
    ]);
    // The same model twice with the same options adds up.
    expect(parsePool(`${HAIKU}=2,${HAIKU}=1`)).toEqual([{ model: HAIKU, count: 3 }]);
    expect(parsePool("bot=2")).toEqual([{ model: "bot", count: 2 }]);
    expect(() => parsePool(`${HAIKU}`)).toThrow(/provider\/model=count/);
    expect(() => parsePool(`${HAIKU}=0`)).toThrow(/1 or more/);
    expect(() => parsePool(`${HAIKU}=2:turbo`)).toThrow(/Bad pool option/);
  });

  test("each model fills exactly its count, shuffled from the seed", () => {
    const pool = parsePool(`${HAIKU}=3,${OPUS}=5,${FABLE}=1:fast`);
    const a = poolSeats(pool, 9, 42);
    expect(count(a.map((p) => p.model!))).toEqual(new Map([[HAIKU, 3], [OPUS, 5], [FABLE, 1]]));
    expect(a.find((p) => p.model === FABLE)!.fast).toBe(true);
    // Same seed, same seats (replays match); other seeds give other orders.
    expect(poolSeats(pool, 9, 42)).toEqual(a);
    const orders = new Set(Array.from({ length: 20 }, (_, s) => poolSeats(pool, 9, s).map((p) => p.model).join()));
    expect(orders.size).toBeGreaterThan(5);
  });

  test("fewer seats take part of the pool; more seats draw extra models from it", () => {
    const pool = parsePool(`${HAIKU}=2,${OPUS}=2`);
    expect(poolSeats(pool, 3, 1)).toHaveLength(3);
    const more = poolSeats(pool, 7, 1);
    expect(more).toHaveLength(7);
    expect(more.every((p) => p.model === HAIKU || p.model === OPUS)).toBe(true);
    expect(poolSeats(parsePool("bot=2"), 2, 1)).toEqual([{ bot: true }, { bot: true }]);
  });

  test("the counts must add up to the AI seats", () => {
    expect(poolProblems(parsePool(`${HAIKU}=3,${OPUS}=5,${FABLE}=1`), 9)).toEqual([]);
    expect(poolProblems(parsePool(`${HAIKU}=3`), 9)[0]).toMatch(/3 models for 9 AI seats/);
    expect(poolProblems([], 9)[0]).toMatch(/empty/);
  });

  test("buildGame seats the pool's models, keeps AI players' personalities, and --model still wins", () => {
    const config: GameConfig = { preset: "9", modelPool: parsePool(`${HAIKU}=3,${OPUS}=5,${FABLE}=1`), players: [{ personality: "dry" }] };
    const { seats, game } = buildGame(config, { seed: 7 });
    expect(count(seats)).toEqual(new Map([[HAIKU, 3], [OPUS, 5], [FABLE, 1]]));
    expect((game as any).players.some((p: any) => p.style === "dry")).toBe(true);
    expect(buildGame(config, { seed: 7 }).seats).toEqual(seats);
    expect(new Set(buildGame(config, { seed: 7, models: [HAIKU] }).seats)).toEqual(new Set([HAIKU]));
    // null in the overrides turns the config's pool off; bots turn everything off.
    expect(activePool(config, { modelPool: null })).toEqual([]);
    expect(new Set(buildGame(config, { seed: 7, bots: true }).seats)).toEqual(new Set(["bot/scripted"]));
    expect(standInModels(config).slice(0, 3)).toEqual([OPUS, HAIKU, FABLE]);
  });
});

describe("model pool in rooms", () => {
  test("the host sets counts within the AI seats, and the game uses them", async () => {
    const server = new RoomServer();
    const room = server.create({ config: { preset: "6", modelPool: parsePool(`${HAIKU}=3,${OPUS}=2`) }, overrides: { seed: 3 }, humanSeats: 1 });
    expect(room.settings.modelPool).toEqual([{ model: HAIKU, count: 3 }, { model: OPUS, count: 2 }, { model: "bot", count: 0 }]);
    expect(room.poolModels()).toEqual([HAIKU, OPUS, "bot"]);
    expect(() => room.configure({ modelPool: [{ model: HAIKU, count: 6 }] })).toThrow(/6 models for 5 AI seats/);
    expect(() => room.configure({ modelPool: [{ model: "ollama/other", count: 1 }] })).toThrow(/room's AI models/);
    room.configure({ modelPool: [{ model: OPUS, count: 4 }, { model: "bot", count: 1 }] });
    expect(room.settings.modelPool).toEqual([{ model: HAIKU, count: 0 }, { model: OPUS, count: 4 }, { model: "bot", count: 1 }]);
    // More seats for people: the extra models come off the biggest count.
    room.configure({ humanSeats: 3 });
    expect(room.settings.modelPool).toEqual([{ model: HAIKU, count: 0 }, { model: OPUS, count: 2 }, { model: "bot", count: 1 }]);
    room.configure({ humanSeats: 1, modelPool: [{ model: OPUS, count: 4 }, { model: "bot", count: 1 }] });
    room.start();
    const seats: string[] = (room as any).game.players.map((p: any) => p.agent.label);
    // Nobody joined, so all 6 seats are AI: 4 + 1 from the counts, the sixth drawn from the pool.
    expect(seats.filter((x) => x === HAIKU)).toHaveLength(0);
    expect(seats.filter((x) => x === OPUS).length).toBeGreaterThanOrEqual(4);
    expect(seats.filter((x) => x === "bot/scripted").length).toBeGreaterThanOrEqual(1);
  });

  test("turning the pool off falls back to the setup's models", () => {
    const server = new RoomServer();
    const room = server.create({ config: { preset: "6", defaultModel: FABLE, modelPool: parsePool(`${HAIKU}=5`) }, overrides: { seed: 3 }, humanSeats: 1 });
    room.configure({ modelPool: null });
    room.start();
    expect(new Set((room as any).game.players.map((p: any) => p.agent.label))).toEqual(new Set([FABLE]));
  });
});

describe("model pool in the admin app", () => {
  async function create(app: AppServer, body: Record<string, unknown>) {
    const res = await app.handle(new Request("http://x/api/admin/game", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-admin-key": "k" } }));
    return { status: res.status, data: await res.json() as any };
  }
  const roles = { werewolf: 2, villager: 2, seer: 1, guard: 1 };

  test("the counts must match the AI seats", async () => {
    const app = new AppServer({ adminKey: "k", outDir: "/tmp/werewolf-pool-test" });
    let r = await create(app, { roles, humanSeats: 2, modelPool: [{ model: HAIKU, count: 3 }] });
    expect(r.status).toBe(400);
    expect(r.data.error).toMatch(/3 models for 4 AI seats/);
    r = await create(app, { roles, humanSeats: 2, modelPool: [{ model: HAIKU, count: 3 }, { model: OPUS, count: 1, effort: "high", fast: true }] });
    expect(r.status).toBe(200);
  });
});
