import { describe, expect, it } from "vitest";
import {
  MAX_DOCUMENT_SIZE_BYTES,
  createAgentSchema,
  createOrganizationSchema,
  evolutionWebhookPayloadSchema,
  inviteMemberSchema,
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
});
