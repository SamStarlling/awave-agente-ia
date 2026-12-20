import type { SupabaseClient } from "@supabase/supabase-js";
import type { Message } from "@awave-agente/shared";
import { describe, expect, it, vi } from "vitest";
import {
  addTag,
  coalesce,
  createDraftStore,
  createLatest,
  filterConversations,
  isNearBottom,
  MAX_TAGS,
  memberLabel,
  mergeMessages,
  sendErrorMessage,
  syncMessages,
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

describe("syncMessages", () => {
  const a = message("a", "2026-01-01T10:00:01Z");
  const b = message("b", "2026-01-01T10:00:02Z");
  const c = message("c", "2026-01-01T10:00:03Z");
  const ids = (list: Message[]) => list.map((m) => m.id);

  it("tira o que foi apagado no banco e mantém o que chegou durante a consulta", () => {
    // "b" já estava na tela e sumiu do banco; "c" chegou depois que a consulta saiu.
    expect(ids(syncMessages([a, b, c], [a], new Set(["a", "b"]), new Set()))).toEqual(["a", "c"]);
  });

  it("não ressuscita a mensagem apagada que a consulta antiga ainda trouxe", () => {
    expect(ids(syncMessages([a], [a, b], new Set(["a"]), new Set(["b"])))).toEqual(["a"]);
  });
});

describe("isNearBottom", () => {
  it("considera perto do fim até 100px", () => {
    expect(isNearBottom({ scrollTop: 500, scrollHeight: 1000, clientHeight: 400 })).toBe(true);
    expect(isNearBottom({ scrollTop: 300, scrollHeight: 1000, clientHeight: 400 })).toBe(false);
  });
});

describe("sendErrorMessage", () => {
  it("traduz os erros da API e não repassa texto desconhecido em inglês", () => {
    expect(sendErrorMessage(new Error("WhatsApp instance was removed"))).toContain("removida");
    expect(sendErrorMessage(new Error("Invalid or expired token"))).toContain("sessão");
    expect(sendErrorMessage(new TypeError("Failed to fetch"))).toContain("conexão");
    expect(sendErrorMessage(new Error("Internal Server Error"))).toBe("Erro no servidor. Tente de novo.");
  });
});

describe("coalesce", () => {
  it("junta uma rajada em uma chamada, sem adiar para sempre", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const run = coalesce(fn, 300);
    run();
    vi.advanceTimersByTime(200);
    run();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
    run();
    run.cancel();
    vi.advanceTimersByTime(300);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("createDraftStore", () => {
  it("guarda o rascunho por conversa e avisa quem assina", () => {
    const store = createDraftStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set("1", { text: "oi" });
    store.set("1", { sending: true });
    expect(store.get("1")).toEqual({ text: "oi", sending: true });
    expect(store.get("2")).toEqual({ text: "", sending: false });
    // useSyncExternalStore exige a mesma referência enquanto nada muda.
    expect(store.get("2")).toBe(store.get("2"));
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    store.set("1", { text: "" });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
