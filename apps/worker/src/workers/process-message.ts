import { Worker } from "bullmq";
import { QUEUE_NAMES, type Message } from "@awave-agente/shared";
import type { ProcessMessageJobData } from "@awave-agente/queue";
import { getRedisConnection, getSendMessageQueue, withRedisTimeout } from "@awave-agente/queue";
import {
  createMessage,
  getAdminClient,
  getAgentById,
  getConversationById,
  getRecentMessages,
  updateConversation,
} from "@awave-agente/database";
import { acquireConversationLock, releaseConversationLock } from "../lib/lock";
import { resolveApiKey } from "../lib/vault";
import { runAgent } from "../agents/agent-runner";

const HISTORY_SIZE = 20;

export async function processMessage({ conversationId, messageId, agentId, organizationId }: ProcessMessageJobData) {
  const lockValue = await acquireConversationLock(conversationId);
  if (!lockValue) {
    throw new Error(`Failed to acquire lock for conversation ${conversationId}`);
  }

  try {
    const db = getAdminClient();
    const conversation = await getConversationById(db, conversationId);
    // Folga sobre o histórico para achar a mensagem atual e uma resposta já salva.
    const recentMessages = await getRecentMessages(db, conversationId, 50);

    const instanceId: string | null = conversation.evolution_instance_id;
    const phone: string | undefined = conversation.contacts?.phone;
    if (!instanceId || !phone) {
      console.warn(`Conversation ${conversationId} has no instance or phone, skipping`);
      return;
    }

    const reply = async (response: Message) => {
      await updateConversation(db, conversationId, {
        last_message_at: new Date().toISOString(),
        status: "waiting",
      });
      // jobId = id da mensagem: enfileirar duas vezes não envia duas vezes.
      await withRedisTimeout(
        getSendMessageQueue().add(
          "send-message",
          { conversationId, messageId: response.id, instanceId, phone, content: response.content, organizationId },
          { jobId: response.id }
        )
      );
      console.log(`Processed message ${messageId} -> response ${response.id}`);
    };

    // Repetição do job depois de a resposta ter sido salva: só garante o envio.
    const saved = recentMessages.find((m) => m.role === "agent" && m.metadata?.reply_to === messageId);
    if (saved) {
      await reply(saved);
      return;
    }

    const agent = await getAgentById(db, agentId);
    if (!agent.is_active) {
      console.log(`Agent ${agentId} is inactive, skipping`);
      return;
    }

    if (conversation.is_human_takeover) {
      console.log(`Conversation ${conversationId} is in human takeover, skipping`);
      return;
    }

    const currentIndex = recentMessages.findIndex((m) => m.id === messageId);
    if (currentIndex === -1) {
      throw new Error(`Message ${messageId} not found`);
    }
    const currentMessage = recentMessages[currentIndex];
    if (!currentMessage.content.trim() && !currentMessage.media_type) {
      console.log(`Message ${messageId} is empty, skipping`);
      return;
    }

    // Mensagens do contato que chegaram depois têm o próprio job.
    const history = recentMessages
      .filter((m, i) => i < currentIndex || (i > currentIndex && m.role !== "contact"))
      .slice(-HISTORY_SIZE);

    const apiKey = await resolveApiKey(organizationId, agent.provider);

    const result = await runAgent({ agent, messages: history, currentMessage, apiKey, organizationId });

    // Um atendente pode ter assumido enquanto o modelo respondia.
    if ((await getConversationById(db, conversationId)).is_human_takeover) {
      console.log(`Conversation ${conversationId} was taken over, discarding response`);
      return;
    }

    const response = await createMessage(db, {
      conversation_id: conversationId,
      organization_id: organizationId,
      evolution_message_id: null,
      role: "agent",
      content: result.text,
      media_url: null,
      media_type: null,
      metadata: {
        model: result.model,
        tokens_used: result.tokensUsed,
        latency_ms: result.latencyMs,
        tool_calls: result.toolCalls,
        reply_to: messageId,
      },
    });

    await reply(response);
  } finally {
    // Se falhar, o lock expira sozinho; não vale repetir o job por isso.
    await releaseConversationLock(conversationId, lockValue).catch((err) =>
      console.error(`Failed to release lock for conversation ${conversationId}:`, err.message)
    );
  }
}

export function startProcessMessageWorker() {
  const worker = new Worker<ProcessMessageJobData>(
    QUEUE_NAMES.PROCESS_MESSAGE,
    (job) => processMessage(job.data),
    {
      connection: getRedisConnection(),
      concurrency: 10,
    }
  );

  worker.on("failed", (job, err) => {
    console.error(`Job ${job?.id} failed:`, err.message);
  });
  worker.on("error", (err) => console.error("Process-message worker error:", err.message));
  getSendMessageQueue().on("error", (err) => console.error("Send-message queue error:", err.message));

  console.log("Process-message worker started");
  return worker;
}
