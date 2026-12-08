import type { Agent, AgentResult, DecideHooks } from "../engine/game.ts";
import type { Decision, DecisionRequest, PlayerView } from "../engine/types.ts";
import type { Effort, LLMProvider } from "../providers/types.ts";
import { ProviderError, RefusalError, type CompletionRequest, type CompletionResult } from "../providers/types.ts";
import { decisionSchema, minimalSystemPrompt, reflectionSchema, systemPrompt, userPrompt } from "./prompts.ts";
import { addUsage, type TokenUsage } from "../providers/pricing.ts";

export interface LLMAgentOptions {
  provider: LLMProvider;
  model: string;
  effort?: Effort;
  /** Show the API's own thinking summary in the brain log (off by default). */
  showThinking?: boolean;
  /** Ask for the provider's fast output mode where the model takes it (higher price per token). */
  fast?: boolean;
  maxTokens?: number;
  /** Retries after an invalid reply (bad JSON, illegal target). */
  retries?: number;
  /** Automatic retries when the request itself fails (network, timeout, 429, 5xx). */
  retry?: Partial<RetryPolicy>;
}

export interface RetryPolicy {
  /** Retries after the first failed request, before asking the host. */
  retries: number;
  /** First backoff; doubles each time. */
  baseDelayMs: number;
  /** Longest backoff (a longer Retry-After from the server still wins, up to 2 minutes). */
  maxDelayMs: number;
}

export const DEFAULT_RETRY: RetryPolicy = { retries: 4, baseDelayMs: 1000, maxDelayMs: 30000 };

/** Exponential backoff with jitter (50-100% of the step), or the server's Retry-After if longer. */
export function backoffMs(attempt: number, policy: RetryPolicy, retryAfter?: number, random = Math.random): number {
  const step = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** attempt);
  const jittered = step * (0.5 + random() * 0.5);
  return Math.round(retryAfter !== undefined ? Math.min(Math.max(jittered, retryAfter), 120000) : jittered);
}

/** Pull a JSON object out of a model reply, tolerating code fences and stray text. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1]);
    } catch {
      // fall through
    }
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
  throw new Error("no JSON object in reply");
}

/**
 * Read a string field out of JSON that is still arriving, e.g. `{"notes":"..","speech":"Hello, I th`
 * gives "Hello, I th". Returns null until the field has started. Handles escapes, and stops before
 * an escape that is cut off.
 */
export function partialJsonString(text: string, key: string): string | null {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(text);
  if (!m) return null;
  let out = "";
  for (let i = m.index + m[0].length; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') return out;
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = text[i + 1];
    if (n === undefined) return out;
    if (n === "u") {
      const hex = text.slice(i + 2, i + 6);
      if (hex.length < 4) return out;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
      continue;
    }
    out += ({ n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" } as Record<string, string>)[n] ?? n;
    i++;
  }
  return out;
}

/** Turn raw JSON into a Decision and check it against the request. Throws with a message the model can act on. */
export function toDecision(raw: unknown, req: DecisionRequest): Decision {
  if (!raw || typeof raw !== "object") throw new Error("reply must be a JSON object");
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  // `assessment` is the agent-facing name; it is stored as the brain entry's `thinking`.
  const d: Decision = { thinking: str(r.assessment) ?? str(r.thinking), notes: str(r.notes) };
  const targetRaw = str(r.target)?.trim();
  const target = !targetRaw || targetRaw.toLowerCase() === "none" || targetRaw.toLowerCase() === "null" ? null : targetRaw.toUpperCase();

  if (["speak", "last_words", "wolf_chat"].includes(req.kind)) {
    const pass = r.pass;
    if (req.canPass && (pass === true || pass === "true" || pass === "yes")) {
      d.pass = true;
      return d;
    }
    d.speech = str(r.speech);
    if (!d.speech?.trim()) throw new Error(req.canPass ? '"speech" must be a non-empty string, or set "pass" to true' : '"speech" must be a non-empty string');
    const long = r.long_speech ?? r.longSpeech;
    if (req.longSpeechCost && (long === true || long === "true" || long === "yes")) d.longSpeech = true;
    return d;
  }
  if (req.kind === "raise_hand") {
    const v = r.raise_hand ?? r.raiseHand;
    if (typeof v === "boolean") d.raiseHand = v;
    else if (v === "true" || v === "yes") d.raiseHand = true;
    else if (v === "false" || v === "no") d.raiseHand = false;
    else throw new Error('"raise_hand" must be true or false');
    const i = r.interrupt;
    if ((req.canInterrupt || req.interruptCost) && (i === true || i === "true" || i === "yes")) d.interrupt = true;
    return d;
  }
  if (req.kind === "interrupt") {
    const v = r.interrupt;
    if (typeof v === "boolean") d.interrupt = v;
    else if (v === "true" || v === "yes") d.interrupt = true;
    else if (v === "false" || v === "no") d.interrupt = false;
    else throw new Error('"interrupt" must be true or false');
    return d;
  }
  if (req.kind === "witch_act") {
    const action = (str(r.action) ?? "none").toLowerCase();
    if (action !== "save" && action !== "poison" && action !== "none") throw new Error('"action" must be "save", "poison" or "none"');
    if (action === "save" && !req.witch?.canSave) throw new Error("you cannot use the save potion now");
    if (action === "poison") {
      if (!req.witch?.canPoison) throw new Error("you have no poison left");
      if (!target || !req.options?.includes(target)) throw new Error(`poison target must be one of: ${req.options?.join(", ")}`);
    }
    d.action = action;
    d.target = action === "poison" ? target : null;
    return d;
  }
  const bool = (v: unknown) => (typeof v === "boolean" ? v : v === "true" || v === "yes" ? true : v === "false" || v === "no" ? false : undefined);
  if (req.kind === "sheriff_run" || req.kind === "sheriff_withdraw" || req.kind === "wolf_self_destruct") {
    const key = req.kind === "sheriff_run" ? "run" : req.kind === "sheriff_withdraw" ? "withdraw" : "destruct";
    const v = bool(r[key]);
    if (v === undefined) throw new Error(`"${key}" must be true or false`);
    d[key] = v;
    return d;
  }
  if (req.kind === "white_wolf_explode") {
    // "destruct" says whether to self-destruct; "target" is who to take along, or none.
    const v = bool(r.destruct);
    if (v === undefined && r.destruct !== undefined) throw new Error('"destruct" must be true or false');
    const destruct = v ?? target !== null;
    d.destruct = destruct;
    if (!destruct || target === null) {
      d.target = null;
      return d;
    }
    if (!req.options?.includes(target)) throw new Error(`"${targetRaw}" is not a legal choice. Choose one of: ${req.options?.join(", ")}, or none`);
    d.target = target;
    return d;
  }
  if (req.kind === "sheriff_order") {
    const v = str(r.direction)?.toLowerCase().replace(/[\s_-]/g, "");
    if (v !== "clockwise" && v !== "counterclockwise" && v !== "anticlockwise") throw new Error('"direction" must be "clockwise" or "counterclockwise"');
    d.direction = v === "clockwise" ? "clockwise" : "counterclockwise";
    return d;
  }
  if (req.kind === "cupid_link") {
    const secondRaw = str(r.second_target ?? r.target2)?.trim().toUpperCase();
    const legal = req.options?.join(", ");
    if (!target || !req.options?.includes(target)) throw new Error(`"target" must be one of: ${legal}`);
    if (!secondRaw || !req.options.includes(secondRaw)) throw new Error(`"second_target" must be one of: ${legal}`);
    if (secondRaw === target) throw new Error('"target" and "second_target" must be two different players');
    d.target = target;
    d.target2 = secondRaw;
    return d;
  }
  if (target === null) {
    if (!req.allowNone) throw new Error(`you must choose one of: ${req.options?.join(", ")}`);
    d.target = null;
    return d;
  }
  if (!req.options?.includes(target)) {
    throw new Error(`"${targetRaw}" is not a legal choice. Choose one of: ${req.options?.join(", ")}${req.allowNone ? ", or none" : ""}`);
  }
  d.target = target;
  return d;
}

/**
 * An LLM player. Each decision is one stateless call built from the player's
 * own view: role card + own notebook + events they can see. Nothing else
 * reaches the model, so a player cannot learn hidden information.
 */
export class LLMAgent implements Agent {
  readonly label: string;
  /** Lessons from past games, shown in the system prompt. Set before the game starts. */
  memories: string[] = [];
  constructor(private opts: LLMAgentOptions) {
    this.label = `${opts.provider.name}/${opts.model}`;
  }

  /** Tokens and cost of the last reflect() call, for the game's cost counter. */
  reflectUsage?: TokenUsage;

  /** After the game: ask for a short note of lessons for future games. Returns the text. */
  async reflect(view: PlayerView, prompt: string): Promise<string> {
    this.reflectUsage = {};
    const user = `${userPrompt(view, { kind: "speak", day: view.events.at(-1)?.day ?? 0, prompt }, true).replace(/\n\nReply with JSON only[\s\S]*$/, "")}\n\nReply with JSON only, in this shape: {"lessons": "..."}`;
    let lastError = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.request({
        model: this.opts.model,
        system: minimalSystemPrompt(view),
        user,
        schema: reflectionSchema(),
        maxTokens: this.opts.maxTokens ?? 16000,
        effort: this.opts.effort,
        fast: this.opts.fast,
      });
      this.reflectUsage = addUsage(this.reflectUsage, res.usage);
      try {
        const raw = extractJson(res.text) as Record<string, unknown>;
        const text = typeof raw?.lessons === "string" ? raw.lessons : typeof raw?.notes === "string" ? raw.notes : "";
        if (text.trim()) return text.trim();
        lastError = '"lessons" must be a non-empty string';
      } catch (e) {
        // Some models answer in plain text; take it as the note.
        if (res.text.trim() && !res.text.trim().startsWith("{")) return res.text.trim();
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    throw new Error(lastError);
  }

  private hooks?: DecideHooks;

  async decide(view: PlayerView, req: DecisionRequest, hooks?: DecideHooks): Promise<AgentResult> {
    this.hooks = hooks;
    const usage: TokenUsage = {};
    const first = await this.attempt(view, req, false, usage);
    if (first.ok) return { decision: first.decision, meta: { model: this.label, usage, error: first.note } };
    if (!first.refused) {
      // Let the engine apply its safe default; the error lands in the brain log.
      return { decision: {}, meta: { model: this.label, usage, error: first.error, fallback: true } };
    }
    // The model declined the normal prompt. Try once more with a minimal prompt that asks only for the move.
    const second = await this.attempt(view, req, true, usage);
    this.hooks = undefined;
    if (second.ok) {
      return { decision: second.decision, meta: { model: this.label, usage, error: `${first.error}; used the minimal prompt` } };
    }
    return { decision: {}, meta: { model: this.label, usage, error: `${first.error}; minimal prompt: ${second.error}`, fallback: true } };
  }

  /**
   * One model request with automatic retries: backoff with jitter, honoring Retry-After, for
   * failures a retry can fix. When retries run out (or the error is not retryable) the host is
   * asked: retry again, skip (throw, so the engine makes its default move), or stop the game.
   * Refusals are never retried here; decide() handles them with the minimal prompt.
   */
  private async request(req: CompletionRequest, restart?: () => void): Promise<CompletionResult> {
    const policy = { ...DEFAULT_RETRY, ...this.opts.retry };
    for (let n = 0, made = 0; ; n++) {
      try {
        made++;
        return await this.opts.provider.complete(req);
      } catch (e) {
        if (e instanceof RefusalError) throw e;
        const message = e instanceof Error ? e.message : String(e);
        const retryable = e instanceof ProviderError ? e.retryable : false;
        if (retryable && n < policy.retries) {
          const delayMs = backoffMs(n, policy, e instanceof ProviderError ? e.retryAfterMs : undefined);
          this.hooks?.onRetry?.({ attempt: n + 1, of: policy.retries, delayMs, error: message });
          await new Promise((r) => setTimeout(r, delayMs));
          restart?.();
          continue;
        }
        const choice = this.hooks?.onFailure ? await this.hooks.onFailure({ error: message, attempts: made, retryable }) : "skip";
        if (choice === "retry") {
          restart?.();
          n = -1; // a fresh round of automatic retries
          continue;
        }
        throw new Error(choice === "stop" ? `${message} (host stopped the game)` : `${message} (gave up after ${made} request${made === 1 ? "" : "s"})`);
      }
    }
  }

  private async attempt(
    view: PlayerView,
    req: DecisionRequest,
    minimal: boolean,
    usage: TokenUsage,
  ): Promise<{ ok: true; decision: Decision; note?: string } | { ok: false; error: string; refused: boolean }> {
    const system = minimal ? minimalSystemPrompt(view) : systemPrompt(view, this.memories);
    const baseUser = userPrompt(view, req, minimal);
    const schema = decisionSchema(req, minimal);
    const retries = this.opts.retries ?? 2;
    let user = baseUser;
    let lastError = "";
    let reasoning: string | undefined;

    for (let attempt = 0; attempt <= retries; attempt++) {
      let text: string;
      // Stream the speech to listeners as the model writes it. Only the "speech" field is shown;
      // the assessment and notes stay private even while streaming.
      const onSpeech = this.hooks?.onSpeech;
      let raw = "";
      let shown = "";
      if (onSpeech && (attempt > 0 || minimal)) onSpeech("");
      // The moderator view also gets the whole reply and the model's own thinking summary as they arrive.
      // Display only: nothing here asks the model for reasoning.
      const onDraft = this.hooks?.onDraft;
      let thinkingSoFar = "";
      const onText =
        onSpeech || onDraft
          ? (chunk: string) => {
              raw += chunk;
              onDraft?.({ text: raw, thinking: thinkingSoFar });
              if (!onSpeech || /"pass"\s*:\s*true/.test(raw)) return;
              const speech = partialJsonString(raw, "speech");
              if (speech !== null && speech !== shown) {
                shown = speech;
                onSpeech(speech);
              }
            }
          : undefined;
      // The API's thinking text is only passed on (moderator draft view) when this seat shows thinking.
      const onThinking = onDraft && this.opts.showThinking
        ? (chunk: string) => {
            thinkingSoFar += chunk;
            onDraft({ text: raw, thinking: thinkingSoFar });
          }
        : undefined;
      try {
        const res = await this.request({
          onText,
          onThinking,
          model: this.opts.model,
          system,
          user,
          schema,
          maxTokens: this.opts.maxTokens ?? 16000,
          effort: this.opts.effort,
          fast: this.opts.fast,
          showThinking: this.opts.showThinking,
        }, () => {
          // A failed request may have streamed part of a reply: start the preview over.
          raw = "";
          shown = "";
          thinkingSoFar = "";
          onSpeech?.("");
        });
        text = res.text;
        reasoning = res.reasoning ?? reasoning;
        Object.assign(usage, addUsage(usage, res.usage));
      } catch (e) {
        // request() already retried and, if allowed, asked the host; this is the final outcome.
        lastError = e instanceof Error ? e.message : String(e);
        if (e instanceof RefusalError) return { ok: false, error: lastError, refused: true };
        break;
      }
      try {
        const decision = toDecision(extractJson(text), req);
        // The API's own summary goes in its own brain field, never into the agent's notes or anyone's view.
        if (reasoning && this.opts.showThinking) decision.nativeThinking = reasoning;
        return { ok: true, decision, note: attempt ? `retried ${attempt}x: ${lastError}` : undefined };
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        user = `${baseUser}\n\nYour previous reply was invalid: ${lastError}. Reply again with JSON only.`;
      }
    }
    return { ok: false, error: lastError, refused: false };
  }
}
