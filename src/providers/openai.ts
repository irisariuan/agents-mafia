import OpenAI from "openai";
import type { CompletionRequest, CompletionResult, LLMProvider, ModelInfo, ProviderConfig } from "./types.ts";
import { ProviderError, RefusalError } from "./types.ts";

/** Ids that are clearly not chat models on OpenAI-style servers. */
const NON_CHAT = /(embed|whisper|tts|dall-e|gpt-image|image|moderation|audio|realtime|transcribe|sora|davinci|babbage|rerank)/i;

type JsonMode = "json_schema" | "json_object" | "none";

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

  constructor(readonly name: string, config: ProviderConfig) {
    this.baseURL = config.baseURL ?? "https://api.openai.com/v1";
    const apiKey = config.apiKey || (config.apiKeyEnv ? process.env[config.apiKeyEnv] : undefined) || "not-needed";
    this.client = new OpenAI({ apiKey, baseURL: this.baseURL, defaultHeaders: config.headers });
    this.jsonMode = config.jsonMode ?? "auto";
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
        capabilities: Array.isArray(extra.supported_parameters)
          ? {
              structuredOutputs: extra.supported_parameters.includes("structured_outputs") || extra.supported_parameters.includes("response_format"),
              thinking: extra.supported_parameters.includes("reasoning"),
            }
          : undefined,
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

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    let lastError: unknown;
    for (const mode of this.modesToTry(req.model)) {
      try {
        const res = await this.client.chat.completions.create({
          model: req.model,
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.user },
          ],
          ...(this.isOpenAI ? { max_completion_tokens: req.maxTokens } : { max_tokens: req.maxTokens }),
          ...(req.effort && this.isOpenAI ? { reasoning_effort: req.effort === "xhigh" || req.effort === "max" ? "high" : req.effort } : {}),
          ...(mode === "json_schema"
            ? { response_format: { type: "json_schema" as const, json_schema: { name: "decision", schema: req.schema } } }
            : mode === "json_object"
              ? { response_format: { type: "json_object" as const } }
              : {}),
        });
        if (this.jsonMode === "auto") this.learned.set(req.model, mode);
        const choice = res.choices[0];
        const message = choice?.message as (OpenAI.Chat.ChatCompletionMessage & { reasoning_content?: string; reasoning?: string }) | undefined;
        if (choice?.finish_reason === "content_filter") throw new RefusalError("content_filter");
        if (message?.refusal) throw new RefusalError(null, message.refusal.slice(0, 200));
        return {
          text: message?.content ?? "",
          reasoning: message?.reasoning_content ?? message?.reasoning ?? undefined,
          usage: { inputTokens: res.usage?.prompt_tokens, outputTokens: res.usage?.completion_tokens },
          model: res.model ?? req.model,
        };
      } catch (e) {
        lastError = e;
        // A 400/422 with a response_format usually means the server doesn't support that mode: try the next one.
        if (e instanceof OpenAI.APIError && (e.status === 400 || e.status === 422) && mode !== "none" && this.jsonMode === "auto") continue;
        break;
      }
    }
    const e = lastError;
    if (e instanceof ProviderError) throw e;
    if (e instanceof OpenAI.RateLimitError) throw new ProviderError(`Rate limited: ${e.message}`, true);
    if (e instanceof OpenAI.APIError) throw new ProviderError(`${this.name} API error ${e.status}: ${e.message}`, (e.status ?? 0) >= 500);
    throw e;
  }
}
