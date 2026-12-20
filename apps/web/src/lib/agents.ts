import type { SupabaseClient } from "@supabase/supabase-js";
import { createAgentSchema, type Agent, type LLMProvider } from "@awave-agente/shared";
import { z } from "zod";

export interface ModelOption {
  id: string;
  // Os modelos de raciocínio recusam temperatura; o SDK do worker a descarta.
  temperature: boolean;
}

// O primeiro de cada lista é o escolhido ao trocar de provedor.
export const MODELS: Record<LLMProvider, ModelOption[]> = {
  openai: [
    { id: "gpt-6-luna", temperature: false },
    { id: "gpt-6.1-terra", temperature: false },
    { id: "gpt-6.2-sol", temperature: false },
    { id: "gpt-6.3-astra", temperature: false },
  ],
  anthropic: [
    { id: "claude-sonnet-5-5", temperature: false },
    { id: "claude-haiku-5-5", temperature: false },
    { id: "claude-opus-5-5", temperature: false },
  ],
  google: [
    { id: "gemini-3.8-flash", temperature: true },
    { id: "gemini-3.5-flash-lite", temperature: true },
  ],
};

export function acceptsTemperature(provider: LLMProvider, model: string) {
  return MODELS[provider].find((m) => m.id === model)?.temperature ?? true;
}

// Um agente antigo pode usar um modelo fora da lista: ele continua aparecendo no formulário.
export function modelChoices(provider: LLMProvider, current: string) {
  const ids = MODELS[provider].map((m) => m.id);
  return current && !ids.includes(current) ? [current, ...ids] : ids;
}

export const agentFormSchema = createAgentSchema.extend({ is_active: z.boolean() });
export type AgentFormInput = z.input<typeof agentFormSchema>;
export type AgentFormValues = z.output<typeof agentFormSchema>;

// Só os campos editáveis: id, datas e organização não voltam para o banco.
export function toFormValues(agent?: Agent): AgentFormInput {
  return {
    name: agent?.name ?? "",
    description: agent?.description ?? "",
    system_prompt: agent?.system_prompt ?? "",
    provider: agent?.provider ?? "openai",
    model: agent?.model ?? MODELS.openai[0].id,
    temperature: agent?.temperature ?? 0.7,
    // O raciocínio dos modelos atuais também consome este limite.
    max_tokens: agent?.max_tokens ?? 4096,
    tools_config: {
      search_knowledge: agent?.tools_config?.search_knowledge ?? true,
      search_faq: agent?.tools_config?.search_faq ?? true,
    },
    is_active: agent?.is_active ?? true,
  };
}

export function errorText(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === "42501") return "Você não tem permissão para esta ação.";
  return message || "Erro inesperado";
}

// Update e delete barrados pela RLS não dão erro: apenas não afetam nenhuma linha.
function assertAffected({ data, error }: { data: unknown[] | null; error: unknown }) {
  if (error) throw error;
  if (!data?.length) {
    throw new Error("Nada foi alterado: o registro não existe mais ou você não tem permissão.");
  }
}

function unwrap<T>({ data, error }: { data: unknown; error: unknown }) {
  if (error) throw error;
  return data as T;
}

export async function listAgents(client: SupabaseClient, orgId: string) {
  return unwrap<Agent[]>(
    await client
      .from("agents")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
  );
}

// null = não existe nesta organização.
export async function getAgent(client: SupabaseClient, orgId: string, agentId: string) {
  const result = await client
    .from("agents")
    .select("*")
    .eq("organization_id", orgId)
    .eq("id", agentId)
    .maybeSingle();
  // 22P02: o id da URL não é um UUID.
  if (result.error?.code === "22P02") return null;
  return unwrap<Agent | null>(result);
}

export async function createAgent(client: SupabaseClient, orgId: string, values: AgentFormValues) {
  const { error } = await client.from("agents").insert({ ...values, organization_id: orgId });
  if (error) throw error;
}

export async function updateAgent(
  client: SupabaseClient,
  orgId: string,
  agentId: string,
  values: AgentFormValues
) {
  assertAffected(
    await client.from("agents").update(values).eq("organization_id", orgId).eq("id", agentId).select("id")
  );
}

export async function deleteAgent(client: SupabaseClient, orgId: string, agentId: string) {
  assertAffected(
    await client.from("agents").delete().eq("organization_id", orgId).eq("id", agentId).select("id")
  );
}

export async function listKnowledge<T>(
  client: SupabaseClient,
  table: "knowledge_documents" | "knowledge_faqs",
  orgId: string,
  agentId: string
) {
  return unwrap<T[]>(
    await client
      .from(table)
      .select("*")
      .eq("organization_id", orgId)
      .eq("agent_id", agentId)
      .order("created_at", { ascending: false })
  );
}

export async function createFaq(
  client: SupabaseClient,
  faq: { organization_id: string; agent_id: string; question: string; answer: string }
) {
  const { error } = await client.from("knowledge_faqs").insert({ ...faq, is_active: true });
  if (error) throw error;
}

export async function updateFaq(
  client: SupabaseClient,
  orgId: string,
  faqId: string,
  changes: { question?: string; answer?: string; is_active?: boolean }
) {
  assertAffected(
    await client.from("knowledge_faqs").update(changes).eq("organization_id", orgId).eq("id", faqId).select("id")
  );
}

export async function deleteFaq(client: SupabaseClient, orgId: string, faqId: string) {
  assertAffected(
    await client.from("knowledge_faqs").delete().eq("organization_id", orgId).eq("id", faqId).select("id")
  );
}

export async function canManageAgents(client: SupabaseClient, orgId: string) {
  const { data: auth, error } = await client.auth.getUser();
  if (error || !auth.user) throw error ?? new Error("Sessão expirada");
  const member = unwrap<{ role: string } | null>(
    await client
      .from("organization_members")
      .select("role")
      .eq("organization_id", orgId)
      .eq("user_id", auth.user.id)
      .maybeSingle()
  );
  return member?.role === "owner" || member?.role === "admin";
}
