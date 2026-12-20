import type { SupabaseClient } from "@supabase/supabase-js";
import type { Agent } from "@awave-agente/shared";
import { describe, expect, it } from "vitest";
import {
  acceptsTemperature,
  agentFormSchema,
  deleteAgent,
  errorText,
  getAgent,
  modelChoices,
  toFormValues,
  updateFaq,
} from "./agents";

// Cliente falso: qualquer encadeamento termina no resultado dado.
function fakeClient(result: unknown) {
  const query: unknown = new Proxy(
    {},
    {
      get: (_target, key) =>
        key === "then" ? (resolve: (v: unknown) => void) => resolve(result) : () => query,
    }
  );
  return { from: () => query } as unknown as SupabaseClient;
}

describe("toFormValues", () => {
  it("gera um agente novo válido", () => {
    const values = { ...toFormValues(), name: "A", system_prompt: "B" };
    expect(agentFormSchema.parse(values).model).toBe("gpt-6-luna");
  });

  it("não devolve ao banco id, organização nem datas", () => {
    const agent = { ...toFormValues(), id: "1", organization_id: "o", created_at: "x" } as Agent;
    expect(Object.keys(toFormValues(agent))).not.toEqual(
      expect.arrayContaining(["id", "organization_id", "created_at"])
    );
  });

  it("completa um tools_config incompleto sem religar o que foi desligado", () => {
    const agent = { ...toFormValues(), tools_config: { search_faq: false } } as Agent;
    expect(toFormValues(agent).tools_config).toEqual({ search_knowledge: true, search_faq: false });
  });
});

describe("modelos", () => {
  it("mantém o modelo salvo que saiu da lista", () => {
    expect(modelChoices("openai", "gpt-4o-mini")[0]).toBe("gpt-4o-mini");
    expect(modelChoices("google", "gemini-3.8-flash")).toHaveLength(2);
  });

  it("sabe quais modelos ignoram a temperatura", () => {
    expect(acceptsTemperature("anthropic", "claude-sonnet-5-5")).toBe(false);
    expect(acceptsTemperature("google", "gemini-3.8-flash")).toBe(true);
    expect(acceptsTemperature("openai", "gpt-4o-mini")).toBe(true);
  });
});

describe("escritas barradas pela RLS", () => {
  it("falha quando nenhuma linha foi afetada", async () => {
    const client = fakeClient({ data: [], error: null });
    await expect(deleteAgent(client, "o", "a")).rejects.toThrow("Nada foi alterado");
    await expect(updateFaq(client, "o", "f", { is_active: false })).rejects.toThrow("Nada foi alterado");
  });

  it("passa quando a linha foi afetada", async () => {
    await expect(deleteAgent(fakeClient({ data: [{ id: "a" }], error: null }), "o", "a")).resolves.toBeUndefined();
  });

  it("traduz a recusa de permissão", () => {
    expect(errorText({ code: "42501", message: "rls" })).toContain("permissão");
  });
});

describe("getAgent", () => {
  it("trata id que não é UUID como não encontrado", async () => {
    const client = fakeClient({ data: null, error: { code: "22P02" } });
    await expect(getAgent(client, "o", "abc")).resolves.toBeNull();
  });

  it("não confunde falha de carga com não encontrado", async () => {
    const error = { code: "500", message: "fora do ar" };
    await expect(getAgent(fakeClient({ data: null, error }), "o", "a")).rejects.toBe(error);
  });
});
