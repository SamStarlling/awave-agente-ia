import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { removeOrganizationSecret, updateOrganizationName } from "./settings";

function fakeClient(data: unknown[]) {
  const chain = { eq: () => chain, select: async () => ({ data, error: null }) };
  const update = vi.fn(() => chain);
  const client = { from: () => ({ update, delete: () => chain }) } as unknown as SupabaseClient;
  return { client, update };
}

describe("updateOrganizationName", () => {
  it("grava só o nome, sem espaços nas pontas", async () => {
    const { client, update } = fakeClient([{ id: "o" }]);
    await updateOrganizationName(client, "o", "  Nova  ");
    expect(update).toHaveBeenCalledWith({ name: "Nova" });
  });

  it("recusa nome curto e acusa escrita barrada pela RLS", async () => {
    const { client, update } = fakeClient([]);
    await expect(updateOrganizationName(client, "o", "  a ")).rejects.toThrow("caracteres");
    expect(update).not.toHaveBeenCalled();
    await expect(updateOrganizationName(client, "o", "Nova")).rejects.toThrow("Nada foi alterado");
  });
});

describe("removeOrganizationSecret", () => {
  it("falha quando nenhuma chave é removida", async () => {
    await expect(removeOrganizationSecret(fakeClient([]).client, "o", "openai")).rejects.toThrow(
      "Nada foi alterado"
    );
  });
});
