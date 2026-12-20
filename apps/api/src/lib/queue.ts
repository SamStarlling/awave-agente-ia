import { getProcessMessageQueue, getSendMessageQueue, withRedisTimeout } from "@awave-agente/queue";

export function enqueueProcessMessage(data: {
  conversationId: string;
  messageId: string;
  agentId: string;
  organizationId: string;
}) {
  const queue = getProcessMessageQueue();
  return withRedisTimeout(queue.add("process-message", data, { jobId: data.messageId }));
}

export function enqueueSendMessage(data: {
  conversationId: string;
  messageId: string;
  instanceId: string;
  phone: string;
  content: string;
  organizationId: string;
}) {
  const queue = getSendMessageQueue();
  return withRedisTimeout(queue.add("send-message", data, { jobId: data.messageId }));
}
