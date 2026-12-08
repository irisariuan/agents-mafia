import type { Agent, AgentResult } from "../src/engine/game.ts";
import type { Decision, DecisionRequest, PlayerView } from "../src/engine/types.ts";

/** An agent whose answers come from a function. Records every view it was given. */
export class ScriptAgent implements Agent {
  readonly label = "test/script";
  views: { view: PlayerView; req: DecisionRequest }[] = [];
  constructor(private fn: (view: PlayerView, req: DecisionRequest) => Decision = defaultMove) {}
  async decide(view: PlayerView, req: DecisionRequest): Promise<AgentResult> {
    this.views.push({ view, req });
    return { decision: this.fn(view, req) };
  }
}

/** Speak "...", never use powers, vote nobody, wolves kill the first option. */
export function defaultMove(_view: PlayerView, req: DecisionRequest): Decision {
  switch (req.kind) {
    case "speak":
    case "last_words":
    case "wolf_chat":
      return { speech: "..." };
    case "witch_act":
      return { action: "none" };
    case "raise_hand":
      return { raiseHand: false };
    case "interrupt":
      return { interrupt: false };
    case "wolf_kill":
    case "seer_check":
      return { target: req.options![0]! };
    case "wolf_self_destruct":
      return { destruct: false };
    case "sheriff_run":
      return { run: false };
    case "sheriff_withdraw":
      return { withdraw: false };
    case "sheriff_order":
      return { direction: "clockwise" };
    case "cupid_link":
      return { target: req.options![0]!, target2: req.options![1]! };
    default:
      return { target: null };
  }
}

/** The wolf-kill options that are not the wolf or a known teammate (self-knife options come last). */
export function prey(view: PlayerView, req: DecisionRequest): string[] {
  return (req.options ?? []).filter((o) => o !== view.me.id && !view.teammates.includes(o));
}
