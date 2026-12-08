import Anthropic from "@anthropic-ai/sdk";
import type { CompletionRequest, CompletionResult, Effort, LLMProvider, ModelInfo, ProviderConfig } from "./types.ts";
import { ProviderError, RefusalError } from "./types.ts";

const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];
const SERVER_FALLBACK_MODELS = /^claude-(fable-5(-[12])?|opus-5(-5)?|sonnet-5-5)$/;

/** Anthropic Messages API, with model discovery through GET /v1/models. */
export class AnthropicProvider implements LLMProvider {
  readonly type = "anthropic" as const;
  private client: Anthropic;
  private models = new Map<string, ModelInfo>();
  private noServerFallback = new Set<string>();

  /** Models that take the server-side refusal fallback (beta). Others would reject the parameter. */
  private useServerFallback(model: string): boolean {
    return SERVER_FALLBACK_MODELS.test(model) && !this.noServerFallback.has(model);
  }

  constructor(readonly name: string, config: ProviderConfig) {
    const apiKey = config.apiKey || (config.apiKeyEnv ? process.env[config.apiKeyEnv] : undefined);
    // With no key set, the SDK falls back to ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an `ant auth login` profile.
    this.client = new Anthropic({
      ...(apiKey ? { apiKey } : {}),
      ...(config.baseURL ? { baseURL: config.baseURL } : {}),
      ...(config.headers ? { defaultHeaders: config.headers } : {}),
    });
  }

  async listModels(): Promise<ModelInfo[]> {
    const out: ModelInfo[] = [];
    for await (const m of this.client.models.list({ limit: 1000 })) {
      const caps = (m as unknown as { capabilities?: Record<string, any> | null }).capabilities ?? null;
      const info: ModelInfo = {
        id: m.id,
        provider: this.name,
        displayName: m.display_name,
        createdAt: m.created_at,
        contextWindow: (m as any).max_input_tokens ?? undefined,
        maxOutputTokens: (m as any).max_tokens ?? undefined,
        lifecycle: (m as any).lifecycle ?? undefined,
        capabilities: caps
          ? {
              structuredOutputs: !!caps.structured_outputs?.supported,
              thinking: !!caps.thinking?.types?.adaptive?.supported,
              effortLevels: caps.effort?.supported ? EFFORTS.filter((e) => caps.effort?.[e]?.supported) : [],
            }
          : undefined,
      };
      this.models.set(m.id, info);
      out.push(info);
    }
    return out;
  }

  private async info(model: string): Promise<ModelInfo | undefined> {
    if (!this.models.has(model)) {
      try {
        const m = await this.client.models.retrieve(model);
        const caps = (m as any).capabilities ?? null;
        this.models.set(model, {
          id: m.id,
          provider: this.name,
          maxOutputTokens: (m as any).max_tokens ?? undefined,
          capabilities: caps
            ? {
                structuredOutputs: !!caps.structured_outputs?.supported,
                thinking: !!caps.thinking?.types?.adaptive?.supported,
                effortLevels: caps.effort?.supported ? EFFORTS.filter((e) => caps.effort?.[e]?.supported) : [],
              }
            : undefined,
        });
      } catch {
        return undefined;
      }
    }
    return this.models.get(model);
  }

  private plain(params: Anthropic.MessageCreateParamsNonStreaming, onText?: (chunk: string) => void, onThinking?: (chunk: string) => void) {
    return onText ? this.streamed(this.client.messages.stream(params) as any, onText, onThinking) : this.client.messages.create(params);
  }

  /** Forward text deltas as they arrive, then return the whole message like create() would. */
  private async streamed<M>(
    stream: { on(event: string, cb: (delta: string) => void): unknown; finalMessage(): Promise<M> },
    onText: (chunk: string) => void,
    onThinking?: (chunk: string) => void,
  ): Promise<M> {
    const safe = (fn: (c: string) => void) => (delta: string) => {
      try {
        fn(delta);
      } catch {
        // A listener error must not break the call.
      }
    };
    stream.on("text", safe(onText));
    if (onThinking) stream.on("thinking", safe(onThinking));
    return stream.finalMessage();
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const info = await this.info(req.model);
    const caps = info?.capabilities;
    const structured = caps?.structuredOutputs !== false;
    const effort = req.effort && (!caps?.effortLevels || caps.effortLevels.includes(req.effort)) ? req.effort : undefined;
    const maxTokens = Math.min(req.maxTokens, info?.maxOutputTokens ?? req.maxTokens);

    const outputConfig: Anthropic.OutputConfig = {};
    if (structured) outputConfig.format = { type: "json_schema", schema: req.schema };
    if (effort) outputConfig.effort = effort;

    const params = {
      model: req.model,
      max_tokens: maxTokens,
      system: req.system,
      messages: [{ role: "user" as const, content: req.user }],
      // Adaptive thinking helps play either way and is billed the same; "summarized" only returns
      // a readable summary of it (for the brain panel) instead of leaving the text out.
      ...(caps?.thinking ? { thinking: { type: "adaptive" as const, display: req.showThinking ? ("summarized" as const) : ("omitted" as const) } } : {}),
      ...(Object.keys(outputConfig).length ? { output_config: outputConfig } : {}),
    };

    try {
      let response: { stop_reason: string | null; stop_details?: { category?: string | null } | null; content: { type: string; text?: string; thinking?: string }[]; usage: { input_tokens: number; output_tokens: number }; model: string };
      if (this.useServerFallback(req.model)) {
        // On a policy decline the API re-runs the request on a fallback model inside the same call.
        try {
          const betaParams = { ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
          response = (req.onText
            ? await this.streamed(this.client.beta.messages.stream(betaParams as any) as any, req.onText, req.onThinking)
            : await this.client.beta.messages.create(betaParams as any)) as unknown as typeof response;
        } catch (e) {
          if (!(e instanceof Anthropic.BadRequestError)) throw e;
          // This model or account doesn't take server-side fallbacks: remember and send a plain request.
          this.noServerFallback.add(req.model);
          response = (await this.plain(params, req.onText, req.onThinking)) as unknown as typeof response;
        }
      } else {
        response = (await this.plain(params, req.onText, req.onThinking)) as unknown as typeof response;
      }
      if (response.stop_reason === "refusal") throw new RefusalError(response.stop_details?.category ?? null);
      let text = "";
      let reasoning = "";
      let redacted = 0;
      for (const block of response.content) {
        if (block.type === "text") text += block.text ?? "";
        else if (block.type === "thinking") reasoning += block.thinking ?? "";
        // Encrypted by the API; there is nothing readable to show. Each decision is a fresh
        // one-turn request, so thinking blocks never need to be passed back.
        else if (block.type === "redacted_thinking") redacted++;
      }
      if (redacted) reasoning += `${reasoning ? "\n\n" : ""}[${redacted} thinking block${redacted === 1 ? "" : "s"} redacted by the API]`;
      return {
        text,
        reasoning: req.showThinking && reasoning ? reasoning : undefined,
        usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
        model: response.model,
      };
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      if (e instanceof Anthropic.RateLimitError) throw new ProviderError(`Rate limited: ${e.message}`, true);
      if (e instanceof Anthropic.APIError) throw new ProviderError(`Anthropic API error ${e.status}: ${e.message}`, (e.status ?? 0) >= 500);
      throw e;
    }
  }
}
