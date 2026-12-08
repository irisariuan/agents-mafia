import { describe, expect, test } from "bun:test";
import { knowledgeOf } from "../src/engine/knowledge.ts";
import { canSee } from "../src/engine/log.ts";
import { channelTeam } from "../src/engine/roles.ts";
import { buildGame } from "../src/setup.ts";

const ROLES = { werewolf: 2, wolf_king: 1, hidden_wolf: 1, seer: 1, witch: 1, hunter: 1, guard: 1, idiot: 1, knight: 1, gravekeeper: 1, cupid: 1, villager: 2 };

async function games() {
  const out = [];
  for (const [seed, deathReveal] of [[1, "none"], [2, "role"], [3, "team"], [4, "none"], [5, "role"], [6, "none"]] as const) {
    const { game } = buildGame({}, { bots: true, roles: ROLES, seed, rules: { deathReveal, sheriff: seed % 2 === 0 } });
    out.push(await game.run());
  }
  return out;
}

describe("what each player knows", async () => {
  const all = await games();

  test("everything a player is shown to know is true", () => {
    for (const r of all) {
      for (const me of r.players) {
        const view = r.events.filter((e) => canSee(e.visibility, me.id, channelTeam(me.role)));
        for (const [id, k] of knowledgeOf(view)) {
          const p = r.players.find((x) => x.id === id)!;
          if (k.role) expect(k.role).toBe(p.role);
          if (k.team) expect(k.team).toBe(p.team);
          if (k.check === "bad") expect(p.team).toBe("wolves");
        }
        expect(knowledgeOf(view).get(me.id)?.role).toBe(me.role);
      }
    }
  });

  test("nothing leaks: a player learns about others only through public events or their own role's information", () => {
    for (const r of all) {
      const publicKnown = knowledgeOf(r.events.filter((e) => e.visibility.kind === "public"));
      for (const me of r.players) {
        const view = r.events.filter((e) => canSee(e.visibility, me.id, channelTeam(me.role)));
        const known = knowledgeOf(view);
        const lover = view.some((e) => e.type === "lovers");
        const informed = lover || me.role === "seer" || me.role === "gravekeeper" || channelTeam(me.role) === "wolves" || me.role === "hidden_wolf";
        for (const [id, k] of known) {
          if (id === me.id || informed) continue;
          // Plain players: exactly what the table was told.
          expect(k).toEqual(publicKnown.get(id)!);
        }
        // Wolves (not the Hidden Wolf) never learn who the Hidden Wolf is.
        if (me.role !== "hidden_wolf") {
          const hw = r.players.find((p) => p.role === "hidden_wolf")!;
          const k = known.get(hw.id);
          if (k && !publicKnown.get(hw.id)) expect(k.team).toBeUndefined();
        }
      }
    }
  });

  test("wolves know each other, seers keep their results, lovers know their partner", () => {
    let seen = { wolves: 0, seer: 0, lovers: 0 };
    for (const r of all) {
      const huntingWolves = r.players.filter((p) => p.team === "wolves" && p.role !== "hidden_wolf");
      for (const me of r.players) {
        const view = r.events.filter((e) => canSee(e.visibility, me.id, channelTeam(me.role)));
        const known = knowledgeOf(view);
        if (huntingWolves.some((w) => w.id === me.id) || me.role === "hidden_wolf") {
          for (const w of huntingWolves) expect(known.get(w.id)?.team ?? (known.get(w.id)?.role ? "wolves" : undefined)).toBe("wolves");
          seen.wolves++;
        }
        for (const e of view.filter((x) => x.type === "seer_result")) {
          expect(known.get(e.data!.target as string)?.check).toBe(e.data!.wolf ? "bad" : "good");
          seen.seer++;
        }
        const li = view.find((x) => x.type === "lovers" && x.data?.partner);
        if (li) {
          expect(known.get(li.data!.partner as string)?.role).toBe(r.players.find((p) => p.id === li.data!.partner)!.role);
          seen.lovers++;
        }
      }
    }
    expect(seen.wolves).toBeGreaterThan(0);
    expect(seen.seer).toBeGreaterThan(0);
    expect(seen.lovers).toBeGreaterThan(0);
  });
});
