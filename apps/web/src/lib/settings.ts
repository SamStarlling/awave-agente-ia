import type { SupabaseClient } from "@supabase/supabase-js";
import { createOrganizationSchema } from "@awave-agente/shared";
import type { LLMProvider } from "@awave-agente/shared";
import { ensureAffected } from "./team";

export async function updateOrganizationName(client: SupabaseClient, organizationId: string, name: string) {
  const parsed = createOrganizationSchema.shape.name.safeParse(name.trim());
  if (!parsed.success) throw new Error("O nome deve ter de 2 a 100 caracteres.");
  // Só a coluna name: é a única que o banco deixa o navegador alterar.
  ensureAffected(
    await client.from("organizations").update({ name: parsed.data }).eq("id", organizationId).select("id")
  );
}

// A chave nunca volta ao navegador; só sabemos quais provedores têm uma.
export async function loadConfiguredProviders(
  client: SupabaseClient,
  organizationId: string
): Promise<LLMProvider[]> {
  const { data, error } = await client
    .from("organization_secrets")
    .select("provider")
    .eq("organization_id", organizationId);
  if (error) throw error;
  return data.map((s) => s.provider as LLMProvider);
}

export async function removeOrganizationSecret(
  client: SupabaseClient,
  organizationId: string,
  provider: LLMProvider
) {
  ensureAffected(
    await client
      .from("organization_secrets")
      .delete()
      .eq("organization_id", organizationId)
      .eq("provider", provider)
      .select("provider")
  );
}
