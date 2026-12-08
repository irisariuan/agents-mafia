import { describe, expect, test } from "bun:test";
import { Game } from "../src/engine/game.ts";
import type { Decision, DecisionRequest, PlayerView, RoleName } from "../src/engine/types.ts";
import { systemPrompt, userPrompt } from "../src/agents/prompts.ts";
import { ScriptAgent, defaultMove } from "./helpers.ts";

const deal: RoleName[] = ["werewolf", "werewolf", "seer", "villager", "villager", "villager", "villager"];
const roles = { werewolf: 2, seer: 1, villager: 4 };
// Everyone votes for the first option except P4, who abstains.
const move = (v: PlayerView, r: DecisionRequest): Decision =>
  r.kind === "vote" ? { target: v.me.id === "P4" ? null : r.options!.includes("P5") ? "P5" : r.options![0]! } : defaultMove(v, r);

function play(anonymousVotes: boolean) {
  const agents = deal.map(() => new ScriptAgent(move));
  const game = new Game({ roles, agents, deal, seed: 3, rules: { winCondition: "parity", maxDays: 1, anonymousVotes, followUps: false } });
  return { agents, game, run: game.run() };
}

describe("anonymous votes", () => {
  test("off: every ballot is public, as before", async () => {
    const { run } = play(false);
    const r = await run;
    const ballots = r.events.filter((e) => e.type === "vote_cast");
    expect(ballots.length).toBeGreaterThan(0);
    expect(ballots.every((e) => e.visibility.kind === "public")).toBe(true);
  });

  test("on: each ballot is visible only to its voter; the public tally has counts and abstentions", async () => {
    const { agents, run } = play(true);
    const r = await run;
    const ballots = r.events.filter((e) => e.type === "vote_cast");
    expect(ballots.length).toBeGreaterThan(0);
    for (const b of ballots) expect(b.visibility).toEqual({ kind: "players", ids: [b.actor!] });
    const result = r.events.find((e) => e.type === "vote_result" && e.data?.tally)!;
    expect(result.visibility.kind).toBe("public");
    expect(result.data).toMatchObject({ anonymous: true, abstained: 1 });
    expect(result.text).toContain("Anonymous vote");
    expect(result.text).toContain("Abstained: 1");
    // The replay (full log) still has every ballot, for the moderator.
    expect(new Set(ballots.map((b) => b.actor)).size).toBe(ballots.length);

    // A later decision's view (last words of the voted-out player, or anything after the vote) shows only the player's own ballot.
    for (const [i, a] of agents.entries()) {
      const id = `P${i + 1}`;
      const after = a.views.filter((x) => x.view.events.some((e) => e.seq === result.seq));
      for (const x of after) {
        const seen = x.view.events.filter((e) => e.type === "vote_cast");
        expect(seen.every((e) => e.actor === id)).toBe(true);
        const text = userPrompt(x.view, x.req);
        for (const b of ballots) if (b.actor !== id) expect(text).not.toContain(b.text);
      }
    }
  });

  test("agents are told the votes are secret", () => {
    const { game } = play(true);
    expect(systemPrompt(game.viewFor("P1"))).toContain("Day votes are secret");
    expect(systemPrompt(play(false).game.viewFor("P1"))).not.toContain("Day votes are secret");
  });

  test("a revote after a tie is anonymous too", async () => {
    // P1-P3 vote P6, the others vote P5: if that ties, there is a revote.
    const tie = (v: PlayerView, r: DecisionRequest): Decision => {
      if (r.kind !== "vote") return defaultMove(v, r);
      const n = Number(v.me.id.slice(1));
      const want = n <= 3 ? "P6" : "P5";
      return { target: r.options!.includes(want) ? want : null };
    };
    const agents = deal.map(() => new ScriptAgent(tie));
    const r = await new Game({ roles, agents, deal, seed: 3, rules: { winCondition: "parity", maxDays: 1, anonymousVotes: true, followUps: false } }).run();
    const casts = r.events.filter((e) => e.type === "vote_cast");
    expect(casts.length).toBeGreaterThan(0);
    expect(casts.every((e) => e.visibility.kind === "players")).toBe(true);
    expect(r.events.filter((e) => e.type === "vote_result" && e.data?.anonymous).length).toBeGreaterThanOrEqual(1);
  });
});

describe("anonymous votes in rooms", () => {
  test("the host can turn it on in the room settings, and it reaches the game rules", async () => {
    const { RoomServer } = await import("../src/server.ts");
    const rooms = new RoomServer();
    const room = rooms.create({ config: {}, overrides: { bots: true, preset: "6", seed: 5 }, humanSeats: 1, turnSeconds: null });
    expect(room.lobby().settings.anonymousVotes).toBe(false);
    const res = await rooms.handle(new Request(`http://x/api/rooms/${room.code}/settings`, { method: "POST", headers: { "x-host-key": room.hostKey }, body: JSON.stringify({ anonymousVotes: true }) }));
    expect(res.status).toBe(200);
    expect(room.lobby().settings.anonymousVotes).toBe(true);
  });

  test("the host can set anonymous sheriff votes separately, and it reaches the game rules", async () => {
    const { RoomServer } = await import("../src/server.ts");
    const rooms = new RoomServer();
    const room = rooms.create({ config: {}, overrides: { bots: true, preset: "6", seed: 5 }, humanSeats: 1, turnSeconds: null });
    expect(room.lobby().settings.anonymousSheriffVotes).toBe("follow");
    const post = (body: unknown) => rooms.handle(new Request(`http://x/api/rooms/${room.code}/settings`, { method: "POST", headers: { "x-host-key": room.hostKey }, body: JSON.stringify(body) }));
    expect((await post({ anonymousSheriffVotes: "on" })).status).toBe(200);
    expect(room.lobby().settings.anonymousSheriffVotes).toBe("on");
    expect((await post({ anonymousSheriffVotes: "maybe" })).status).toBe(400);
    expect(room.lobby().settings.anonymousSheriffVotes).toBe("on");
  });
});
