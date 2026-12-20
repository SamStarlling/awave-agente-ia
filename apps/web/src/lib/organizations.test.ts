import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadOrganizations } from "./organizations";

function fakeClient(user: { id: string } | null, result: { data: unknown; error: unknown }) {
  return {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: () => ({ select: () => ({ eq: async () => result }) }),
  } as unknown as SupabaseClient;
}

describe("loadOrganizations", () => {
  it("devolve as organizações do usuário, ignorando vínculos sem organização", async () => {
    const data = [{ organizations: { id: "1" } }, { organizations: null }];
    await expect(loadOrganizations(fakeClient({ id: "u" }, { data, error: null }))).resolves.toEqual([{ id: "1" }]);
  });

  it("falha, em vez de devolver lista vazia, sem usuário ou com erro na consulta", async () => {
    await expect(loadOrganizations(fakeClient(null, { data: [], error: null }))).rejects.toThrow();
    await expect(
      loadOrganizations(fakeClient({ id: "u" }, { data: null, error: new Error("rede") }))
    ).rejects.toThrow("rede");
  });
});
