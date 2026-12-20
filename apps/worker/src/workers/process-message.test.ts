import { beforeEach, describe, expect, it, vi } from "vitest";
import { processMessage } from "./process-message";

const mocks = vi.hoisted(() => ({
  createMessage: vi.fn(),
  getAgentById: vi.fn(),
  getConversationById: vi.fn(),
  getRecentMessages: vi.fn(),
  updateConversation: vi.fn(),
  runAgent: vi.fn(),
  add: vi.fn(),
  release: vi.fn(),
}));
vi.mock("@awave-agente/database", () => ({ getAdminClient: () => ({}), ...mocks }));
vi.mock("@awave-agente/queue", () => ({
  getRedisConnection: () => ({}),
  getSendMessageQueue: () => ({ add: mocks.add }),
  withRedisTimeout: <T>(p: Promise<T>) => p,
}));
vi.mock("../lib/lock", () => ({ acquireConversationLock: async () => "v", releaseConversationLock: mocks.release }));
vi.mock("../lib/vault", () => ({ resolveApiKey: async () => "k" }));
vi.mock("../agents/agent-runner", () => ({ runAgent: mocks.runAgent }));

const job = { conversationId: "c", messageId: "m1", agentId: "a", organizationId: "o" };
const conversation = { is_human_takeover: false, evolution_instance_id: "i", contacts: { phone: "5511" } };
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
  mocks.getConversationById.mockResolvedValue(conversation);
  mocks.getAgentById.mockResolvedValue({ is_active: true, provider: "openai" });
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
      { jobId: "r1" }
    );
  });

  it("job repetido depois de o envio falhar não gera outra resposta", async () => {
    mocks.add.mockRejectedValueOnce(new Error("redis fora"));
    await expect(processMessage(job)).rejects.toThrow("redis fora");

    await processMessage(job);

    expect(mocks.runAgent).toHaveBeenCalledTimes(1);
    expect(mocks.createMessage).toHaveBeenCalledTimes(1);
    expect(mocks.add).toHaveBeenLastCalledWith("send-message", expect.objectContaining({ messageId: "r1" }), {
      jobId: "r1",
    });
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
});
