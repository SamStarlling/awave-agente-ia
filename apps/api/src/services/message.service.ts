import { getAdminClient } from "@awave-agente/database";
import { createMessage, getMessageByEvolutionId } from "@awave-agente/database";
import { updateConversation } from "@awave-agente/database";
import type { MessageRole, MediaType } from "@awave-agente/shared";

interface SaveMessageParams {
  conversationId: string;
  organizationId: string;
  evolutionMessageId: string | null;
  role: MessageRole;
  content: string;
  mediaUrl?: string | null;
  mediaType?: MediaType | null;
  metadata?: Record<string, unknown> | null;
}

export async function saveMessage(params: SaveMessageParams) {
  const db = getAdminClient();

  // Idempotency check: webhook repetido devolve a mensagem já salva. Quem chama enfileira de novo,
  // e o jobId evita o job duplicado. Assim a mensagem não se perde se o Redis falhou na primeira vez.
  if (params.evolutionMessageId) {
    const existing = await getMessageByEvolutionId(db, params.conversationId, params.evolutionMessageId);
    if (existing) return existing;
  }

  let message;
  try {
    message = await createMessage(db, {
      conversation_id: params.conversationId,
      organization_id: params.organizationId,
      evolution_message_id: params.evolutionMessageId,
      role: params.role,
      content: params.content,
      media_url: params.mediaUrl || null,
      media_type: params.mediaType || null,
      metadata: params.metadata || null,
    });
  } catch (error) {
    // 23505: o mesmo webhook chegou duas vezes ao mesmo tempo e a outra chamada gravou primeiro.
    if ((error as { code?: string }).code === "23505" && params.evolutionMessageId) {
      const saved = await getMessageByEvolutionId(db, params.conversationId, params.evolutionMessageId);
      if (saved) return saved;
    }
    throw error;
  }

  // Update conversation last_message_at
  await updateConversation(db, params.conversationId, {
    last_message_at: new Date().toISOString(),
  });

  return message;
}
