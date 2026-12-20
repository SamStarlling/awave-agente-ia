import type { SupabaseClient } from "@supabase/supabase-js";
import type { Message } from "@awave-agente/shared";

export async function getMessagesByConversation(
  client: SupabaseClient,
  conversationId: string,
  limit = 50
) {
  return getRecentMessages(client, conversationId, limit);
}

// As últimas `limit` mensagens, da mais antiga para a mais nova.
export async function getRecentMessages(
  client: SupabaseClient,
  conversationId: string,
  limit = 20
) {
  const { data, error } = await client
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as Message[]).reverse();
}

export async function createMessage(
  client: SupabaseClient,
  message: Omit<Message, "id" | "created_at">
) {
  const { data, error } = await client
    .from("messages")
    .insert(message)
    .select()
    .single();
  if (error) throw error;
  return data as Message;
}

// O id do WhatsApp só é único dentro da conversa: duas empresas podem receber a mesma mensagem.
export async function getMessageByEvolutionId(
  client: SupabaseClient,
  conversationId: string,
  evolutionMessageId: string
) {
  const { data, error } = await client
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("evolution_message_id", evolutionMessageId)
    .maybeSingle();
  if (error) throw error;
  return data as Message | null;
}

export async function deleteMessage(client: SupabaseClient, id: string) {
  const { error } = await client.from("messages").delete().eq("id", id);
  if (error) throw error;
}

export async function getMessageById(client: SupabaseClient, conversationId: string, id: string) {
  const { data, error } = await client
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as Message | null;
}
