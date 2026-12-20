import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getProcessMessageQueue, getQueueConnection, withRedisTimeout } from "./index";

// Fila com nome próprio: o obliterate abaixo nunca toca na fila real.
vi.mock("@awave-agente/shared", async (original) => {
  const shared = await original<typeof import("@awave-agente/shared")>();
  const PROCESS_MESSAGE = `teste-process-message-${Date.now()}`;
  return { ...shared, QUEUE_NAMES: { ...shared.QUEUE_NAMES, PROCESS_MESSAGE } };
});

// Precisa de um Redis em REDIS_URL (lido do .env da raiz; padrão: localhost:6379).
const queue = () => getProcessMessageQueue();

beforeAll(() => withRedisTimeout(queue().waitUntilReady()).then(() => {}));

afterAll(async () => {
  // Trava: só apaga se a troca de nome funcionou.
  const connected = getQueueConnection().status === "ready";
  if (connected && queue().name.startsWith("teste-")) await queue().obliterate({ force: true });
  getQueueConnection().disconnect();
});

describe("process-message", () => {
  it("enfileira com 3 tentativas e backoff exponencial", async () => {
    const data = { conversationId: "c", messageId: "m", agentId: "a", organizationId: "o" };
    expect(queue().name).toMatch(/^teste-/);
    const job = await queue().add("test", data);
    const saved = await queue().getJob(job.id!);
    expect(saved?.data).toEqual(data);
    expect(saved?.opts.attempts).toBe(3);
    expect(saved?.opts.backoff).toEqual({ type: "exponential", delay: 2000 });
  });
});
