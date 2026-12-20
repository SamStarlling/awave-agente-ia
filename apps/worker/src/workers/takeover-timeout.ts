import { setTimeout as sleep } from "node:timers/promises";
import { Worker } from "bullmq";
import { QUEUE_NAMES, HUMAN_TAKEOVER_TIMEOUT_MS } from "@awave-agente/shared";
import type { TakeoverTimeoutJobData } from "@awave-agente/queue";
import { getRedisConnection, getTakeoverTimeoutQueue } from "@awave-agente/queue";
import { getAdminClient, getExpiredTakeovers, updateConversation } from "@awave-agente/database";

export async function releaseExpiredTakeovers() {
  const db = getAdminClient();
  const expired = await getExpiredTakeovers(db, HUMAN_TAKEOVER_TIMEOUT_MS);

  for (const conversation of expired) {
    await updateConversation(db, conversation.id, {
      is_human_takeover: false,
      human_takeover_at: null,
    });
    console.log(`Auto-released takeover for conversation ${conversation.id}`);
  }

  if (expired.length > 0) {
    console.log(`Released ${expired.length} expired takeovers`);
  }
}

// A conexão de quem enfileira não guarda comandos: é preciso esperar ficar pronta, e tentar de novo.
export async function scheduleTakeoverCheck(retryMs = 5000) {
  const queue = getTakeoverTimeoutQueue();
  for (;;) {
    try {
      await queue.waitUntilReady();
      await queue.upsertJobScheduler(
        "takeover-timeout-scheduler",
        { every: 5 * 60 * 1000 },
        { name: "check-expired-takeovers", opts: { removeOnComplete: { count: 100 }, removeOnFail: { count: 100 } } }
      );
      return;
    } catch (err) {
      console.error("Failed to schedule takeover timeout, retrying:", (err as Error).message);
      await sleep(retryMs);
    }
  }
}

export function startTakeoverTimeoutWorker() {
  const worker = new Worker<TakeoverTimeoutJobData>(QUEUE_NAMES.TAKEOVER_TIMEOUT, releaseExpiredTakeovers, {
    connection: getRedisConnection(),
    concurrency: 1,
  });

  worker.on("failed", (job, err) => {
    console.error(`Takeover timeout job ${job?.id} failed:`, err.message);
  });
  worker.on("error", (err) => console.error("Takeover-timeout worker error:", err.message));
  getTakeoverTimeoutQueue().on("error", (err) => console.error("Takeover-timeout queue error:", err.message));

  // Schedule repeating job every 5 minutes
  void scheduleTakeoverCheck();

  console.log("Takeover-timeout worker started (runs every 5 min)");
  return worker;
}
