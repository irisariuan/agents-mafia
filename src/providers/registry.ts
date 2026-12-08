import { AnthropicProvider } from "./anthropic.ts";
import { OpenAICompatibleProvider } from "./openai.ts";
import type { LLMProvider, ModelInfo, ProviderConfig } from "./types.ts";

/** Providers available with no config file. Each is used only if its key is set (Ollama needs none). */
export const DEFAULT_PROVIDERS: Record<string, ProviderConfig> = {
  anthropic: { type: "anthropic", apiKeyEnv: "ANTHROPIC_API_KEY" },
  openai: { type: "openai", baseURL: "https://api.openai.com/v1", apiKeyEnv: "OPENAI_API_KEY" },
  openrouter: { type: "openai", baseURL: "https://openrouter.ai/api/v1", apiKeyEnv: "OPENROUTER_API_KEY" },
  ollama: { type: "openai", baseURL: "http://localhost:11434/v1", jsonMode: "json_schema" },
};

export class ProviderRegistry {
  private providers = new Map<string, LLMProvider>();

  constructor(readonly configs: Record<string, ProviderConfig>) {}

  get(name: string): LLMProvider {
    let p = this.providers.get(name);
    if (p) return p;
    const config = this.configs[name];
    if (!config) throw new Error(`Unknown provider "${name}". Configured: ${Object.keys(this.configs).join(", ")}`);
    p = config.type === "anthropic" ? new AnthropicProvider(name, config) : new OpenAICompatibleProvider(name, config);
    this.providers.set(name, p);
    return p;
  }

  names(): string[] {
    return Object.keys(this.configs);
  }

  /** Is an API key available for this provider? Local servers without apiKeyEnv count as configured. */
  hasCredentials(name: string): boolean {
    const c = this.configs[name];
    if (!c) return false;
    if (c.apiKey) return true;
    if (!c.apiKeyEnv) return true;
    if (process.env[c.apiKeyEnv]) return true;
    return c.type === "anthropic" && !!process.env.ANTHROPIC_AUTH_TOKEN;
  }

  /** List models from each provider. Errors are returned per provider instead of thrown. */
  async discover(names = this.names()): Promise<{ provider: string; models: ModelInfo[]; error?: string }[]> {
    return Promise.all(
      names.map(async (provider) => {
        try {
          return { provider, models: await this.get(provider).listModels() };
        } catch (e) {
          return { provider, models: [], error: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
  }
}

/** Parse "provider/model" (the model part may itself contain slashes, e.g. openrouter/meta-llama/llama-4). */
export function parseModelRef(ref: string): { provider: string; model: string } {
  const i = ref.indexOf("/");
  if (i <= 0) throw new Error(`Model "${ref}" must be written as provider/model, e.g. anthropic/claude-opus-5-5`);
  return { provider: ref.slice(0, i), model: ref.slice(i + 1) };
}
