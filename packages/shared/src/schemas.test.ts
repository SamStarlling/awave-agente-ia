import { describe, expect, it } from "vitest";
import {
  MAX_DOCUMENT_SIZE_BYTES,
  createAgentSchema,
  createOrganizationSchema,
  evolutionWebhookPayloadSchema,
  inviteMemberSchema,
  updateAgentSchema,
  validateDocumentFile,
} from "./index";

describe("schemas", () => {
  it("aplica os valores padrão de um agente", () => {
    const agent = createAgentSchema.parse({ name: "a", system_prompt: "p", model: "m", provider: "openai" });
    expect(agent.temperature).toBe(0.7);
    expect(agent.max_tokens).toBe(1024);
    expect(agent.tools_config).toEqual({ search_knowledge: true, search_faq: true });
  });

  it("recusa slug com maiúsculas ou espaços", () => {
    expect(createOrganizationSchema.safeParse({ name: "Awave", slug: "Awave Org" }).success).toBe(false);
    expect(createOrganizationSchema.safeParse({ name: "Awave", slug: "awave-org" }).success).toBe(true);
  });

  it("não permite convidar alguém como owner", () => {
    expect(inviteMemberSchema.safeParse({ email: "a@b.com", role: "owner" }).success).toBe(false);
  });

  it("limita o tamanho do documento", () => {
    const file = { file_name: "a.pdf", file_type: "pdf" as const };
    expect(validateDocumentFile.safeParse({ ...file, file_size_bytes: MAX_DOCUMENT_SIZE_BYTES }).success).toBe(true);
    expect(validateDocumentFile.safeParse({ ...file, file_size_bytes: MAX_DOCUMENT_SIZE_BYTES + 1 }).success).toBe(false);
  });

  it("preserva campos extras da mensagem no webhook", () => {
    const parsed = evolutionWebhookPayloadSchema.parse({
      event: "messages.upsert",
      instance: "i",
      data: {
        key: { remoteJid: "55@s.whatsapp.net", fromMe: false, id: "x" },
        message: { extendedTextMessage: { text: "oi" } },
        messageType: "extendedTextMessage",
      },
    });
    expect(parsed.data.message).toHaveProperty("extendedTextMessage");
  });

  it("preserva o telefone real e os dados da mídia no webhook", () => {
    const parsed = evolutionWebhookPayloadSchema.parse({
      event: "messages.upsert",
      instance: "i",
      data: {
        key: { remoteJid: "123@lid", remoteJidAlt: "5511999999999@s.whatsapp.net", fromMe: false, id: "x" },
        message: { audioMessage: { url: "https://midia", mimetype: "audio/ogg" } },
        messageType: "audioMessage",
      },
    });
    expect(parsed.data.key.remoteJidAlt).toBe("5511999999999@s.whatsapp.net");
    expect(parsed.data.message?.audioMessage).toEqual({ url: "https://midia", mimetype: "audio/ogg" });
  });

  it("não volta a configuração do agente ao padrão numa edição parcial", () => {
    expect(updateAgentSchema.parse({ name: "novo" })).toEqual({ name: "novo" });
  });

  it("não deixa quem cria a empresa escolher plano ou limites", () => {
    const org = createOrganizationSchema.parse({ name: "Awave", slug: "awave", plan: "enterprise", settings: {} });
    expect(org).toEqual({ name: "Awave", slug: "awave" });
  });
});
