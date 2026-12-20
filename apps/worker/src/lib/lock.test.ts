import { beforeEach, describe, expect, it, vi } from "vitest";
import { acquireConversationLock, releaseConversationLock } from "./lock";

const redis = vi.hoisted(() => ({ set: vi.fn(), eval: vi.fn() }));
vi.mock("@awave-agente/queue", () => ({ getRedisConnection: () => redis }));

beforeEach(() => vi.resetAllMocks());

describe("lock da conversa", () => {
  it("pega o lock e libera só com o próprio valor", async () => {
    redis.set.mockResolvedValue("OK");

    const value = await acquireConversationLock("c1");

    expect(redis.set).toHaveBeenCalledWith("lock:conversation:c1", value, "PX", 60_000, "NX");
    await releaseConversationLock("c1", value!);
    expect(redis.eval).toHaveBeenCalledWith(expect.stringContaining('"del"'), 1, "lock:conversation:c1", value);
  });

  it("tenta uma vez só: ocupado devolve null sem esperar", async () => {
    redis.set.mockResolvedValue(null);

    await expect(acquireConversationLock("c1")).resolves.toBeNull();
    expect(redis.set).toHaveBeenCalledTimes(1);
  });
});
