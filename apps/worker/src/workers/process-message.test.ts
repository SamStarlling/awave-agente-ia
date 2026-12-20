import { DelayedError } from "bullmq";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleProcessMessageJob, processMessage } from "./process-message";

const mocks = vi.hoisted(() => ({
  createMessage: vi.fn(),
  getAgentById: vi.fn(),
  getConversationById: vi.fn(),
  getRecentMessages: vi.fn(),
  updateConversation: vi.fn(),
  runAgent: vi.fn(),
  add: vi.fn(),
  release: vi.fn(),
  acquire: vi.fn(),
  getMessageById: vi.fn(),
  getJobState: vi.fn(),
}));
vi.mock("@awave-agente/database", () => ({ getAdminClient: () => ({}), ...mocks }));
vi.mock("@awave-agente/queue", () => ({
  getRedisConnection: () => ({}),
  getSendMessageQueue: () => ({ add: mocks.add }),
  getProcessMessageQueue: () => ({ getJobState: mocks.getJobState }),
  withRedisTimeout: <T>(p: Promise<T>) => p,
}));
vi.mock("../lib/lock", () => ({ acquireConversationLock: mocks.acquire, releaseConversationLock: mocks.release }));
vi.mock("../lib/vault", () => ({ resolveApiKey: async () => "k" }));
vi.mock("../agents/agent-runner", () => ({ runAgent: mocks.runAgent }));

const job = { conversationId: "c", messageId: "m1", agentId: "a", organizationId: "o" };
const conversation = { organization_id: "o", status: "open", is_human_takeover: false, evolution_instance_id: "i", contacts: { phone: "5511" } };
const msg = (id: string, role = "contact", content = id, metadata: object | null = null) => ({
  id,
  role,
  content,
  metadata,
  media_type: null,
});

let stored: ReturnType<typeof msg>[];

beforeEach(() => {
  vi.resetAllMocks();
  stored = [msg("m0"), msg("m1")];
  mocks.release.mockResolvedValue(undefined);
  mocks.acquire.mockResolvedValue("v");
  mocks.getJobState.mockResolvedValue("completed");
  mocks.getConversationById.mockResolvedValue(conversation);
  mocks.getAgentById.mockResolvedValue({ organization_id: "o", is_active: true, provider: "openai" });
  mocks.getRecentMessages.mockImplementation(async () => [...stored]);
  mocks.createMessage.mockImplementation(async (_db, m) => {
    const saved = msg("r1", m.role, m.content, m.metadata);
    stored.push(saved);
    return saved;
  });
  mocks.runAgent.mockResolvedValue({ text: "resposta", toolCalls: [] });
});

describe("processMessage", () => {
  it("salva a resposta e enfileira o envio com o id dela como jobId", async () => {
    await processMessage(job);

    expect(stored.at(-1)).toMatchObject({ content: "resposta", metadata: { reply_to: "m1" } });
    expect(mocks.add).toHaveBeenCalledWith(
      "send-message",
      { conversationId: "c", messageId: "r1", instanceId: "i", phone: "5511", content: "resposta", organizationId: "o" },
      { jobId: "r1", attempts: 8, backoff: { type: "exponential", delay: 2000 } }
    );
  });

  it("job repetido depois de o envio falhar não gera outra resposta", async () => {
    mocks.add.mockRejectedValueOnce(new Error("redis fora"));
    await expect(processMessage(job)).rejects.toThrow("redis fora");

    await processMessage(job);

    expect(mocks.runAgent).toHaveBeenCalledTimes(1);
    expect(mocks.createMessage).toHaveBeenCalledTimes(1);
    expect(mocks.add).toHaveBeenLastCalledWith(
      "send-message",
      expect.objectContaining({ messageId: "r1" }),
      expect.objectContaining({ jobId: "r1" })
    );
  });

  it("deixa para os próprios jobs as mensagens do contato que chegaram depois", async () => {
    stored = [msg("m0"), msg("m1"), msg("m2"), msg("h", "human_agent")];

    await processMessage(job);

    const { messages, currentMessage } = mocks.runAgent.mock.calls[0][0];
    expect(messages.map((m: { id: string }) => m.id)).toEqual(["m0", "h"]);
    expect(currentMessage.id).toBe("m1");
  });

  it("descarta a resposta se um atendente assumiu durante a geração", async () => {
    mocks.getConversationById
      .mockResolvedValueOnce(conversation)
      .mockResolvedValueOnce({ ...conversation, is_human_takeover: true });

    await processMessage(job);

    expect(mocks.createMessage).not.toHaveBeenCalled();
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("libera o lock mesmo quando o modelo falha", async () => {
    mocks.runAgent.mockRejectedValue(new Error("llm"));

    await expect(processMessage(job)).rejects.toThrow("llm");

    expect(mocks.release).toHaveBeenCalledWith("c", "v");
  });

  const run = async () => {
    const moveToDelayed = vi.fn();
    const promise = handleProcessMessageJob({ data: job, moveToDelayed } as any, "token");
    return { promise, moveToDelayed };
  };

  it("com o lock ocupado, adia o job sem esperar nem gastar tentativa", async () => {
    mocks.acquire.mockResolvedValue(null);

    const { promise, moveToDelayed } = await run();

    await expect(promise).rejects.toBeInstanceOf(DelayedError);
    expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), "token");
    expect(mocks.runAgent).not.toHaveBeenCalled();
  });

  it("espera a mensagem anterior do contato, para não inverter a ordem", async () => {
    mocks.getJobState.mockResolvedValue("delayed");

    const { promise, moveToDelayed } = await run();

    await expect(promise).rejects.toBeInstanceOf(DelayedError);
    expect(mocks.getJobState).toHaveBeenCalledWith("m0");
    expect(moveToDelayed).toHaveBeenCalled();
    expect(mocks.acquire).not.toHaveBeenCalled();
  });

  it.each(["completed", "failed", "unknown"])("não trava se a anterior está %s", async (state) => {
    mocks.getJobState.mockResolvedValue(state);

    await processMessage(job);

    expect(mocks.runAgent).toHaveBeenCalled();
  });

  it.each(["conversa", "agente"])("aborta se o registro de %s é de outra empresa", async (which) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    if (which === "conversa") {
      mocks.getConversationById.mockResolvedValue({ ...conversation, organization_id: "outra" });
    } else {
      mocks.getAgentById.mockResolvedValue({ organization_id: "outra", is_active: true, provider: "openai" });
    }

    await processMessage(job);

    expect(mocks.runAgent).not.toHaveBeenCalled();
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it.each(["resolved", "closed"])("não reabre conversa %s", async (status) => {
    mocks.getConversationById.mockResolvedValue({ ...conversation, status });

    await processMessage(job);

    expect(mocks.updateConversation.mock.calls[0][2]).not.toHaveProperty("status");
    expect(mocks.add).toHaveBeenCalled();
  });

  it("não envia resposta salva se um humano assumiu", async () => {
    stored.push(msg("r1", "agent", "resposta", { reply_to: "m1" }));
    mocks.getConversationById.mockResolvedValue({ ...conversation, is_human_takeover: true });

    await processMessage(job);

    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("busca por id a mensagem que já saiu da janela do histórico", async () => {
    stored = [msg("m50"), msg("a", "agent")];
    mocks.getMessageById.mockResolvedValue(msg("m1"));

    await processMessage(job);

    expect(mocks.getMessageById).toHaveBeenCalledWith({}, "c", "m1");
    const { messages, currentMessage } = mocks.runAgent.mock.calls[0][0];
    expect(currentMessage.id).toBe("m1");
    expect(messages.map((m: { id: string }) => m.id)).toEqual(["a"]);
  });
});
