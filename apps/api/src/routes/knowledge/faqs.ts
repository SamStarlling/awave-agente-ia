import type { FastifyInstance } from "fastify";
import { createFaqSchema, updateFaqSchema } from "@awave-agente/shared";
import { getAdminClient } from "@awave-agente/database";
import { getFaqsByAgent, createFaq, updateFaq, deleteFaq } from "@awave-agente/database";
import { authMiddleware } from "../../middleware/auth";

export default async function knowledgeFaqRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authMiddleware);

  // List FAQs for an agent
  app.get<{ Params: { organizationId: string; agentId: string } }>(
    "/organizations/:organizationId/agents/:agentId/faqs",
    async (request, reply) => {
      const { organizationId, agentId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId
      );
      if (!membership) return reply.status(403).send({ error: "Access denied" });

      const db = getAdminClient();
      const faqs = await getFaqsByAgent(db, organizationId, agentId);
      return faqs;
    }
  );

  // Create FAQ
  app.post<{ Params: { organizationId: string } }>(
    "/organizations/:organizationId/faqs",
    async (request, reply) => {
      const { organizationId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      const parseResult = createFaqSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({ error: parseResult.error.issues });
      }

      const db = getAdminClient();
      const faq = await createFaq(db, {
        ...parseResult.data,
        organization_id: organizationId,
        is_active: true,
      });

      return reply.status(201).send(faq);
    }
  );

  // Update FAQ
  app.patch<{ Params: { organizationId: string; faqId: string } }>(
    "/organizations/:organizationId/faqs/:faqId",
    async (request, reply) => {
      const { organizationId, faqId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      const parseResult = updateFaqSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({ error: parseResult.error.issues });
      }

      if (Object.keys(parseResult.data).length === 0) {
        return reply.status(400).send({ error: "Nothing to update" });
      }

      const db = getAdminClient();
      const faq = await updateFaq(db, organizationId, faqId, parseResult.data);
      return faq;
    }
  );

  // Delete FAQ
  app.delete<{ Params: { organizationId: string; faqId: string } }>(
    "/organizations/:organizationId/faqs/:faqId",
    async (request, reply) => {
      const { organizationId, faqId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      const db = getAdminClient();
      await deleteFaq(db, organizationId, faqId);
      return reply.status(204).send();
    }
  );
}
