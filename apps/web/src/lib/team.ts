import type { SupabaseClient } from "@supabase/supabase-js";
import { createInvitation } from "@awave-agente/database";
import { inviteMemberSchema } from "@awave-agente/shared";
import type { MemberRole, OrganizationInvitation, OrganizationMember } from "@awave-agente/shared";

export type InviteRole = OrganizationInvitation["role"];

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Dono",
  admin: "Admin",
  agent: "Agente",
};

export const isAdmin = (role: MemberRole | null) => role === "owner" || role === "admin";

export const isExpired = (invitation: Pick<OrganizationInvitation, "expires_at">, now = Date.now()) =>
  new Date(invitation.expires_at).getTime() <= now;

// Escrita barrada por RLS não dá erro: só não afeta nenhuma linha.
export function ensureAffected(result: { data: unknown[] | null; error: unknown }) {
  if (result.error) throw result.error;
  if (!result.data?.length) {
    throw new Error("Nada foi alterado. Você pode não ter permissão, ou o item não existe mais.");
  }
}

// O erro do Supabase não é necessariamente um Error.
export const errorMessage = (err: unknown) =>
  (err as { message?: string } | null)?.message || "Erro inesperado";

async function getCurrentUser(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw error ?? new Error("Sessão expirada");
  return data.user;
}

export async function loadTeam(client: SupabaseClient, organizationId: string) {
  const user = await getCurrentUser(client);
  const [members, invitations] = await Promise.all([
    client
      .from("organization_members")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at"),
    client
      .from("organization_invitations")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);
  if (members.error) throw members.error;
  if (invitations.error) throw invitations.error;

  const list = members.data as OrganizationMember[];
  return {
    userId: user.id,
    email: user.email ?? "",
    role: list.find((m) => m.user_id === user.id)?.role ?? null,
    members: list,
    invitations: invitations.data as OrganizationInvitation[],
  };
}

export async function getMyRole(client: SupabaseClient, organizationId: string): Promise<MemberRole | null> {
  const user = await getCurrentUser(client);
  const { data, error } = await client
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  return (data?.role as MemberRole | undefined) ?? null;
}

export async function updateMemberRole(client: SupabaseClient, memberId: string, role: InviteRole) {
  ensureAffected(await client.from("organization_members").update({ role }).eq("id", memberId).select("id"));
}

export async function removeMember(client: SupabaseClient, memberId: string) {
  ensureAffected(await client.from("organization_members").delete().eq("id", memberId).select("id"));
}

export async function cancelInvitation(client: SupabaseClient, invitationId: string) {
  ensureAffected(await client.from("organization_invitations").delete().eq("id", invitationId).select("id"));
}

export async function inviteMember(
  client: SupabaseClient,
  organizationId: string,
  input: { email: string; role: InviteRole },
  pending: OrganizationInvitation[]
) {
  const parsed = inviteMemberSchema.safeParse({ email: input.email.trim().toLowerCase(), role: input.role });
  if (!parsed.success) throw new Error("Informe um e-mail válido.");
  const { email, role } = parsed.data;

  // O banco não impede convites repetidos.
  if (pending.some((i) => i.email.toLowerCase() === email && !isExpired(i))) {
    throw new Error("Já existe um convite pendente para esse e-mail.");
  }

  const user = await getCurrentUser(client);
  if (user.email?.toLowerCase() === email) throw new Error("Você não pode convidar o seu próprio e-mail.");
  await createInvitation(client, { organization_id: organizationId, email, role, invited_by: user.id });
}

// A RLS também devolve os convites das organizações do usuário: ficam só os dele.
export async function loadMyInvitations(client: SupabaseClient): Promise<OrganizationInvitation[]> {
  const user = await getCurrentUser(client);
  const email = user.email?.toLowerCase();
  const { data, error } = await client
    .from("organization_invitations")
    .select("*")
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as OrganizationInvitation[]).filter((i) => i.email.toLowerCase() === email);
}

export async function acceptInvitation(client: SupabaseClient, invitationId: string) {
  const { error } = await client.rpc("accept_invitation", { invitation_id: invitationId });
  if (!error) return;
  if (error.code === "23505") throw new Error("Você já é membro dessa organização.");
  if (error.message === "Invalid or expired invitation") {
    throw new Error("Convite inválido ou expirado. Confira também se o seu e-mail foi confirmado.");
  }
  throw error;
}
