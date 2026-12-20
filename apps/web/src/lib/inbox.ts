import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conversation, ConversationStatus, MemberRole, Message } from "@awave-agente/shared";

export interface InboxConversation extends Conversation {
  contacts: { phone: string; name: string | null } | null;
  // Nulo quando o agente foi apagado.
  agents: { name: string } | null;
}

export interface Member {
  user_id: string;
  role: MemberRole;
}

export const STATUS_LABELS: Record<ConversationStatus, string> = {
  open: "Aberto",
  waiting: "Aguardando",
  resolved: "Resolvido",
  closed: "Fechado",
};

export const STATUS_COLORS: Record<ConversationStatus, string> = {
  open: "bg-green-500",
  waiting: "bg-yellow-500",
  resolved: "bg-blue-500",
  closed: "bg-gray-500",
};

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Dono",
  admin: "Admin",
  agent: "Atendente",
};

// Mesmos limites de updateConversationSchema.
export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 50;

// Devolve um verificador que fica falso quando outra carga começa depois,
// para uma resposta atrasada não sobrescrever a mais nova.
export function createLatest() {
  let current = 0;
  return () => {
    const mine = ++current;
    return () => mine === current;
  };
}

// Junta o que veio da consulta com o que chegou pelo tempo real, sem repetir.
export function mergeMessages(previous: Message[], incoming: Message[]): Message[] {
  const byId = new Map(previous.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

export function filterConversations(conversations: InboxConversation[], search: string) {
  const term = search.trim().toLowerCase();
  if (!term) return conversations;
  // "+55 (11) 9..." encontra o telefone gravado só com dígitos.
  const digits = /[a-z]/.test(term) ? "" : term.replace(/\D/g, "");
  return conversations.filter(
    ({ contacts }) =>
      contacts?.name?.toLowerCase().includes(term) ||
      (digits !== "" && contacts?.phone.includes(digits))
  );
}

export function formatListTime(iso: string, now = new Date()) {
  const date = new Date(iso);
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// O banco exige o horário junto do takeover.
export function takeoverPatch(takeOver: boolean, userId: string, now = new Date()) {
  return takeOver
    ? { is_human_takeover: true, human_takeover_at: now.toISOString(), assigned_to: userId }
    : { is_human_takeover: false, human_takeover_at: null, assigned_to: null };
}

// Devolve a nova lista, ou null se não há o que gravar.
export function addTag(tags: string[], input: string): string[] | null {
  const tag = input.trim();
  if (!tag || tags.includes(tag)) return null;
  if (tag.length > MAX_TAG_LENGTH) throw new Error(`A tag pode ter até ${MAX_TAG_LENGTH} caracteres.`);
  if (tags.length >= MAX_TAGS) throw new Error(`Uma conversa pode ter até ${MAX_TAGS} tags.`);
  return [...tags, tag];
}

// O navegador não lê os dados de outros usuários: só dá para mostrar o papel e um pedaço do id.
export function memberLabel(userId: string | null, members: Member[], currentUserId: string | null) {
  if (!userId) return "Usuário removido";
  if (userId === currentUserId) return "Você";
  const member = members.find((m) => m.user_id === userId);
  return member ? `${ROLE_LABELS[member.role]} ${userId.slice(0, 8)}` : `Usuário ${userId.slice(0, 8)}`;
}

export async function updateConversation(
  client: SupabaseClient,
  id: string,
  patch: Partial<
    Pick<Conversation, "status" | "is_human_takeover" | "human_takeover_at" | "assigned_to" | "tags">
  >
) {
  const { data, error } = await client.from("conversations").update(patch).eq("id", id).select("id");
  // 23505: reabrir quando o contato já tem outra conversa aberta (idx_conversations_one_open).
  if (error?.code === "23505") throw new Error("Este contato já tem outra conversa em andamento.");
  if (error) throw new Error(error.message);
  // Barrado por RLS não dá erro: só não altera nenhuma linha.
  if (!data?.length) throw new Error("Você não tem permissão para alterar esta conversa.");
}
