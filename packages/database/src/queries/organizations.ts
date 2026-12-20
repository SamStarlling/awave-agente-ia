import type { SupabaseClient } from "@supabase/supabase-js";
import type { LLMProvider, Organization, OrganizationMember, OrganizationInvitation } from "@awave-agente/shared";

export async function getOrganizationById(client: SupabaseClient, id: string) {
  const { data, error } = await client
    .from("organizations")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data as Organization;
}

export async function getOrganizationBySlug(client: SupabaseClient, slug: string) {
  const { data, error } = await client
    .from("organizations")
    .select("*")
    .eq("slug", slug)
    .single();
  if (error) throw error;
  return data as Organization;
}

export async function getOrganizationMembers(client: SupabaseClient, organizationId: string) {
  const { data, error } = await client
    .from("organization_members")
    .select("*")
    .eq("organization_id", organizationId);
  if (error) throw error;
  return data as OrganizationMember[];
}

export async function getUserOrganizations(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from("organization_members")
    .select("*, organizations(*)")
    .eq("user_id", userId);
  if (error) throw error;
  return data;
}

// Exige o cliente do usuário logado: a função do banco cria a empresa e o torna dono.
export async function createOrganization(client: SupabaseClient, org: Pick<Organization, "name" | "slug">) {
  const { data, error } = await client.rpc("create_organization", { org_name: org.name, org_slug: org.slug });
  if (error) throw error;
  return data as Organization;
}

export async function createInvitation(
  client: SupabaseClient,
  invitation: Pick<OrganizationInvitation, "organization_id" | "email" | "role" | "invited_by">
) {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client
    .from("organization_invitations")
    .insert({ ...invitation, status: "pending", expires_at: expiresAt })
    .select()
    .single();
  if (error) throw error;
  return data as OrganizationInvitation;
}

// Cliente do usuário logado (dono ou admin). A chave vai criptografada para o Supabase Vault.
export async function setOrganizationSecret(
  client: SupabaseClient,
  organizationId: string,
  provider: LLMProvider,
  value: string
) {
  const { error } = await client.rpc("set_organization_secret", {
    org_id: organizationId,
    secret_provider: provider,
    secret_value: value,
  });
  if (error) throw error;
}

// Só funciona com o cliente admin (API e worker).
export async function getOrganizationSecret(client: SupabaseClient, organizationId: string, provider: LLMProvider) {
  const { data, error } = await client.rpc("get_organization_secret", {
    org_id: organizationId,
    secret_provider: provider,
  });
  if (error) throw error;
  return data as string | null;
}
