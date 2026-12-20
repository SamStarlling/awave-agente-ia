import { expect, it, vi } from "vitest";
import { scheduleTakeoverCheck } from "./takeover-timeout";

const queue = vi.hoisted(() => ({ waitUntilReady: vi.fn(), upsertJobScheduler: vi.fn() }));
vi.mock("@awave-agente/queue", () => ({ getTakeoverTimeoutQueue: () => queue }));
vi.mock("@awave-agente/database", () => ({}));

it("só agenda com a fila pronta e tenta de novo se o Redis falhar", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  queue.waitUntilReady.mockRejectedValueOnce(new Error("sem redis")).mockResolvedValue(undefined);

  await scheduleTakeoverCheck(0);

  expect(queue.waitUntilReady).toHaveBeenCalledTimes(2);
  expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
});
