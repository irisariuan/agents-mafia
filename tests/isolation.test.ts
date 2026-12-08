import { describe, expect, test } from "bun:test";
import { userPrompt, systemPrompt } from "../src/agents/prompts.ts";
import { ScriptedAgent } from "../src/agents/scripted.ts";
import { PRESETS, totalPlayers } from "../src/engine/config.ts";
import { Game, type Agent, type AgentResult } from "../src/engine/game.ts";
import { canSee } from "../src/engine/log.ts";
import type { DecisionRequest, PlayerView } from "../src/engine/types.ts";

/** Wraps a bot and keeps every view and prompt it was given. */
class Recorder implements Agent {
  readonly label = "test/recorder";
  seen: { view: PlayerView; req: DecisionRequest; prompt: string }[] = [];
  private bot: ScriptedAgent;
  constructor(seed: number) {
    this.bot = new ScriptedAgent(seed);
  }
  async decide(view: PlayerView, req: DecisionRequest): Promise<AgentResult> {
    this.seen.push({ view, req, prompt: systemPrompt(view) + "\n" + userPrompt(view, req) });
    return this.bot.decide(view, req);
  }
}

async function playRecorded(seed: number, preset = "12") {
  const roles = PRESETS[preset]!.roles;
  const agents = Array.from({ length: totalPlayers(roles) }, (_, i) => new Recorder(seed * 100 + i));
  const game = new Game({ roles, agents, seed, rules: PRESETS[preset]!.rules });
  const result = await game.run();
  return { result, agents };
}

describe("information isolation", () => {
  test("every view only contains events the player may see, across 40 games", async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { result, agents } = await playRecorded(seed, seed % 2 ? "12" : "9");
      result.players.forEach((p, i) => {
        for (const { view } of agents[i]!.seen) {
          expect(view.me.id).toBe(p.id);
          for (const e of view.events) expect(canSee(e.visibility, p.id, p.team)).toBe(true);
          // No other player's role in the table or the private block.
          for (const other of view.players) expect(other).not.toHaveProperty("role");
          if (p.team !== "wolves") expect(view.teammates).toEqual([]);
          // Only the owner's role assignment is visible.
          const assignments = view.events.filter((e) => e.type === "role_assigned");
          expect(assignments.map((e) => e.actor)).toEqual([p.id]);
          if (p.role !== "seer") expect(view.events.some((e) => e.type === "seer_result")).toBe(false);
          if (p.role !== "witch") expect(view.events.some((e) => e.type === "witch_info" || e.type === "witch_action")).toBe(false);
          if (p.role !== "guard") expect(view.events.some((e) => e.type === "guard_protect")).toBe(false);
          if (p.team !== "wolves") expect(view.events.some((e) => ["wolf_chat", "wolf_vote", "wolf_target", "wolf_roster"].includes(e.type))).toBe(false);
          expect(view.events.some((e) => e.type === "night_resolution")).toBe(false);
        }
      });
    }
  });

  test("prompts never contain another player's hidden role or notebook", async () => {
    const { result, agents } = await playRecorded(7);
    result.players.forEach((p, i) => {
      for (const { prompt, view } of agents[i]!.seen) {
        // Final role reveal happens after the last decision, so no prompt should list everyone's role.
        expect(prompt).not.toContain("Roles: ");
        if (p.team !== "wolves") expect(prompt).not.toContain("[wolves only]");
        for (const other of result.players) {
          if (other.id === p.id) continue;
          if (p.team === "wolves" && other.team === "wolves") continue;
          // The engine phrase that would leak a role directly.
          expect(prompt).not.toContain(`You are ${other.name} (${other.id})`);
        }
        expect(view.notebook).toBe(result.brains[p.id]!.entries.length ? view.notebook : "");
      }
    });
  });

  test("views are copies: an agent cannot change the game log", async () => {
    const roles = PRESETS["6"]!.roles;
    const vandal: Agent = {
      label: "test/vandal",
      async decide(view, req) {
        for (const e of view.events) e.text = "tampered";
        view.players.forEach((p) => (p.alive = false));
        return new ScriptedAgent(1).decide(view, req);
      },
    };
    const agents = [vandal, ...Array.from({ length: totalPlayers(roles) - 1 }, (_, i) => new ScriptedAgent(i + 2))];
    const r = await new Game({ roles, agents, seed: 3, rules: PRESETS["6"]!.rules }).run();
    expect(r.events.some((e) => e.text === "tampered")).toBe(false);
  });

  test("dead players' notebooks and thinking never reach other players", async () => {
    const { result, agents } = await playRecorded(11);
    const allThinking = Object.values(result.brains).flatMap((b) => b.entries.map((e) => e.thinking)).filter(Boolean) as string[];
    expect(allThinking.length).toBeGreaterThan(0);
    for (const a of agents) for (const { view } of a.seen) for (const e of view.events) expect(e.data?.thinking).toBeUndefined();
  });
});
