import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  acceptInvitation,
  cancelInvitation,
  inviteMember,
  loadMyInvitations,
  removeMember,
  updateMemberRole,
} from "./team";

const future = new Date(Date.now() + 60_000).toISOString();
const past = new Date(Date.now() - 60_000).toISOString();
const getUser = async () => ({ data: { user: { id: "u", email: "Ana@Ex.com" } }, error: null });

function writeClient(result: { data: unknown[] | null; error: unknown }) {
  const chain = { eq: () => chain, select: async () => result };
  return { from: () => ({ update: () => chain, delete: () => chain }) } as unknown as SupabaseClient;
}

describe("escritas barradas pela RLS", () => {
  it.each([
    ["mudar papel", (c: SupabaseClient) => updateMemberRole(c, "m", "admin")],
    ["remover membro", (c: SupabaseClient) => removeMember(c, "m")],
    ["cancelar convite", (c: SupabaseClient) => cancelInvitation(c, "i")],
  ])("%s falha quando nenhuma linha é afetada", async (_, run) => {
    await expect(run(writeClient({ data: [], error: null }))).rejects.toThrow("Nada foi alterado");
    await expect(run(writeClient({ data: [{ id: "x" }], error: null }))).resolves.toBeUndefined();
  });
});

describe("inviteMember", () => {
  function client() {
    const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: {}, error: null }) }) }));
    return { insert, value: { auth: { getUser }, from: () => ({ insert }) } as unknown as SupabaseClient };
  }

  it("grava o e-mail normalizado e quem convidou", async () => {
    const { insert, value } = client();
    await inviteMember(value, "org", { email: "  Bia@Ex.com ", role: "agent" }, []);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ organization_id: "org", email: "bia@ex.com", invited_by: "u" })
    );
  });

  it("recusa o próprio e-mail, sem diferenciar maiúsculas", async () => {
    const { insert, value } = client();
    await expect(inviteMember(value, "org", { email: " ana@EX.com ", role: "admin" }, [])).rejects.toThrow(
      "próprio"
    );
    expect(insert).not.toHaveBeenCalled();
  });

  it("recusa e-mail inválido e convite repetido, mas permite refazer um expirado", async () => {
    const { insert, value } = client();
    const invite = { email: "BIA@ex.com", expires_at: future } as never;
    await expect(inviteMember(value, "org", { email: "bia", role: "agent" }, [])).rejects.toThrow("válido");
    await expect(inviteMember(value, "org", { email: "bia@ex.com", role: "agent" }, [invite])).rejects.toThrow(
      "pendente"
    );
    expect(insert).not.toHaveBeenCalled();

    const expired = { email: "bia@ex.com", expires_at: past } as never;
    await inviteMember(value, "org", { email: "bia@ex.com", role: "agent" }, [expired]);
    expect(insert).toHaveBeenCalledTimes(1);
  });
});

describe("convites recebidos", () => {
  it("ignora convites que a organização do usuário enviou para outras pessoas", async () => {
    const data = [{ id: "1", email: "ana@ex.com" }, { id: "2", email: "bia@ex.com" }];
    const chain = { eq: () => chain, gt: () => chain, order: async () => ({ data, error: null }) };
    const client = { auth: { getUser }, from: () => ({ select: () => chain }) } as unknown as SupabaseClient;
    await expect(loadMyInvitations(client)).resolves.toEqual([data[0]]);
  });

  it("traduz os erros do aceite", async () => {
    const client = (error: unknown) => ({ rpc: async () => ({ error }) }) as unknown as SupabaseClient;
    await expect(acceptInvitation(client({ code: "23505" }), "i")).rejects.toThrow("já é membro");
    await expect(acceptInvitation(client({ message: "Invalid or expired invitation" }), "i")).rejects.toThrow(
      "expirado"
    );
    await expect(acceptInvitation(client(null), "i")).resolves.toBeUndefined();
  });
});
