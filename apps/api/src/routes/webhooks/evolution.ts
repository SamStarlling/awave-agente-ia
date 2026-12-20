import type { FastifyInstance } from "fastify";
import { evolutionWebhookPayloadSchema, type MediaType } from "@awave-agente/shared";
import { getAdminClient, getInstanceByInstanceId } from "@awave-agente/database";
import { webhookVerifyMiddleware } from "../../middleware/webhook-verify";
import { ensureConversation } from "../../services/conversation.service";
import { saveMessage } from "../../services/message.service";
import { enqueueProcessMessage } from "../../lib/queue";

// Mensagens temporárias, de visualização única e documento com legenda vêm embrulhadas.
const WRAPPERS = ["ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2", "documentWithCaptionMessage"];

function extractMessageContent(data: Record<string, unknown>): { content: string; mediaType: MediaType | null } {
  if (!data.message) return { content: "", mediaType: null };

  let message = data.message as Record<string, unknown>;
  let messageType = data.messageType as string;

  for (const wrapper of WRAPPERS) {
    const inner: Record<string, unknown> | undefined = (message[wrapper] as { message?: Record<string, unknown> } | undefined)?.message;
    if (!inner) continue;
    message = inner;
    messageType = Object.keys(inner).find((key) => key === "conversation" || key.endsWith("Message")) ?? "";
  }

  switch (messageType) {
    case "conversation":
      return { content: (message.conversation as string) || "", mediaType: null };
    // Texto com link ou em resposta a outra mensagem.
    case "extendedTextMessage":
      return { content: (message.extendedTextMessage as Record<string, string>)?.text || "", mediaType: null };
    case "imageMessage":
      return {
        content: (message.imageMessage as Record<string, string>)?.caption || "[imagem]",
        mediaType: "image",
      };
    case "audioMessage":
      return { content: "[audio]", mediaType: "audio" };
    case "videoMessage":
      return {
        content: (message.videoMessage as Record<string, string>)?.caption || "[video]",
        mediaType: "video",
      };
    case "documentMessage":
      return {
        content: (message.documentMessage as Record<string, string>)?.fileName || "[documento]",
        mediaType: "document",
      };
    case "stickerMessage":
      return { content: "[sticker]", mediaType: "sticker" };
    case "locationMessage": {
      const loc = message.locationMessage as Record<string, number> | undefined;
      return {
        content: `[location: ${loc?.degreesLatitude}, ${loc?.degreesLongitude}]`,
        mediaType: "location",
      };
    }
    default:
      return { content: "", mediaType: null };
  }
}

export default async function evolutionWebhookRoutes(app: FastifyInstance) {
  app.post("/webhooks/evolution", {
    preHandler: [webhookVerifyMiddleware],
    handler: async (request, reply) => {
      const parseResult = evolutionWebhookPayloadSchema.safeParse(request.body);

      if (!parseResult.success) {
        request.log.warn({ errors: parseResult.error.issues }, "Invalid webhook payload");
        return reply.status(400).send({ error: "Invalid payload" });
      }

      const payload = parseResult.data;

      // Ignore messages from us
      if (payload.data.key.fromMe) {
        return reply.status(200).send({ ok: true, skipped: "fromMe" });
      }

      // Grupos, status e listas/canais não são atendimento: saem antes de criar contato ou conversa.
      if (/@(g\.us|broadcast|newsletter)$/.test(payload.data.key.remoteJid)) {
        return reply.status(200).send({ ok: true, skipped: "not_direct_chat" });
      }

      // Reações e outros eventos sem conteúdo.
      const { content, mediaType } = extractMessageContent(payload.data as Record<string, unknown>);
      if (!content) {
        request.log.info({ messageType: payload.data.messageType }, "Ignored message without content");
        return reply.status(200).send({ ok: true, skipped: "no_content" });
      }

      const instanceId = payload.instance;
      const evolutionMessageId = payload.data.key.id;
      // Contato em modo LID: remoteJid vem como "...@lid" e o telefone real em remoteJidAlt.
      const { remoteJid, remoteJidAlt } = payload.data.key;
      if (remoteJid.endsWith("@lid") && !remoteJidAlt) {
        request.log.warn({ instanceId, remoteJid }, "Ignored LID contact without phone number");
        return reply.status(200).send({ ok: true, skipped: "lid_without_phone" });
      }
      const phone = (remoteJid.endsWith("@lid") && remoteJidAlt ? remoteJidAlt : remoteJid)
        .replace("@s.whatsapp.net", "");
      const contactName = payload.data.pushName || null;

      // Look up instance
      // Falha do banco não é tratada aqui: vira erro 500 e a Evolution tenta de novo.
      const instance = await getInstanceByInstanceId(getAdminClient(), instanceId);
      if (!instance) {
        request.log.warn({ instanceId }, "Unknown Evolution instance");
        return reply.status(200).send({ ok: true, skipped: "unknown_instance" });
      }

      // Check if instance has an active agent
      if (!instance.active_agent_id) {
        request.log.warn({ instanceId }, "Instance has no active agent");
        return reply.status(200).send({ ok: true, skipped: "no_agent" });
      }

      const organizationId = instance.organization_id;
      const agentId = instance.active_agent_id;

      // Ensure conversation exists
      const { conversation } = await ensureConversation({
        organizationId,
        agentId,
        instanceId: instance.id,
        phone,
        contactName,
        contactPhotoUrl: null,
      });

      // Save message (with idempotency)
      const message = await saveMessage({
        conversationId: conversation.id,
        organizationId,
        evolutionMessageId,
        role: "contact",
        content,
        mediaType,
      });

      // If human takeover is active, don't enqueue for LLM processing
      if (conversation.is_human_takeover) {
        return reply.status(200).send({ ok: true, skipped: "human_takeover" });
      }

      // Enqueue for LLM processing
      await enqueueProcessMessage({
        conversationId: conversation.id,
        messageId: message.id,
        agentId,
        organizationId,
      });

      return reply.status(200).send({ ok: true, messageId: message.id });
    },
  });
}
