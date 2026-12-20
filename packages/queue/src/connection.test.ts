import { afterAll, describe, expect, it, vi } from "vitest";
import { getProcessMessageQueue, getQueueConnection, getRedisConnection, withRedisTimeout } from "./index";

vi.stubEnv("REDIS_URL", "redis://127.0.0.1:1"); // porta fechada: simula o Redis fora do ar

afterAll(() => {
  getQueueConnection().disconnect();
  getRedisConnection().disconnect();
});

describe("Redis fora do ar", () => {
  it("enfileirar falha em vez de esperar para sempre", async () => {
    const queue = getProcessMessageQueue();
    queue.on("error", () => {});
    const add = queue.add("t", { conversationId: "c", messageId: "m", agentId: "a", organizationId: "o" });
    await expect(withRedisTimeout(add, 300)).rejects.toThrow("Redis did not respond in 300ms");
  });

  it("a fila não acumula comandos, mas o worker espera o Redis voltar", () => {
    getRedisConnection().on("error", () => {});
    expect(getQueueConnection().options.enableOfflineQueue).toBe(false);
    expect(getRedisConnection().options).toMatchObject({ enableOfflineQueue: true, maxRetriesPerRequest: null });
  });
});
