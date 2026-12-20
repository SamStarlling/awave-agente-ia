import { Worker } from "bullmq";
import { QUEUE_NAMES } from "@awave-agente/shared";
import type { SendMessageJobData } from "@awave-agente/queue";
import { getRedisConnection } from "@awave-agente/queue";
import { getAdminClient, getInstanceById } from "@awave-agente/database";

async function sendEvolutionText(instanceName: string, phone: string, text: string) {
  const { EVOLUTION_API_URL, EVOLUTION_API_KEY } = process.env;
  if (!EVOLUTION_API_URL || !EVOLUTION_API_KEY) {
    throw new Error("Missing EVOLUTION_API_URL or EVOLUTION_API_KEY");
  }

  const response = await fetch(`${EVOLUTION_API_URL}/message/sendText/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: EVOLUTION_API_KEY,
    },
    body: JSON.stringify({ number: phone, text }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Evolution API send error ${response.status}: ${body}`);
  }
}

export function startSendMessageWorker() {
  const worker = new Worker<SendMessageJobData>(
    QUEUE_NAMES.SEND_MESSAGE,
    async (job) => {
      const { instanceId, phone, content, messageId } = job.data;

      const db = getAdminClient();
      const instance = await getInstanceById(db, instanceId);

      await sendEvolutionText(instance.instance_name, phone, content);

      console.log(`Sent message ${messageId} via instance ${instance.instance_name}`);
    },
    {
      connection: getRedisConnection(),
      concurrency: 20,
      limiter: {
        max: 30,
        duration: 1000, // 30 messages per second max
      },
    }
  );

  worker.on("failed", (job, err) => {
    console.error(`Send job ${job?.id} failed:`, err.message);
  });
  worker.on("error", (err) => console.error("Send-message worker error:", err.message));

  console.log("Send-message worker started");
  return worker;
}
