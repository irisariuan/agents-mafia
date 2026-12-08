import OpenAI from "openai";
import type { CompletionRequest, CompletionResult, LLMProvider, ModelInfo, ProviderConfig } from "./types.ts";
import { ProviderError, RefusalError, toProviderError } from "./types.ts";

/** Ids that are clearly not chat models on OpenAI-style servers. */
const NON_CHAT = /(embed|whisper|tts|dall-e|gpt-image|image|moderation|audio|realtime|transcribe|sora|davinci|babbage|rerank)/i;

type JsonMode = "json_schema" | "json_object" | "none";

interface Collected {
  text: string;
  reasoning: string | undefined;
  refusal: string | undefined;
  finishReason: string | undefined;
  usage: { inputTokens?: number; outputTokens?: number };
  model: string;
}

/**
 * OpenAI Chat Completions API. Works with OpenAI and any compatible server
 * (OpenRouter, Ollama, LM Studio, vLLM, Groq, DeepSeek, ...) through baseURL.
 */
export class OpenAICompatibleProvider implements LLMProvider {
  readonly type = "openai" as const;
  private client: OpenAI;
  private baseURL: string;
  private jsonMode: JsonMode | "auto";
  /** Per-model JSON mode learned from errors when jsonMode is auto. */
  private learned = new Map<string, JsonMode>();
  /** Models that rejected a Responses API call with a reasoning summary (e.g. non-reasoning models). */
  private noReasoningSummary = new Set<string>();
  private responsesApi: boolean;
  /** Models that rejected `service_tier: "fast"`: later requests go at standard speed. */
  private noFast = new Set<string>();

  constructor(readonly name: string, config: ProviderConfig) {
    this.baseURL = config.baseURL ?? "https://api.openai.com/v1";
    const apiKey = config.apiKey || (config.apiKeyEnv ? process.env[config.apiKeyEnv] : undefined) || "not-needed";
    // Retries are done by the agent (backoff, jitter, Retry-After, then ask the host), not the SDK.
    this.client = new OpenAI({ apiKey, baseURL: this.baseURL, defaultHeaders: config.headers, maxRetries: 0 });
    this.jsonMode = config.jsonMode ?? "auto";
    this.responsesApi = config.responsesApi ?? this.isOpenAI;
  }

  private get isOpenAI(): boolean {
    return /api\.openai\.com/.test(this.baseURL);
  }

  async listModels(): Promise<ModelInfo[]> {
    const out: ModelInfo[] = [];
    for await (const m of this.client.models.list()) {
      if (NON_CHAT.test(m.id)) continue;
      const extra = m as unknown as Record<string, any>;
      out.push({
        id: m.id,
        provider: this.name,
        displayName: typeof extra.name === "string" ? extra.name : undefined,
        createdAt: m.created ? new Date(m.created * 1000).toISOString() : undefined,
        ownedBy: m.owned_by,
        // OpenRouter and some servers add richer fields.
        contextWindow: extra.context_length ?? extra.top_provider?.context_length ?? extra.max_model_len ?? undefined,
        maxOutputTokens: extra.top_provider?.max_completion_tokens ?? undefined,
        // Fast mode is OpenAI's own service tier; /v1/models doesn't say which models take it, so
        // there it stays unknown (offered, and dropped if the model rejects it). Other servers: no.
        capabilities: Array.isArray(extra.supported_parameters)
          ? {
              structuredOutputs: extra.supported_parameters.includes("structured_outputs") || extra.supported_parameters.includes("response_format"),
              thinking: extra.supported_parameters.includes("reasoning"),
              ...(this.isOpenAI ? {} : { fastMode: false }),
            }
          : this.isOpenAI
            ? undefined
            : { fastMode: false },
      });
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  }

  private modesToTry(model: string): JsonMode[] {
    if (this.jsonMode !== "auto") return [this.jsonMode];
    const known = this.learned.get(model);
    const all: JsonMode[] = ["json_schema", "json_object", "none"];
    return known ? all.slice(all.indexOf(known)) : all;
  }

  private fromResponse(res: OpenAI.Chat.ChatCompletion, model: string): Collected {
    const choice = res.choices[0];
    const message = choice?.message as (OpenAI.Chat.ChatCompletionMessage & { reasoning_content?: string; reasoning?: string }) | undefined;
    return {
      text: message?.content ?? "",
      reasoning: message?.reasoning_content ?? message?.reasoning ?? undefined,
      refusal: message?.refusal ?? undefined,
      finishReason: choice?.finish_reason ?? undefined,
      usage: { inputTokens: res.usage?.prompt_tokens, outputTokens: res.usage?.completion_tokens },
      model: res.model ?? model,
    };
  }

  /** Stream the reply, passing each piece of content to onText, and collect it into one result. */
  private async streamed(body: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming, onText: (chunk: string) => void, onThinking?: (chunk: string) => void): Promise<Collected> {
    // Usage in the stream is OpenAI's option; OpenRouter sends usage on its own and other servers may reject it.
    const stream = await this.client.chat.completions.create({
      ...body,
      stream: true,
      ...(this.isOpenAI ? { stream_options: { include_usage: true } } : {}),
    });
    const out: Collected = { text: "", reasoning: undefined, refusal: undefined, finishReason: undefined, usage: {}, model: body.model };
    for await (const chunk of stream) {
      if (chunk.model) out.model = chunk.model;
      if (chunk.usage) out.usage = { inputTokens: chunk.usage.prompt_tokens, outputTokens: chunk.usage.completion_tokens };
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta as { content?: string | null; refusal?: string | null; reasoning_content?: string; reasoning?: string };
      if (delta?.content) {
        out.text += delta.content;
        try {
          onText(delta.content);
        } catch {
          // A listener error must not break the call.
        }
      }
      const r = delta?.reasoning_content ?? delta?.reasoning;
      if (r) {
        out.reasoning = (out.reasoning ?? "") + r;
        try {
          onThinking?.(r);
        } catch {
          // A listener error must not break the call.
        }
      }
      if (delta?.refusal) out.refusal = (out.refusal ?? "") + delta.refusal;
      if (choice.finish_reason) out.finishReason = choice.finish_reason;
    }
    return out;
  }

  /**
   * OpenAI's Responses API, used only when showThinking is on, because only it returns a
   * reasoning summary. Returns null if this model doesn't take one, so the caller falls back
   * to Chat Completions.
   */
  private async withReasoningSummary(req: CompletionRequest, fast: boolean): Promise<CompletionResult | null> {
    const body = {
      model: req.model,
      ...(fast ? { service_tier: "fast" as const } : {}),
      instructions: req.system,
      input: req.user,
      max_output_tokens: req.maxTokens,
      reasoning: { summary: "auto" as const, ...(req.effort ? { effort: req.effort === "xhigh" || req.effort === "max" ? ("high" as const) : req.effort } : {}) },
      text: { format: { type: "json_schema" as const, name: "decision", schema: req.schema, strict: false } },
    };
    let text = "";
    let summary = "";
    let refusal = "";
    let incomplete: string | undefined;
    let usage: CompletionResult["usage"] = {};
    let model = req.model;
    try {
      if (req.onText) {
        const stream = await this.client.responses.create({ ...body, stream: true });
        for await (const ev of stream) {
          if (ev.type === "response.output_text.delta") {
            text += ev.delta;
            try {
              req.onText(ev.delta);
            } catch {
              // A listener error must not break the call.
            }
          } else if (ev.type === "response.reasoning_summary_text.delta") {
            summary += ev.delta;
            try {
              req.onThinking?.(ev.delta);
            } catch {
              // A listener error must not break the call.
            }
          } else if (ev.type === "response.reasoning_summary_text.done") {
            summary += "\n\n";
            req.onThinking?.("\n\n");
          }
          else if (ev.type === "response.refusal.delta") refusal += ev.delta;
          else if (ev.type === "response.completed" || ev.type === "response.incomplete") {
            model = ev.response.model ?? model;
            usage = { inputTokens: ev.response.usage?.input_tokens, outputTokens: ev.response.usage?.output_tokens };
            incomplete = ev.response.incomplete_details?.reason ?? undefined;
          }
        }
      } else {
        const res = await this.client.responses.create(body);
        model = res.model ?? model;
        usage = { inputTokens: res.usage?.input_tokens, outputTokens: res.usage?.output_tokens };
        incomplete = res.incomplete_details?.reason ?? undefined;
        for (const item of res.output) {
          if (item.type === "reasoning") summary += item.summary.map((s) => s.text).join("\n\n") + "\n\n";
          else if (item.type === "message") {
            for (const c of item.content) {
              if (c.type === "output_text") text += c.text;
              else if (c.type === "refusal") refusal += c.refusal;
            }
          }
        }
      }
    } catch (e) {
      // With fast mode on, a 400 may be about service_tier: complete() retries at standard speed first.
      if (e instanceof OpenAI.APIError && (e.status === 400 || e.status === 404 || e.status === 422) && !fast) {
        this.noReasoningSummary.add(req.model);
        return null;
      }
      throw e;
    }
    if (incomplete === "content_filter") throw new RefusalError("content_filter");
    if (refusal) throw new RefusalError(null, refusal.slice(0, 200));
    return { text, reasoning: summary.trim() || undefined, usage, model };
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    // Fast mode (service_tier "fast", formerly "priority") is OpenAI's own; compatible servers don't get it.
    const fast = !!req.fast && this.isOpenAI && !this.noFast.has(req.model);
    try {
      return await this.completeAt(req, fast);
    } catch (e) {
      if (fast && e instanceof ProviderError && (e.status === 400 || e.status === 422 || e.status === 429)) {
        // 400/422: this model doesn't take fast mode, so stop asking. 429: fast mode's own rate limit,
        // so this one request goes at standard speed.
        if (e.status !== 429) this.noFast.add(req.model);
        return this.completeAt(req, false);
      }
      throw e;
    }
  }

  private async completeAt(req: CompletionRequest, fast: boolean): Promise<CompletionResult> {
    if (req.showThinking && this.responsesApi && !this.noReasoningSummary.has(req.model)) {
      try {
        const res = await this.withReasoningSummary(req, fast);
        if (res) return res;
      } catch (e) {
        throw toProviderError(e, this.name);
      }
    }
    let lastError: unknown;
    for (const mode of this.modesToTry(req.model)) {
      try {
        const body = {
          model: req.model,
          messages: [
            { role: "system" as const, content: req.system },
            { role: "user" as const, content: req.user },
          ],
          ...(this.isOpenAI ? { max_completion_tokens: req.maxTokens } : { max_tokens: req.maxTokens }),
          ...(fast ? { service_tier: "fast" as const } : {}),
          ...(req.effort && this.isOpenAI ? { reasoning_effort: req.effort === "xhigh" || req.effort === "max" ? "high" : req.effort } : {}),
          ...(mode === "json_schema"
            ? { response_format: { type: "json_schema" as const, json_schema: { name: "decision", schema: req.schema } } }
            : mode === "json_object"
              ? { response_format: { type: "json_object" as const } }
              : {}),
        } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming;
        const out = req.onText ? await this.streamed(body, req.onText, req.onThinking) : this.fromResponse(await this.client.chat.completions.create(body), req.model);
        if (this.jsonMode === "auto") this.learned.set(req.model, mode);
        if (out.finishReason === "content_filter") throw new RefusalError("content_filter");
        if (out.refusal) throw new RefusalError(null, out.refusal.slice(0, 200));
        // Compatible servers (DeepSeek, vLLM, OpenRouter...) may send reasoning_content; keep it only when asked.
        return { text: out.text, reasoning: req.showThinking ? out.reasoning : undefined, usage: out.usage, model: out.model };
      } catch (e) {
        lastError = e;
        // A 400/422 with a response_format usually means the server doesn't support that mode: try the next one.
        // With fast mode on, the 400 may be about service_tier instead: complete() retries at standard speed.
        if (e instanceof OpenAI.APIError && (e.status === 400 || e.status === 422) && mode !== "none" && this.jsonMode === "auto" && !fast) continue;
        break;
      }
    }
    const e = lastError;
    throw toProviderError(e, this.name);
  }
}
