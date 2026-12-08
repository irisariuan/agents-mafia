import type { Agent, AgentResult } from "../engine/game.ts";
import { Rng } from "../engine/rng.ts";
import type { DecisionRequest, PlayerView } from "../engine/types.ts";

/**
 * A simple rule-based bot. Used for tests, for filling empty seats, and for
 * running the engine without API keys. It only uses its own view.
 */
export class ScriptedAgent implements Agent {
  readonly label = "bot/scripted";
  private rng: Rng;
  constructor(seed = 1) {
    this.rng = new Rng(seed);
  }

  async decide(view: PlayerView, req: DecisionRequest): Promise<AgentResult> {
    const options = req.options ?? [];
    const pick = () => (options.length ? this.rng.pick(options) : null);
    const knownWolves = new Set<string>();
    const knownGood = new Set<string>(view.teammates);
    const checks = (view.private.checks as { target: string; wolf: boolean }[] | undefined) ?? [];
    for (const c of checks) (c.wolf ? knownWolves : knownGood).add(c.target);

    switch (req.kind) {
      case "speak":
        if (view.me.role === "seer" && checks.length) {
          const last = checks[checks.length - 1]!;
          return { decision: { speech: `I am the [[seer]]. @${last.target} is ${last.wolf ? "a [[wolf_check]]" : "[[good_check]]"}.`, thinking: "Share my check." } };
        }
        return { decision: { speech: `I am ${view.me.name}. I have nothing certain yet.`, thinking: "Stay quiet." } };
      case "raise_hand":
        // Speak up again now and then; the seer more often once they have a result.
        // A seer with a result sometimes pays to interrupt when they can afford it.
        {
          const seer = view.me.role === "seer" && checks.length > 0;
          const raiseHand = this.rng.next() < (seer ? 0.4 : 0.15);
          const interrupt = raiseHand && !!(req.canInterrupt || req.interruptCost) && seer && this.rng.next() < 0.5;
          return { decision: { raiseHand, ...(interrupt ? { interrupt } : {}) } };
        }
      case "interrupt": {
        // A seer with a result now and then cuts in after someone else speaks.
        const seer = view.me.role === "seer" && checks.length > 0;
        return { decision: { interrupt: seer && this.rng.next() < 0.2 } };
      }
      case "last_words":
        return { decision: { speech: "Good luck, everyone." } };
      case "wolf_chat":
        return { decision: { speech: "Let's pick someone quiet." } };
      case "vote": {
        const wolf = options.find((o) => knownWolves.has(o));
        if (wolf) return { decision: { target: wolf, thinking: "Vote the checked wolf." } };
        const nonTeam = options.filter((o) => !knownGood.has(o));
        return { decision: { target: nonTeam.length ? this.rng.pick(nonTeam) : pick() } };
      }
      case "witch_act": {
        const w = req.witch!;
        if (w.canSave && w.victim && this.rng.next() < 0.6) return { decision: { action: "save" } };
        if (w.canPoison && this.rng.next() < 0.2 && options.length) return { decision: { action: "poison", target: pick() } };
        return { decision: { action: "none" } };
      }
      case "hunter_shoot": {
        const wolf = options.find((o) => knownWolves.has(o));
        return { decision: { target: wolf ?? (this.rng.next() < 0.5 ? pick() : null) } };
      }
      case "wolf_king_shoot": {
        const nonTeam = options.filter((o) => !knownGood.has(o));
        return { decision: { target: nonTeam.length && this.rng.next() < 0.7 ? this.rng.pick(nonTeam) : null } };
      }
      case "wolf_self_destruct":
        return { decision: { destruct: this.rng.next() < 0.05 } };
      case "sheriff_run":
        return { decision: { run: this.rng.next() < (view.me.role === "seer" ? 0.7 : 0.3) } };
      case "sheriff_withdraw":
        return { decision: { withdraw: this.rng.next() < 0.15 } };
      case "sheriff_order":
        return { decision: { direction: this.rng.next() < 0.5 ? "clockwise" : "counterclockwise" } };
      case "sheriff_vote": {
        const nonWolf = options.filter((o) => !knownWolves.has(o));
        const mates = options.filter((o) => knownGood.has(o));
        return { decision: { target: mates.length ? this.rng.pick(mates) : nonWolf.length ? this.rng.pick(nonWolf) : null } };
      }
      case "sheriff_pass": {
        const good = options.filter((o) => knownGood.has(o) && !knownWolves.has(o));
        return { decision: { target: good.length ? this.rng.pick(good) : this.rng.next() < 0.7 ? pick() : null } };
      }
      case "cupid_link": {
        const [a, b] = this.rng.shuffle(options);
        return { decision: { target: a ?? null, target2: b ?? null } };
      }
      case "knight_duel": {
        // Duel a player another check showed as a wolf, or now and then take a chance.
        const wolf = options.find((o) => knownWolves.has(o));
        return { decision: { target: wolf ?? (this.rng.next() < 0.15 ? pick() : null) } };
      }
      case "white_wolf_explode": {
        const nonTeam = options.filter((o) => !knownGood.has(o));
        if (this.rng.next() >= 0.1) return { decision: { destruct: false, target: null } };
        return { decision: { destruct: true, target: nonTeam.length && this.rng.next() < 0.9 ? this.rng.pick(nonTeam) : null } };
      }
      case "guard_protect":
        return { decision: { target: pick() } };
      case "wolf_kill": {
        const prey = options.filter((o) => !knownGood.has(o) && o !== view.me.id);
        return { decision: { target: prey.length ? this.rng.pick(prey) : pick() } };
      }
      default:
        return { decision: { target: pick() } };
    }
  }
}
