import type { Agent, AgentResult, DecideHooks } from "../engine/game.ts";
import type { Decision, DecisionRequest, PlayerView } from "../engine/types.ts";
import { toDecision } from "./llm.ts";

/** Longest a person gets to decide whether to interrupt after a speech. */
export const INTERRUPT_SECONDS = 20;

export interface PendingTurn {
  id: number;
  request: DecisionRequest;
  /** When the turn times out (ms since epoch), or null for no limit. */
  deadline: number | null;
}

/**
 * A seat played by a person. The engine calls decide() exactly as it does for
 * an LLM; the promise resolves when the person submits a move (or the turn
 * times out, in which case the engine makes its safe default move).
 * The person sees the same PlayerView an agent would get, nothing more.
 */
export class HumanAgent implements Agent {
  readonly label: string;
  private pending:
    | (PendingTurn & { view: PlayerView; hooks?: DecideHooks; resolve: (r: AgentResult) => void; timer?: ReturnType<typeof setTimeout> })
    | null = null;
  /**
   * While set, an AI plays this seat (the person left or lost their connection). It decides from the
   * same view the person would get: the seat's role, private info, visible events and the person's notes.
   */
  private standIn: Agent | null = null;
  private turnCounter = 0;
  /** The person's private notepad, kept with their brain log like an agent's notebook. */
  notes = "";
  /** Called whenever a turn opens or closes, so a server can push the change to the browser. */
  onChange?: () => void;

  constructor(readonly name: string, private turnSeconds: number | null = 300) {
    this.label = `human/${name}`;
  }

  decide(view: PlayerView, request: DecisionRequest, hooks?: DecideHooks): Promise<AgentResult> {
    if (this.standIn) return this.delegate(this.standIn, view, request, hooks);
    // The after-speech interrupt check comes after every speech, so it gets a short clock;
    // letting it run out simply means "don't interrupt".
    const seconds = request.kind === "interrupt" ? Math.min(this.turnSeconds ?? INTERRUPT_SECONDS, INTERRUPT_SECONDS) : this.turnSeconds;
    return new Promise((resolve) => {
      const id = ++this.turnCounter;
      const deadline = seconds ? Date.now() + seconds * 1000 : null;
      const timer = seconds
        ? setTimeout(() => {
            if (this.pending?.id !== id) return;
            this.pending = null;
            resolve({ decision: {}, meta: { error: "turn timed out", fallback: true } });
            this.onChange?.();
          }, seconds * 1000)
        : undefined;
      this.pending = { id, request, deadline, view, hooks, resolve, timer };
      this.onChange?.();
    });
  }

  /** The turn waiting for this person, if any. */
  currentTurn(): PendingTurn | null {
    if (!this.pending) return null;
    const { id, request, deadline } = this.pending;
    return { id, request, deadline };
  }

  /** Submit a move. Throws a readable error if the move is not legal. */
  submit(turnId: number, raw: Record<string, unknown>): void {
    const p = this.pending;
    if (!p || p.id !== turnId) throw new Error("That turn is over.");
    if (typeof raw.notes === "string") this.notes = raw.notes.slice(0, 4000);
    const decision: Decision = toDecision({ ...raw, notes: this.notes }, p.request);
    if (p.timer) clearTimeout(p.timer);
    this.pending = null;
    p.resolve({ decision, meta: { model: this.label } });
    this.onChange?.();
  }

  /** Is an AI playing this seat right now? */
  get away(): boolean {
    return this.standIn !== null;
  }

  /** Let an AI play this seat from now on. A move the person still owes is handed to it straight away. */
  takeOver(agent: Agent): void {
    this.standIn = agent;
    const p = this.pending;
    if (p) {
      if (p.timer) clearTimeout(p.timer);
      this.pending = null;
      void this.delegate(agent, p.view, p.request, p.hooks).then(p.resolve);
    }
    this.onChange?.();
  }

  /** The person is back: their next move is theirs again. A move the AI is making now still finishes. */
  handBack(): void {
    this.standIn = null;
    this.onChange?.();
  }

  private async delegate(agent: Agent, view: PlayerView, request: DecisionRequest, hooks?: DecideHooks): Promise<AgentResult> {
    try {
      const r = await agent.decide(view, request, hooks);
      return { ...r, meta: { ...r.meta, model: r.meta?.model ?? agent.label, standIn: true } };
    } catch (e) {
      return { decision: {}, meta: { error: e instanceof Error ? e.message : String(e), fallback: true, model: agent.label, standIn: true } };
    }
  }

  /** Stop waiting (e.g. server shutting down). */
  cancel(): void {
    const p = this.pending;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    this.pending = null;
    p.resolve({ decision: {}, meta: { error: "cancelled", fallback: true } });
  }
}
