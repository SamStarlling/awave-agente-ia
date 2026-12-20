import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contact } from "@awave-agente/shared";

export async function upsertContact(
  client: SupabaseClient,
  organizationId: string,
  phone: string,
  name: string | null,
  photoUrl: string | null
) {
  const { data, error } = await client
    .from("contacts")
    .upsert(
      {
        organization_id: organizationId,
        phone,
        // Só envia o que veio preenchido: um campo nulo apagaria o valor já salvo.
        ...(name !== null && { name }),
        ...(photoUrl !== null && { photo_url: photoUrl }),
      },
      { onConflict: "organization_id,phone" }
    )
    .select()
    .single();
  if (error) throw error;
  return data as Contact;
}

export async function getContactById(client: SupabaseClient, id: string) {
  const { data, error } = await client.from("contacts").select("*").eq("id", id).single();
  if (error) throw error;
  return data as Contact;
}
