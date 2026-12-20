import { getAdminClient } from "@awave-agente/database";

export function getSupabase() {
  return getAdminClient();
}
