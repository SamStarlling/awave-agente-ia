import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Agent, Message } from "@awave-agente/shared";
import { runAgent } from "./agent-runner";

const mocks = vi.hoisted(() => ({ model: null as any, getFaqsByAgent: vi.fn() }));
vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => () => mocks.model }));
vi.mock("@awave-agente/database", () => ({ getAdminClient: () => ({}), getFaqsByAgent: mocks.getFaqsByAgent }));

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};
const reply = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: "stop" },
  usage,
  warnings: [],
});
const callFaq = () => ({
  content: [{ type: "tool-call" as const, toolCallId: "t1", toolName: "searchFaq", input: '{"query":"horario"}' }],
  finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
  usage,
  warnings: [],
});

const agent = {
  id: "ag",
  provider: "openai",
  model: "gpt-4o-mini",
  system_prompt: "Seja breve.",
  temperature: 0.7,
  max_tokens: 100,
  tools_config: { search_knowledge: false, search_faq: true },
} as Agent;
const message = (role: Message["role"], content: string, media_type: Message["media_type"] = null) =>
  ({ role, content, media_type }) as Message;
const run = (messages: Message[], currentMessage: Message) =>
  runAgent({ agent, messages, currentMessage, apiKey: "k", organizationId: "org" });

beforeEach(() => mocks.getFaqsByAgent.mockResolvedValue([]));

describe("runAgent", () => {
  it("não envia mensagem vazia nem interna e marca mídia sem legenda", async () => {
    mocks.model = new MockLanguageModelV4({ doGenerate: async () => reply("oi") });

    await run(
      [message("contact", "olá"), message("contact", "  "), message("system", "nota"), message("contact", "", "image"), message("human_agent", "pois não")],
      message("contact", "", "audio")
    );

    const prompt = mocks.model.doGenerateCalls[0].prompt;
    expect(prompt.map((m: any) => [m.role, m.content[0].text ?? m.content])).toEqual([
      ["system", "Seja breve."],
      ["user", "olá"],
      ["user", "[image]"],
      ["assistant", "pois não"],
      ["user", "[audio]"],
    ]);
  });

  it("executa a tool, soma o uso de todas as voltas e lista as chamadas", async () => {
    let step = 0;
    mocks.model = new MockLanguageModelV4({ doGenerate: async () => (step++ === 0 ? callFaq() : reply("às 9h")) });

    const result = await run([], message("contact", "horário?"));

    expect(result).toMatchObject({ text: "às 9h", tokensUsed: 30, toolCalls: ["searchFaq"] });
    expect(mocks.getFaqsByAgent).toHaveBeenCalledWith({}, "org", "ag");
  });

  it("proíbe tools na última volta, para sempre haver texto", async () => {
    mocks.model = new MockLanguageModelV4({
      doGenerate: async (options: any) => (options.toolChoice?.type === "none" ? reply("fim") : callFaq()),
    });

    const result = await run([], message("contact", "horário?"));

    expect(result.text).toBe("fim");
    expect(mocks.model.doGenerateCalls).toHaveLength(5);
  });

  it("falha quando a resposta vem vazia, para o job ser repetido", async () => {
    mocks.model = new MockLanguageModelV4({ doGenerate: async () => reply("") });

    await expect(run([], message("contact", "oi"))).rejects.toThrow("empty response");
  });
});
