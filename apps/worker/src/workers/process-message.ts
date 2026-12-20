import { DelayedError, Worker, type Job } from "bullmq";
import { QUEUE_NAMES, type ConversationStatus, type Message } from "@awave-agente/shared";
import type { ProcessMessageJobData } from "@awave-agente/queue";
import {
  getProcessMessageQueue,
  getRedisConnection,
  getSendMessageQueue,
  withRedisTimeout,
} from "@awave-agente/queue";
import {
  createMessage,
  getAdminClient,
  getAgentById,
  getConversationById,
  getMessageById,
  getRecentMessages,
  updateConversation,
} from "@awave-agente/database";
import { acquireConversationLock, releaseConversationLock } from "../lib/lock";
import { resolveApiKey } from "../lib/vault";
import { runAgent } from "../agents/agent-runner";

const HISTORY_SIZE = 20;
const POSTPONE_MS = 2000;
const PENDING_STATES = ["waiting", "active", "delayed", "prioritized"];

// Ordem da conversa: a mensagem anterior do contato ainda está na fila? (o jobId é o id da mensagem)
async function hasPendingPredecessor(messages: Message[], messageId: string) {
  const index = messages.findIndex((m) => m.id === messageId);
  const previous = messages.slice(0, Math.max(index, 0)).reverse().find((m) => m.role === "contact");
  if (!previous) return false;
  const state = await withRedisTimeout(getProcessMessageQueue().getJobState(previous.id));
  return PENDING_STATES.includes(state);
}

// Devolve false quando o job precisa ser adiado.
export async function processMessage({ conversationId, messageId, agentId, organizationId }: ProcessMessageJobData) {
  const db = getAdminClient();
  if (await hasPendingPredecessor(await getRecentMessages(db, conversationId, 50), messageId)) {
    return false;
  }

  const lockValue = await acquireConversationLock(conversationId);
  if (!lockValue) {
    return false;
  }

  try {
    const conversation = await getConversationById(db, conversationId);
    if (conversation.organization_id !== organizationId) {
      console.error(`Conversation ${conversationId} does not belong to the job organization, aborting`);
      return true;
    }
    // Folga sobre o histórico para achar a mensagem atual e uma resposta já salva.
    const recentMessages = await getRecentMessages(db, conversationId, 50);

    const instanceId: string | null = conversation.evolution_instance_id;
    const phone: string | undefined = conversation.contacts?.phone;
    if (!instanceId || !phone) {
      console.warn(`Conversation ${conversationId} has no instance or phone, skipping`);
      return true;
    }

    const reply = async (response: Message, status: ConversationStatus) => {
      await updateConversation(db, conversationId, {
        last_message_at: new Date().toISOString(),
        // Uma conversa resolvida ou fechada durante a geração não é reaberta.
        ...((status === "open" || status === "waiting") && { status: "waiting" as const }),
      });
      // jobId = id da mensagem: enfileirar duas vezes não envia duas vezes.
      await withRedisTimeout(
        getSendMessageQueue().add(
          "send-message",
          { conversationId, messageId: response.id, instanceId, phone, content: response.content, organizationId },
          // Mais tentativas que o padrão: cobre alguns minutos de Evolution fora do ar.
          { jobId: response.id, attempts: 8, backoff: { type: "exponential", delay: 2000 } }
        )
      );
      console.log(`Processed message ${messageId} -> response ${response.id}`);
    };

    if (conversation.is_human_takeover) {
      console.log(`Conversation ${conversationId} is in human takeover, skipping`);
      return true;
    }

    // Repetição do job depois de a resposta ter sido salva: só garante o envio.
    const saved = recentMessages.find((m) => m.role === "agent" && m.metadata?.reply_to === messageId);
    if (saved) {
      await reply(saved, conversation.status);
      return true;
    }

    const agent = await getAgentById(db, agentId);
    if (agent.organization_id !== organizationId) {
      console.error(`Agent ${agentId} does not belong to the job organization, aborting`);
      return true;
    }
    if (!agent.is_active) {
      console.log(`Agent ${agentId} is inactive, skipping`);
      return true;
    }

    const currentIndex = recentMessages.findIndex((m) => m.id === messageId);
    const currentMessage = recentMessages[currentIndex] ?? (await getMessageById(db, conversationId, messageId));
    if (!currentMessage) {
      throw new Error(`Message ${messageId} not found`);
    }
    if (!currentMessage.content.trim() && !currentMessage.media_type) {
      console.log(`Message ${messageId} is empty, skipping`);
      return true;
    }

    // Mensagens do contato que chegaram depois têm o próprio job.
    const history = recentMessages
      .filter((m, i) => i < currentIndex || (i > currentIndex && m.role !== "contact"))
      .slice(-HISTORY_SIZE);

    const apiKey = await resolveApiKey(organizationId, agent.provider);

    const result = await runAgent({ agent, messages: history, currentMessage, apiKey, organizationId });

    // Um atendente pode ter assumido, ou encerrado a conversa, enquanto o modelo respondia.
    const latest = await getConversationById(db, conversationId);
    if (latest.is_human_takeover) {
      console.log(`Conversation ${conversationId} was taken over, discarding response`);
      return true;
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

    await reply(response, latest.status);
    return true;
  } finally {
    // Se falhar, o lock expira sozinho; não vale repetir o job por isso.
    await releaseConversationLock(conversationId, lockValue).catch((err) =>
      console.error(`Failed to release lock for conversation ${conversationId}:`, err.message)
    );
  }
}

export async function handleProcessMessageJob(job: Job<ProcessMessageJobData>, token?: string) {
  if (!(await processMessage(job.data))) {
    // Adiar não gasta tentativa e libera a vaga para outras conversas.
    await job.moveToDelayed(Date.now() + POSTPONE_MS, token);
    throw new DelayedError();
  }
}

export function startProcessMessageWorker() {
  const worker = new Worker<ProcessMessageJobData>(
    QUEUE_NAMES.PROCESS_MESSAGE,
    handleProcessMessageJob,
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
