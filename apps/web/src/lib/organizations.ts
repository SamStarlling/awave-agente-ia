import type { SupabaseClient } from "@supabase/supabase-js";
import { getUserOrganizations } from "@awave-agente/database";
import type { Organization } from "@awave-agente/shared";

// Lista vazia significa "usuário sem organização". Qualquer falha vira erro,
// para não ser confundida com isso.
export async function loadOrganizations(client: SupabaseClient): Promise<Organization[]> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw error ?? new Error("Sessão expirada");

  const memberships = await getUserOrganizations(client, data.user.id);
  return (memberships ?? [])
    .map((m) => m.organizations as Organization | null)
    .filter((org): org is Organization => !!org);
}
