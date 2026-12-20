import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conversation, ConversationNote, ConversationMetrics } from "@awave-agente/shared";

export async function getConversationsByOrganization(
  client: SupabaseClient,
  organizationId: string,
  status?: string
) {
  let query = client
    .from("conversations")
    .select("*, contacts(*)")
    .eq("organization_id", organizationId)
    .order("last_message_at", { ascending: false });

  if (status) {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function getConversationById(client: SupabaseClient, id: string) {
  const { data, error } = await client
    .from("conversations")
    .select("*, contacts(*), agents(name)")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

export async function findOpenConversation(
  client: SupabaseClient,
  contactId: string,
  agentId: string,
  instanceId: string
) {
  const { data, error } = await client
    .from("conversations")
    .select("*")
    .eq("contact_id", contactId)
    .eq("agent_id", agentId)
    .eq("evolution_instance_id", instanceId)
    .in("status", ["open", "waiting"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as Conversation | null;
}

export async function createConversation(
  client: SupabaseClient,
  conversation: Omit<Conversation, "id" | "created_at" | "updated_at">
) {
  const { data, error } = await client
    .from("conversations")
    .insert(conversation)
    .select()
    .single();

  // 23505: outra mensagem do mesmo contato abriu a conversa primeiro (idx_conversations_one_open).
  const { contact_id, agent_id, evolution_instance_id } = conversation;
  if (error?.code === "23505" && agent_id && evolution_instance_id) {
    const existing = await findOpenConversation(client, contact_id, agent_id, evolution_instance_id);
    if (existing) return existing;
  }
  if (error) throw error;
  return data as Conversation;
}

export async function updateConversation(
  client: SupabaseClient,
  id: string,
  updates: Partial<Conversation>
) {
  const { data, error } = await client
    .from("conversations")
    .update(updates)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as Conversation;
}

// Atendimentos humanos sem atividade há mais de timeoutMs: nem início nem resposta humana recente.
export async function getExpiredTakeovers(client: SupabaseClient, timeoutMs: number) {
  const cutoff = Date.now() - timeoutMs;
  const { data, error } = await client
    .from("conversations")
    .select("*, messages(created_at)")
    .eq("is_human_takeover", true)
    .lt("human_takeover_at", new Date(cutoff).toISOString())
    .eq("messages.role", "human_agent")
    .order("created_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" });
  if (error) throw error;

  return (data as Array<Conversation & { messages: Array<{ created_at: string }> }>)
    .filter(({ messages: [last] }) => !last || Date.parse(last.created_at) < cutoff)
    .map(({ messages, ...conversation }): Conversation => conversation);
}

export async function addConversationNote(
  client: SupabaseClient,
  note: Omit<ConversationNote, "id" | "created_at" | "updated_at">
) {
  const { data, error } = await client
    .from("conversation_notes")
    .insert(note)
    .select()
    .single();
  if (error) throw error;
  return data as ConversationNote;
}

export async function getConversationNotes(client: SupabaseClient, conversationId: string) {
  const { data, error } = await client
    .from("conversation_notes")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as ConversationNote[];
}
