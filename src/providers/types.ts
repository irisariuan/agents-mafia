import type { ModelPrice, TokenUsage } from "./pricing.ts";
export type { ModelPrice, TokenUsage } from "./pricing.ts";

export type ProviderType = "anthropic" | "openai";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** One provider entry in the config file. */
export interface ProviderConfig {
  type: ProviderType;
  /** Base URL. Anthropic default: https://api.anthropic.com. OpenAI default: https://api.openai.com/v1. */
  baseURL?: string;
  /** Name of the env var holding the API key. Keys are never written in config files. */
  apiKeyEnv?: string;
  /** API key held in memory, e.g. typed into the web UI. Takes priority over apiKeyEnv. */
  apiKey?: string;
  /** Web UI only: write apiKey to the local save file so it survives a restart. */
  remember?: boolean;
  /** For OpenAI-compatible servers: how to ask for JSON. "auto" tries json_schema, then json_object, then plain text. */
  jsonMode?: "auto" | "json_schema" | "json_object" | "none";
  /** OpenAI-style only: use the Responses API to get reasoning summaries when a seat shows thinking.
   *  Default: on for api.openai.com, off elsewhere (most compatible servers only have Chat Completions). */
  responsesApi?: boolean;
  /** Extra headers, e.g. OpenRouter's HTTP-Referer. */
  headers?: Record<string, string>;
  /**
   * Prices in USD per million tokens, by model id, for the cost counter. They replace the built-in
   * list prices for those models; models on other servers (e.g. a self-hosted one) have none built in.
   */
  prices?: Record<string, ModelPrice>;
}

export interface ModelInfo {
  id: string;
  provider: string;
  displayName?: string;
  createdAt?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  /** What we know the model supports. Undefined means unknown. */
  capabilities?: {
    structuredOutputs?: boolean;
    thinking?: boolean;
    effortLevels?: Effort[];
    /** Takes a fast output mode (Anthropic `speed: "fast"`, OpenAI `service_tier: "fast"`) at a higher price. */
    fastMode?: boolean;
  };
  lifecycle?: string;
  ownedBy?: string;
}

export interface CompletionRequest {
  model: string;
  system: string;
  user: string;
  /** JSON schema the reply must follow. */
  schema: Record<string, unknown>;
  maxTokens: number;
  effort?: Effort;
  /**
   * Ask the API to return its own thinking summary (Anthropic `thinking.display: "summarized"`,
   * OpenAI Responses `reasoning.summary`). Off by default. It is only ever shown in brain views;
   * prompts never ask the model to write out reasoning.
   */
  showThinking?: boolean;
  /**
   * Ask for the provider's fast output mode (Anthropic `speed: "fast"`, OpenAI `service_tier: "fast"`):
   * faster replies at a premium price. Sent only where the model takes it; a model that rejects it, or a
   * fast-mode rate limit, falls back to standard speed.
   */
  fast?: boolean;
  /** If given, the reply is streamed and this is called with each new piece of text as it arrives. */
  onText?: (chunk: string) => void;
  /** With onText: called with each piece of the model's own thinking summary, when the model returns one. */
  onThinking?: (chunk: string) => void;
}

export interface CompletionResult {
  text: string;
  /** The API's own thinking summary (or reasoning_content), when showThinking was set. Brain log only. */
  reasoning?: string;
  /** Token counts and their cost in USD (costUsd null when the model's price is unknown). */
  usage?: TokenUsage;
  model: string;
}

export interface LLMProvider {
  readonly name: string;
  readonly type: ProviderType;
  listModels(): Promise<ModelInfo[]>;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
    /** How long the server asked us to wait (Retry-After), if it said. */
    readonly retryAfterMs?: number,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Statuses worth retrying: timeout, conflict, rate limit, server errors (incl. 529 overloaded). */
export function isRetryableStatus(status: number | undefined): boolean {
  return status === 408 || status === 409 || status === 429 || (status !== undefined && status >= 500);
}

/** Read Retry-After (seconds or an HTTP date) or retry-after-ms from SDK error headers. */
export function retryAfterMs(headers: unknown): number | undefined {
  const get = (k: string): string | null | undefined =>
    headers && typeof (headers as Headers).get === "function" ? (headers as Headers).get(k) : (headers as Record<string, string> | undefined)?.[k];
  const ms = Number(get("retry-after-ms"));
  if (Number.isFinite(ms) && ms > 0) return ms;
  const v = get("retry-after");
  if (!v) return undefined;
  const secs = Number(v);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

/**
 * Turn an SDK error into a ProviderError that says whether a retry can help.
 * Network failures and timeouts (no status), 408/409/429 and 5xx are retryable; 400, 401, 403, 404 are not.
 */
export function toProviderError(e: unknown, label: string): unknown {
  if (e instanceof ProviderError) return e;
  const err = e as { status?: number; headers?: unknown; message?: string; name?: string };
  if (!(e instanceof Error)) return e;
  const name = err.name ?? "";
  // SDK connection errors (APIConnectionError, APIConnectionTimeoutError) and fetch TypeErrors have no status.
  if (err.status === undefined && /Connection|Timeout|Abort|Fetch|Network/i.test(name + " " + (err.message ?? "")) && !/user abort/i.test(err.message ?? "")) {
    return new ProviderError(`${label}: network error: ${err.message}`, true);
  }
  if (typeof err.status === "number") {
    const what = err.status === 429 ? "rate limited" : err.status === 529 ? "overloaded" : `API error ${err.status}`;
    return new ProviderError(`${label} ${what}: ${err.message}`, isRetryableStatus(err.status), retryAfterMs(err.headers), err.status);
  }
  return e;
}

/** The model declined the request (a safety classifier or the model itself). Retrying the same prompt won't help. */
export class RefusalError extends ProviderError {
  constructor(readonly category: string | null, detail?: string) {
    super(`Model refused${category ? `: ${category}` : ""}${detail ? ` (${detail})` : ""}`, false);
  }
}
