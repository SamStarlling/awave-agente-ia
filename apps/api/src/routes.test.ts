import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as database from "@awave-agente/database";
import * as queue from "@awave-agente/queue";
import { buildApp } from "./app";

const storage = { upload: vi.fn(), remove: vi.fn() };
const getUser = vi.fn();
const memberships = vi.fn();
const add = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: memberships }) }),
  }),
}));

vi.mock("@awave-agente/database", () => {
  const names = [
    "upsertContact", "findOpenConversation", "createConversation", "updateConversation",
    "createMessage", "getMessageByEvolutionId", "getInstanceByInstanceId", "getInstanceById",
    "getInstancesByOrganization", "createInstance", "updateInstance", "deleteInstance",
    "getConversationById", "createDocument", "getDocumentsByAgent", "getDocumentById",
    "deleteDocument", "getAgentById", "updateDocument", "deleteMessage", "getFaqsByAgent", "createFaq", "updateFaq", "deleteFaq",
  ];
  return {
    ...Object.fromEntries(names.map((name) => [name, vi.fn()])),
    getAdminClient: () => ({ storage: { from: () => storage } }),
  };
});

vi.mock("@awave-agente/queue", () => ({
  getProcessMessageQueue: () => ({ add }),
  getSendMessageQueue: () => ({ add }),
  getProcessDocumentQueue: () => ({ add }),
  withRedisTimeout: (operation: unknown) => operation,
}));

const db = vi.mocked(database);
const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const ID = "33333333-3333-4333-8333-333333333333";
const notFound = { code: "PGRST116", message: "no rows" };
const auth = { authorization: "Bearer token" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WEBHOOK_SECRET", "segredo");
  getUser.mockResolvedValue({ data: { user: { id: "u", email: "a@b.c" } }, error: null });
  memberships.mockResolvedValue({ data: [{ organization_id: ORG, role: "owner" }], error: null });
  storage.upload.mockResolvedValue({ error: null });
  storage.remove.mockResolvedValue({ error: null });
  add.mockResolvedValue({});
  db.getInstanceByInstanceId.mockResolvedValue({ id: "i", organization_id: ORG, active_agent_id: "a" } as never);
  db.upsertContact.mockResolvedValue({ id: "c" } as never);
  db.findOpenConversation.mockResolvedValue({ id: "conv", is_human_takeover: false } as never);
  db.createMessage.mockResolvedValue({ id: "msg" } as never);
  db.getAgentById.mockResolvedValue({ id: ID, organization_id: ORG } as never);
});

function webhook(
  { key = {}, message = { conversation: "oi" } as object, messageType = "conversation" } = {},
  secret = "segredo",
) {
  return buildApp().inject({
    method: "POST",
    url: "/webhooks/evolution",
    headers: { apikey: secret },
    payload: {
      event: "messages.upsert",
      instance: "inst",
      data: {
        key: { remoteJid: "5511999999999@s.whatsapp.net", fromMe: false, id: "wa1", ...key },
        message,
        messageType,
      },
    },
  });
}

describe("webhook da Evolution", () => {
  it("recusa segredo errado", async () => {
    expect((await webhook({}, "errado")).statusCode).toBe(401);
    expect(db.getInstanceByInstanceId).not.toHaveBeenCalled();
  });

  it("recusa tudo sem segredo configurado", async () => {
    vi.stubEnv("WEBHOOK_SECRET", "");
    expect((await webhook({}, "")).statusCode).toBe(500);
  });

  it("salva e enfileira um texto, usando o telefone real no modo LID", async () => {
    const response = await webhook({ key: { remoteJid: "9@lid", remoteJidAlt: "5511888@s.whatsapp.net" } });
    expect(response.json()).toEqual({ ok: true, messageId: "msg" });
    expect(db.upsertContact.mock.calls[0]?.[2]).toBe("5511888");
    expect(add).toHaveBeenCalledWith("process-message", expect.objectContaining({ messageId: "msg" }), { jobId: "msg" });
  });

  it.each([
    ["fromMe", { key: { fromMe: true } }],
    ["grupo", { key: { remoteJid: "123@g.us" } }],
    ["status", { key: { remoteJid: "status@broadcast" } }],
    ["reação", { message: { reactionMessage: { text: "x" } }, messageType: "reactionMessage" }],
  ])("ignora %s sem criar contato", async (_name, options) => {
    const response = await webhook(options);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveProperty("skipped");
    expect(db.upsertContact).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it.each([
    ["extendedTextMessage", { extendedTextMessage: { text: "veja https://x.y" } }],
    ["ephemeralMessage", { ephemeralMessage: { message: { extendedTextMessage: { text: "veja https://x.y" } } } }],
  ])("lê o texto de %s", async (messageType, message) => {
    await webhook({ message, messageType });
    expect(db.createMessage.mock.calls[0]?.[1].content).toBe("veja https://x.y");
  });

  it("aceita null nos campos opcionais do payload", async () => {
    const response = await buildApp().inject({
      method: "POST",
      url: "/webhooks/evolution",
      headers: { apikey: "segredo" },
      payload: {
        event: "messages.upsert",
        instance: "inst",
        data: {
          key: { remoteJid: "5511999999999@s.whatsapp.net", remoteJidAlt: null, fromMe: false, id: "wa1" },
          message: { conversation: "oi", imageMessage: null, extendedTextMessage: null },
          messageType: "conversation",
          pushName: null,
          messageTimestamp: null,
        },
      },
    });
    expect(response.json()).toEqual({ ok: true, messageId: "msg" });
  });

  it("não grava o LID como telefone quando o número real não vem", async () => {
    const response = await webhook({ key: { remoteJid: "9@lid" } });
    expect(response.json()).toMatchObject({ skipped: "lid_without_phone" });
    expect(db.upsertContact).not.toHaveBeenCalled();
  });

  it("salva mas não enfileira durante o atendimento humano", async () => {
    db.findOpenConversation.mockResolvedValue({ id: "conv", is_human_takeover: true } as never);
    expect((await webhook()).json()).toMatchObject({ skipped: "human_takeover" });
    expect(db.createMessage).toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it("reaproveita a mensagem quando o mesmo webhook chega ao mesmo tempo", async () => {
    db.createMessage.mockRejectedValue({ code: "23505" });
    db.getMessageByEvolutionId.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "antiga" } as never);
    expect((await webhook()).json()).toEqual({ ok: true, messageId: "antiga" });
  });

  it("responde 500 quando o banco falha, para a Evolution tentar de novo", async () => {
    db.getInstanceByInstanceId.mockRejectedValue({ message: "detalhe interno" });
    const response = await webhook();
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("detalhe interno");
  });
});

describe("autenticação e acesso", () => {
  it.each([
    ["GET", `/organizations/${ORG}/instances`],
    ["GET", `/organizations/${ORG}/agents/${ID}/faqs`],
    ["GET", `/organizations/${ORG}/agents/${ID}/documents`],
    ["POST", "/messages/send"],
  ] as const)("%s %s sem token responde 401", async (method, url) => {
    expect((await buildApp().inject({ method, url })).statusCode).toBe(401);
  });

  it("valida o token informado e responde 401 se for inválido", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("bad") });
    const response = await buildApp().inject({ url: `/organizations/${ORG}/instances`, headers: auth });
    expect(response.statusCode).toBe(401);
    expect(getUser).toHaveBeenCalledWith("token");
  });

  it.each([
    ["GET", `/organizations/${OTHER_ORG}/instances`],
    ["GET", `/organizations/${OTHER_ORG}/agents/${ID}/faqs`],
    ["GET", `/organizations/${OTHER_ORG}/agents/${ID}/documents`],
    ["DELETE", `/organizations/${OTHER_ORG}/faqs/${ID}`],
    ["GET", `/instances/${ID}/qrcode`],
    ["DELETE", `/instances/${ID}`],
    ["DELETE", `/documents/${ID}`],
    ["POST", "/messages/send"],
  ] as const)("%s %s de outra empresa responde 403", async (method, url) => {
    db.getInstanceById.mockResolvedValue({ id: ID, organization_id: OTHER_ORG } as never);
    db.getDocumentById.mockResolvedValue({ id: ID, organization_id: OTHER_ORG } as never);
    db.getConversationById.mockResolvedValue({ id: ID, organization_id: OTHER_ORG } as never);
    const payload = method === "POST" ? { conversation_id: ID, content: "oi" } : undefined;
    const response = await buildApp().inject({ method, url, headers: auth, payload });
    expect(response.statusCode).toBe(403);
    expect(db.deleteInstance).not.toHaveBeenCalled();
    expect(db.deleteDocument).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });

  it.each([
    ["GET", `/instances/${ID}/status`],
    ["DELETE", `/documents/${ID}`],
    ["POST", "/messages/send"],
  ] as const)("%s %s de registro inexistente responde 404", async (method, url) => {
    db.getInstanceById.mockRejectedValue(notFound);
    db.getDocumentById.mockRejectedValue(notFound);
    db.getConversationById.mockRejectedValue(notFound);
    const payload = method === "POST" ? { conversation_id: ID, content: "oi" } : undefined;
    expect((await buildApp().inject({ method, url, headers: auth, payload })).statusCode).toBe(404);
  });
});

describe("envio humano", () => {
  it("apaga a mensagem e responde erro se o enfileiramento falhar", async () => {
    db.getConversationById.mockResolvedValue({
      id: ID, organization_id: ORG, evolution_instance_id: "i", contacts: { phone: "55" },
    } as never);
    db.getInstanceById.mockResolvedValue({ id: "i" } as never);
    add.mockRejectedValue(new Error("redis fora"));
    const response = await buildApp().inject({
      method: "POST", url: "/messages/send", headers: auth, payload: { conversation_id: ID, content: "oi" },
    });
    expect(response.statusCode).toBe(500);
    expect(db.deleteMessage).toHaveBeenCalledWith(expect.anything(), "msg");
  });
});

describe("instâncias", () => {
  const create = (instance_name: string) =>
    buildApp().inject({
      method: "POST", url: `/organizations/${ORG}/instances`, headers: auth, payload: { instance_name },
    });

  it("não entrega o QR code ao papel agent", async () => {
    memberships.mockResolvedValue({ data: [{ organization_id: ORG, role: "agent" }], error: null });
    db.getInstanceById.mockResolvedValue({ id: ID, organization_id: ORG, instance_name: "loja" } as never);
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    const response = await buildApp().inject({ url: `/instances/${ID}/qrcode`, headers: auth });
    vi.unstubAllGlobals();
    expect(response.statusCode).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["minha loja", "a/b", "../x", "ção"])("recusa o nome %s", async (name) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    const response = await create(name);
    vi.unstubAllGlobals();
    expect(response.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("responde 409 quando o nome já está em uso na Evolution", async () => {
    const body = { status: 403, response: { message: ['This name "loja" is already in use.'] } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status: 403 })));
    const response = await create("loja");
    vi.unstubAllGlobals();
    expect(response.statusCode).toBe(409);
    expect(db.createInstance).not.toHaveBeenCalled();
  });

  it("limita o tempo de espera pela Evolution", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    await create("loja");
    vi.unstubAllGlobals();
    expect(fetchMock.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal);
  });

  it("recusa PATCH sem campos com 400", async () => {
    db.getInstanceById.mockResolvedValue({ id: ID, organization_id: ORG } as never);
    const response = await buildApp().inject({ method: "PATCH", url: `/instances/${ID}`, headers: auth, payload: {} });
    expect(response.statusCode).toBe(400);
    expect(db.updateInstance).not.toHaveBeenCalled();
  });

  it("registra na Evolution o webhook com a URL pública e o segredo", async () => {
    vi.stubEnv("PUBLIC_API_URL", "https://api.exemplo.com/");
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    db.createInstance.mockResolvedValue({ id: "i" } as never);
    const response = await buildApp().inject({
      method: "POST",
      url: `/organizations/${ORG}/instances`,
      headers: auth,
      payload: { instance_name: "loja" },
    });
    vi.unstubAllGlobals();
    expect(response.statusCode).toBe(201);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body).webhook).toMatchObject({
      url: "https://api.exemplo.com/webhooks/evolution",
      headers: { apikey: "segredo" },
    });
  });
});

describe("instâncias: telefone e exclusão", () => {
  const evolution = (handler: (url: string) => [number, unknown]) =>
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const [status, body] = handler(url);
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
    }));
  const status = () => buildApp().inject({ url: `/instances/${ID}/status`, headers: auth });
  const remove = () => buildApp().inject({ method: "DELETE", url: `/instances/${ID}`, headers: auth });

  beforeEach(() => {
    db.getInstanceById.mockResolvedValue(
      { id: ID, organization_id: ORG, instance_name: "loja", status: "connected", phone_number: null } as never,
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("grava o telefone do JID do dono quando conectada", async () => {
    evolution((url) =>
      url.includes("fetchInstances?instanceName=loja")
        ? [200, [{ name: "loja", ownerJid: "5511999999999:12@s.whatsapp.net" }]]
        : [200, { instance: { state: "open" } }],
    );
    expect((await status()).json()).toMatchObject({ status: "connected", phone_number: "5511999999999" });
    expect(db.updateInstance).toHaveBeenCalledWith(expect.anything(), ID, { status: "connected", phone_number: "5511999999999" });
  });

  it("responde o status mesmo se a busca do telefone falhar", async () => {
    evolution((url) => (url.includes("fetchInstances") ? [500, {}] : [200, { instance: { state: "open" } }]));
    const response = await status();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "connected", phone_number: null });
  });

  it.each([
    ["excluída", 200, {}, 204],
    ["inexistente na Evolution", 404, { response: { message: ['The "loja" instance does not exist'] } }, 204],
    ["com erro 500", 500, {}, 502],
    ["com 404 de rota errada", 404, { message: "Cannot DELETE /instance/delete/loja" }, 502],
    ["com 404 do proxy", 404, "404 page not found", 502],
    ["com 404 genérico", 404, { error: "Not Found" }, 502],
  ])("exclusão: %s", async (_name, code, body, expected) => {
    evolution(() => [code, body]);
    expect((await remove()).statusCode).toBe(expected);
    expect(db.deleteInstance).toHaveBeenCalledTimes(expected === 204 ? 1 : 0);
  });
});

describe("upload de documentos", () => {
  function upload(fileName: string, content: string | Buffer = "texto") {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(Buffer.from(content))]), fileName);
    return buildApp().inject({
      method: "POST",
      url: `/organizations/${ORG}/agents/${ID}/documents`,
      headers: auth,
      payload: form,
    });
  }

  it("grava no Storage com nome sem acentos nem espaços e guarda o nome original", async () => {
    db.createDocument.mockResolvedValue({ id: "d" } as never);
    expect((await upload("Preços de março (v2).txt")).statusCode).toBe(201);
    expect(storage.upload.mock.calls[0]?.[0]).toMatch(/\/\d+-Precos_de_marco_v2_\.txt$/);
    expect(storage.upload.mock.calls[0]?.[2]).toMatchObject({ contentType: "text/plain" });
    expect(db.createDocument.mock.calls[0]?.[1].file_name).toBe("Preços de março (v2).txt");
  });

  it("recusa extensão não permitida com 400", async () => {
    expect((await upload("virus.exe")).statusCode).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("recusa arquivo acima do limite com 400", async () => {
    const response = await upload("grande.txt", Buffer.alloc(50 * 1024 * 1024 + 1));
    expect(response.statusCode).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it.each([
    [`..%2F${OTHER_ORG}`, "id com ../"],
    ["abc", "id que não é UUID"],
  ])("não grava no Storage com agentId %s (%s)", async (agentId) => {
    const form = new FormData();
    form.append("file", new Blob(["x"]), "a.txt");
    const response = await buildApp().inject({
      method: "POST", url: `/organizations/${ORG}/agents/${agentId}/documents`, headers: auth, payload: form,
    });
    expect(response.statusCode).toBe(404);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("não grava no Storage se o agente é de outra empresa", async () => {
    db.getAgentById.mockResolvedValue({ id: ID, organization_id: OTHER_ORG } as never);
    expect((await upload("a.txt")).statusCode).toBe(404);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("marca o documento com erro se o enfileiramento falhar", async () => {
    db.createDocument.mockResolvedValue({ id: "d" } as never);
    add.mockRejectedValue(new Error("redis fora"));
    expect((await upload("a.txt")).statusCode).toBe(500);
    expect(db.updateDocument).toHaveBeenCalledWith(
      expect.anything(), "d", { status: "error", error_message: expect.any(String) },
    );
  });

  it("apaga o arquivo se o registro não puder ser criado (agente de outra empresa)", async () => {
    db.createDocument.mockRejectedValue({ code: "23503" });
    expect((await upload("a.txt")).statusCode).toBe(404);
    expect(storage.remove).toHaveBeenCalledWith([storage.upload.mock.calls[0]?.[0]]);
  });
});
