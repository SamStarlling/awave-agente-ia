import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  createConversation,
  createOrganization,
  deleteFaq,
  findOpenConversation,
  getDocumentsByAgent,
  getExpiredTakeovers,
  getFaqsByAgent,
  getInstanceByInstanceId,
  getInstancesByOrganization,
  getMessageByEvolutionId,
  getMessageById,
  getMessagesByConversation,
  getOrganizationSecret,
  replaceChunks,
  setOrganizationSecret,
  updateFaq,
  upsertContact,
} from "./index";

type Call = { method: string; path: string; params: URLSearchParams; body: any };
type Reply = { status?: number; body: unknown };

// Cliente real do Supabase com a rede trocada: registra cada chamada e devolve as respostas na ordem.
function fakeClient(...replies: Reply[]) {
  const calls: Call[] = [];
  const client = createClient("http://supabase.test", "chave", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        calls.push({
          method: init?.method ?? "GET",
          path: url.pathname.replace("/rest/v1/", ""),
          params: url.searchParams,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        const reply = replies.shift() ?? { body: [] };
        return new Response(JSON.stringify(reply.body), {
          status: reply.status ?? 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  });
  return { client, calls };
}

const conversation = {
  organization_id: "org",
  agent_id: "agente",
  evolution_instance_id: "instancia",
  contact_id: "contato",
  status: "open" as const,
  is_human_takeover: false,
  human_takeover_at: null,
  assigned_to: null,
  tags: [],
  last_message_at: "2026-12-19T12:00:00Z",
};

describe("contatos", () => {
  it("não apaga nome e foto salvos quando chegam vazios", async () => {
    const { client, calls } = fakeClient({ body: { id: "c" } });
    await upsertContact(client, "org", "5511", null, null);
    expect(calls[0].body).toEqual({ organization_id: "org", phone: "5511" });
  });

  it("grava nome e foto quando existem", async () => {
    const { client, calls } = fakeClient({ body: { id: "c" } });
    await upsertContact(client, "org", "5511", "Maria", "http://foto");
    expect(calls[0].body).toEqual({ organization_id: "org", phone: "5511", name: "Maria", photo_url: "http://foto" });
  });
});

describe("conversas", () => {
  it("procura a conversa aberta do mesmo número de WhatsApp", async () => {
    const { client, calls } = fakeClient({ body: [] });
    await findOpenConversation(client, "contato", "agente", "instancia");
    expect(calls[0].params.get("evolution_instance_id")).toBe("eq.instancia");
  });

  it("usa a conversa existente quando outra mensagem a criou ao mesmo tempo", async () => {
    const { client } = fakeClient(
      { status: 409, body: { code: "23505", message: "duplicate key" } },
      { body: [{ id: "existente" }] }
    );
    expect(await createConversation(client, conversation)).toEqual({ id: "existente" });
  });

  it("repassa outros erros ao criar conversa", async () => {
    const { client } = fakeClient({ status: 409, body: { code: "23503", message: "foreign key" } });
    await expect(createConversation(client, conversation)).rejects.toMatchObject({ code: "23503" });
  });

  it("não devolve ao robô um atendimento com resposta humana recente", async () => {
    const agora = Date.now();
    const minutosAtras = (min: number) => new Date(agora - min * 60_000).toISOString();
    const { client } = fakeClient({
      body: [
        { id: "ativa", human_takeover_at: minutosAtras(60), messages: [{ created_at: minutosAtras(5) }] },
        { id: "parada", human_takeover_at: minutosAtras(60), messages: [{ created_at: minutosAtras(45) }] },
        { id: "sem-resposta", human_takeover_at: minutosAtras(60), messages: [] },
      ],
    });
    const expired = await getExpiredTakeovers(client, 30 * 60_000);
    expect(expired.map((c) => c.id)).toEqual(["parada", "sem-resposta"]);
    expect(expired[0]).not.toHaveProperty("messages");
  });
});

describe("mensagens", () => {
  it("devolve as mais recentes, em ordem de envio", async () => {
    const { client, calls } = fakeClient({ body: [{ id: "3" }, { id: "2" }] });
    const messages = await getMessagesByConversation(client, "conversa", 2);
    expect(calls[0].params.get("order")).toBe("created_at.desc");
    expect(messages.map((m) => m.id)).toEqual(["2", "3"]);
  });

  it("procura mensagem repetida só na mesma conversa", async () => {
    const { client, calls } = fakeClient({ body: [] });
    expect(await getMessageByEvolutionId(client, "conversa", "wa-1")).toBeNull();
    expect(calls[0].params.get("conversation_id")).toBe("eq.conversa");
    expect(calls[0].params.get("evolution_message_id")).toBe("eq.wa-1");
  });
});

describe("conhecimento", () => {
  it("só lê documentos e FAQs da própria empresa", async () => {
    const { client, calls } = fakeClient();
    await getDocumentsByAgent(client, "org", "agente");
    await getFaqsByAgent(client, "org", "agente");
    expect(calls.map((c) => c.params.get("organization_id"))).toEqual(["eq.org", "eq.org"]);
  });

  it("só altera e apaga FAQs da própria empresa", async () => {
    const { client, calls } = fakeClient({ body: { id: "faq" } });
    await updateFaq(client, "org", "faq", { answer: "x" });
    await deleteFaq(client, "org", "faq");
    expect(calls.map((c) => [c.method, c.params.get("organization_id")])).toEqual([
      ["PATCH", "eq.org"],
      ["DELETE", "eq.org"],
    ]);
  });

  it("limpa os trechos antigos e grava em lotes de 100", async () => {
    const { client, calls } = fakeClient();
    const chunks = Array.from({ length: 250 }, (_, i) => ({
      document_id: "doc",
      organization_id: "org",
      content: "x",
      metadata: {},
      embedding: [0],
      chunk_index: i,
    }));
    await replaceChunks(client, "doc", chunks);
    expect(calls.map((c) => c.method)).toEqual(["DELETE", "POST", "POST", "POST"]);
    expect(calls[0].params.get("document_id")).toBe("eq.doc");
    expect(calls.slice(1).map((c) => c.body.length)).toEqual([100, 100, 50]);
  });
});

describe("instâncias", () => {
  it("traz o agente ativo pela relação com agents", async () => {
    const { client, calls } = fakeClient();
    await getInstancesByOrganization(client, "org");
    expect(calls[0].params.get("select")).toBe("*,agents(id,name)");
  });

  it("devolve nulo para instância desconhecida e repassa falha do banco", async () => {
    const { client } = fakeClient({ body: [] }, { status: 500, body: { message: "banco fora" } });
    expect(await getInstanceByInstanceId(client, "x")).toBeNull();
    await expect(getInstanceByInstanceId(client, "x")).rejects.toMatchObject({ message: "banco fora" });
  });
});

describe("empresas e chaves", () => {
  it("cria a empresa pela função do banco, sem escolher plano", async () => {
    const { client, calls } = fakeClient({ body: { id: "org" } });
    expect(await createOrganization(client, { name: "Awave", slug: "awave" })).toEqual({ id: "org" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ path: "rpc/create_organization", body: { org_name: "Awave", org_slug: "awave" } });
  });

  it("grava e lê a chave pelo cofre", async () => {
    const { client, calls } = fakeClient({ body: null }, { body: "sk-x" });
    await setOrganizationSecret(client, "org", "openai", "sk-x");
    expect(await getOrganizationSecret(client, "org", "openai")).toBe("sk-x");
    expect(calls.map((c) => c.path)).toEqual(["rpc/set_organization_secret", "rpc/get_organization_secret"]);
  });
});

describe("getMessageById", () => {
  it("procura só dentro da conversa informada", async () => {
    const { client, calls } = fakeClient({ body: [] });

    await expect(getMessageById(client, "conv-1", "msg-1")).resolves.toBeNull();

    expect(calls[0].params.get("conversation_id")).toBe("eq.conv-1");
    expect(calls[0].params.get("id")).toBe("eq.msg-1");
  });
});
