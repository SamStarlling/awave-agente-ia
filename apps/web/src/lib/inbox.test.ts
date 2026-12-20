import type { SupabaseClient } from "@supabase/supabase-js";
import type { Message } from "@awave-agente/shared";
import { describe, expect, it } from "vitest";
import {
  addTag,
  createLatest,
  filterConversations,
  MAX_TAGS,
  memberLabel,
  mergeMessages,
  takeoverPatch,
  updateConversation,
  type InboxConversation,
} from "./inbox";

const message = (id: string, created_at: string) => ({ id, created_at }) as Message;

describe("mergeMessages", () => {
  it("não repete e ordena por horário, mesmo com formatos diferentes", () => {
    const fromRealtime = [message("b", "2026-01-01T10:00:02+00:00")];
    const fromQuery = [
      message("a", "2026-01-01T10:00:01.5+00:00"),
      message("b", "2026-01-01T10:00:02+00:00"),
    ];
    expect(mergeMessages(fromRealtime, fromQuery).map((m) => m.id)).toEqual(["a", "b"]);
  });
});

describe("createLatest", () => {
  it("invalida a carga anterior quando outra começa", () => {
    const begin = createLatest();
    const first = begin();
    const second = begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });
});

describe("filterConversations", () => {
  const list = [
    { id: "1", contacts: { name: "Ana Souza", phone: "5511999990000" } },
    { id: "2", contacts: { name: null, phone: "5521888887777" } },
    { id: "3", contacts: null },
  ] as InboxConversation[];
  const ids = (search: string) => filterConversations(list, search).map((c) => c.id);

  it("busca por nome ou telefone formatado", () => {
    expect(ids("ana")).toEqual(["1"]);
    expect(ids("(21) 88888-7777")).toEqual(["2"]);
    expect(ids("")).toEqual(["1", "2", "3"]);
  });

  it("um termo com letras não casa telefone só pelos dígitos", () => {
    expect(ids("maria 9")).toEqual([]);
  });
});

describe("takeoverPatch", () => {
  it("assume com horário e devolve limpando tudo", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    expect(takeoverPatch(true, "u1", now)).toEqual({
      is_human_takeover: true,
      human_takeover_at: now.toISOString(),
      assigned_to: "u1",
    });
    expect(takeoverPatch(false, "u1", now)).toEqual({
      is_human_takeover: false,
      human_takeover_at: null,
      assigned_to: null,
    });
  });
});

describe("addTag", () => {
  it("apara, ignora vazio e repetido, e respeita os limites", () => {
    expect(addTag(["a"], "  b ")).toEqual(["a", "b"]);
    expect(addTag(["a"], " a ")).toBeNull();
    expect(addTag(["a"], "   ")).toBeNull();
    expect(() => addTag([], "x".repeat(51))).toThrow();
    expect(() => addTag(Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`), "nova")).toThrow();
  });
});

describe("memberLabel", () => {
  it("identifica o próprio usuário, outro membro e quem saiu", () => {
    const members = [{ user_id: "abcdefgh-1", role: "admin" as const }];
    expect(memberLabel("me", members, "me")).toBe("Você");
    expect(memberLabel("abcdefgh-1", members, "me")).toBe("Admin abcdefgh");
    expect(memberLabel("zzzzzzzz-2", members, "me")).toBe("Usuário zzzzzzzz");
    expect(memberLabel(null, members, "me")).toBe("Usuário removido");
  });
});

describe("updateConversation", () => {
  const client = (result: { data: unknown; error: unknown }) =>
    ({
      from: () => ({ update: () => ({ eq: () => ({ select: async () => result }) }) }),
    }) as unknown as SupabaseClient;

  it("trata zero linhas afetadas como falha", async () => {
    await expect(updateConversation(client({ data: [], error: null }), "c", {})).rejects.toThrow(
      "permissão"
    );
    await expect(
      updateConversation(client({ data: [{ id: "c" }], error: null }), "c", {})
    ).resolves.toBeUndefined();
  });

  it("explica a reabertura que conflita com outra conversa", async () => {
    await expect(
      updateConversation(client({ data: null, error: { code: "23505", message: "dup" } }), "c", {
        status: "open",
      })
    ).rejects.toThrow("outra conversa");
  });
});
