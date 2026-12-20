import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquireConversationLock, releaseConversationLock } from "./lock";

const redis = vi.hoisted(() => ({ set: vi.fn(), eval: vi.fn() }));
vi.mock("@awave-agente/queue", () => ({ getRedisConnection: () => redis }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
});
afterEach(() => vi.useRealTimers());

describe("lock da conversa", () => {
  it("tenta de novo até conseguir e libera só com o próprio valor", async () => {
    redis.set.mockResolvedValueOnce(null).mockResolvedValueOnce("OK");

    const pending = acquireConversationLock("c1");
    await vi.advanceTimersByTimeAsync(500);
    const value = await pending;

    expect(redis.set).toHaveBeenLastCalledWith("lock:conversation:c1", value, "PX", 60_000, "NX");
    await releaseConversationLock("c1", value!);
    expect(redis.eval).toHaveBeenCalledWith(expect.stringContaining('"del"'), 1, "lock:conversation:c1", value);
  });

  it("desiste depois do tempo máximo de um lock", async () => {
    redis.set.mockResolvedValue(null);

    const pending = acquireConversationLock("c1");
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toBeNull();
  });
});
