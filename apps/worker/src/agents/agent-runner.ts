import { generateText, isStepCount, type ModelMessage } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { Agent, LLMProvider, Message } from "@awave-agente/shared";
import { buildToolsForAgent } from "./tools/registry";

const MAX_STEPS = 5; // Max tool calling iterations
const TIMEOUT_MS = 45_000; // menor que o TTL do lock da conversa

interface RunAgentParams {
  agent: Agent;
  messages: Message[];
  currentMessage: Message;
  apiKey: string;
  organizationId: string;
}

interface RunAgentResult {
  text: string;
  model: string;
  tokensUsed: number;
  latencyMs: number;
  toolCalls: string[];
}

function createModel(provider: LLMProvider, modelName: string, apiKey: string) {
  switch (provider) {
    case "openai": {
      const openai = createOpenAI({ apiKey });
      return openai(modelName);
    }
    case "anthropic": {
      const anthropic = createAnthropic({ apiKey });
      return anthropic(modelName);
    }
    case "google": {
      const google = createGoogleGenerativeAI({ apiKey });
      return google(modelName);
    }
    default:
      throw new Error(`Unknown provider: ${provider}`);
  }
}

// Mídia sem legenda vira um marcador, para a mensagem não ir vazia.
function contentForLLM(msg: Message) {
  return msg.content.trim() || (msg.media_type ? `[${msg.media_type}]` : "");
}

// Mensagens internas (system) e vazias não vão para o LLM.
function formatHistoryForLLM(messages: Message[]): ModelMessage[] {
  return messages
    .filter((msg) => msg.role !== "system" && contentForLLM(msg))
    .map((msg) => ({
      role: msg.role === "contact" ? ("user" as const) : ("assistant" as const),
      content: contentForLLM(msg),
    }));
}

export async function runAgent(params: RunAgentParams): Promise<RunAgentResult> {
  const { agent, messages, currentMessage, apiKey, organizationId } = params;

  const startTime = Date.now();

  const result = await generateText({
    model: createModel(agent.provider, agent.model, apiKey),
    instructions: agent.system_prompt || undefined,
    messages: [
      ...formatHistoryForLLM(messages),
      { role: "user", content: contentForLLM(currentMessage) },
    ],
    tools: buildToolsForAgent({
      organizationId,
      agentId: agent.id,
      toolsConfig: agent.tools_config,
    }),
    stopWhen: isStepCount(MAX_STEPS),
    // Na última volta não há mais tools: o modelo tem que responder em texto.
    prepareStep: ({ stepNumber }) => (stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" as const } : undefined),
    temperature: agent.temperature,
    maxOutputTokens: agent.max_tokens,
    timeout: TIMEOUT_MS,
  });

  if (!result.text.trim()) {
    throw new Error(`LLM returned an empty response (finish reason: ${result.finishReason})`);
  }

  return {
    text: result.text,
    model: agent.model,
    tokensUsed: result.usage.totalTokens ?? 0,
    latencyMs: Date.now() - startTime,
    toolCalls: result.toolCalls.map((tc) => tc.toolName),
  };
}
