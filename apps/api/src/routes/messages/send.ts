import type { FastifyInstance } from "fastify";
import { sendMessageSchema } from "@awave-agente/shared";
import { getAdminClient, getConversationById } from "@awave-agente/database";
import { deleteMessage, getInstanceById } from "@awave-agente/database";
import { authMiddleware } from "../../middleware/auth";
import { saveMessage } from "../../services/message.service";
import { enqueueSendMessage } from "../../lib/queue";

export default async function messageSendRoutes(app: FastifyInstance) {
  app.post("/messages/send", {
    preHandler: [authMiddleware],
    handler: async (request, reply) => {
      const parseResult = sendMessageSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({ error: parseResult.error.issues });
      }

      const { conversation_id, content } = parseResult.data;
      const db = getAdminClient();

      // Get conversation
      const conversation = await getConversationById(db, conversation_id);
      if (!conversation) {
        return reply.status(404).send({ error: "Conversation not found" });
      }

      // Check user has access to this org
      const membership = request.user.memberships.find(
        (m) => m.organization_id === conversation.organization_id
      );
      if (!membership) {
        return reply.status(403).send({ error: "Access denied" });
      }

      // A instância pode ter sido apagada; a conversa continua como histórico
      if (!conversation.evolution_instance_id) {
        return reply.status(409).send({ error: "WhatsApp instance was removed" });
      }

      // Save human agent message
      const message = await saveMessage({
        conversationId: conversation_id,
        organizationId: conversation.organization_id,
        evolutionMessageId: null,
        role: "human_agent",
        content,
      });

      // Get instance for sending
      const instance = await getInstanceById(db, conversation.evolution_instance_id);

      // Get contact phone from conversation
      const contact = conversation.contacts;

      // Enqueue send
      try {
        await enqueueSendMessage({
          conversationId: conversation_id,
          messageId: message.id,
          instanceId: instance.id,
          phone: contact.phone,
          content,
          organizationId: conversation.organization_id,
        });
      } catch (error) {
        // Sem o job a mensagem nunca sairia: não fica no histórico como se tivesse sido enviada.
        await deleteMessage(db, message.id).catch((err) => {
          request.log.error({ err, messageId: message.id }, "Failed to remove unsent message");
        });
        throw error;
      }

      return reply.status(200).send({ ok: true, messageId: message.id });
    },
  });
}
