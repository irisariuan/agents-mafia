import { expect, test } from "bun:test";
import { shortModel } from "../ui/lib/model-name.ts";

test("short model names", () => {
  expect(shortModel("anthropic/claude-sonnet-5-5-20261001")).toBe("Sonnet 5.5");
  expect(shortModel("anthropic/claude-opus-5-5")).toBe("Opus 5.5");
  expect(shortModel("anthropic/claude-3-5-haiku-latest")).toBe("Haiku 3.5");
  expect(shortModel("openai/gpt-5")).toBe("GPT-5");
  expect(shortModel("openai/gpt-4o-mini-2024-07-18")).toBe("GPT-4o mini");
  expect(shortModel("openai/gpt-4.1-nano")).toBe("GPT-4.1 nano");
  expect(shortModel("openai/o4-mini")).toBe("o4 mini");
  expect(shortModel("openrouter/google/gemini-2.5-pro")).toBe("Gemini 2.5 Pro");
  expect(shortModel("lmstudio/qwen3-30b-a3b")).toBe("qwen3-30b-a3b");
  expect(shortModel("bot/scripted")).toBe("Bot");
  expect(shortModel("human/Ann")).toBe("Ann");
  expect(shortModel("fake/slowpoke")).toBe("slowpoke");
});
