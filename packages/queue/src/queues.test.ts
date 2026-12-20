import { afterAll, describe, expect, it, vi } from "vitest";
import { getProcessMessageQueue, getRedisConnection } from "./index";

// Fila com nome próprio: o obliterate abaixo nunca toca na fila real.
vi.mock("@awave-agente/shared", async (original) => {
  const shared = await original<typeof import("@awave-agente/shared")>();
  const PROCESS_MESSAGE = `teste-process-message-${Date.now()}`;
  return { ...shared, QUEUE_NAMES: { ...shared.QUEUE_NAMES, PROCESS_MESSAGE } };
});

// Precisa de um Redis em REDIS_URL (padrão: localhost:6379).
const queue = () => getProcessMessageQueue();

afterAll(async () => {
  // Trava: só apaga se a troca de nome funcionou.
  if (queue().name.startsWith("teste-")) await queue().obliterate({ force: true });
  await queue().close();
  await getRedisConnection().quit();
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
