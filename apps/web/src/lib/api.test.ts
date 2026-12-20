import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./api";

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
  }),
}));

function stubFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return () => fetchMock.mock.calls[0][1]!.headers as Headers;
}

afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("envia o token e não declara JSON sem corpo", async () => {
    const headers = stubFetch(new Response(null, { status: 204 }));
    await expect(apiFetch("/x", { method: "DELETE" })).resolves.toBeNull();
    expect(headers().get("Authorization")).toBe("Bearer tok");
    expect(headers().has("Content-Type")).toBe(false);
  });

  it("declara JSON quando o corpo é texto", async () => {
    const headers = stubFetch(Response.json({ ok: true }));
    await expect(apiFetch("/x", { method: "POST", body: "{}" })).resolves.toEqual({ ok: true });
    expect(headers().get("Content-Type")).toBe("application/json");
  });

  it("deixa o navegador definir o tipo do FormData", async () => {
    const headers = stubFetch(Response.json({}));
    await apiFetch("/x", { method: "POST", body: new FormData() });
    expect(headers().has("Content-Type")).toBe(false);
  });

  it("lança a mensagem da API, ou o status quando não há JSON", async () => {
    stubFetch(Response.json({ error: "Sem permissão" }, { status: 403 }));
    await expect(apiFetch("/x")).rejects.toThrow("Sem permissão");
    stubFetch(new Response("<html>", { status: 502 }));
    await expect(apiFetch("/x")).rejects.toThrow("API error: 502");
  });

  it("junta as mensagens quando a API devolve a lista de erros de validação", async () => {
    stubFetch(Response.json({ error: [{ message: "Nome obrigatório" }, { message: "Telefone inválido" }] }, { status: 400 }));
    await expect(apiFetch("/x")).rejects.toThrow("Nome obrigatório, Telefone inválido");
    stubFetch(Response.json({ error: { code: 1 } }, { status: 400 }));
    await expect(apiFetch("/x")).rejects.toThrow("API error: 400");
  });
});
