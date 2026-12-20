import type { FastifyInstance } from "fastify";
import multipart from "@fastify/multipart";
import { getAdminClient } from "@awave-agente/database";
import { getDocumentsByAgent, getDocumentById, deleteDocument } from "@awave-agente/database";
import { authMiddleware } from "../../middleware/auth";
import { badRequest, uploadDocument } from "../../services/knowledge.service";
import { MAX_DOCUMENT_SIZE_BYTES, type DocumentFileType } from "@awave-agente/shared";

export default async function knowledgeDocumentRoutes(app: FastifyInstance) {
  app.register(multipart, { limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES, files: 1 } });
  app.addHook("preHandler", authMiddleware);

  // List documents for an agent
  app.get<{ Params: { organizationId: string; agentId: string } }>(
    "/organizations/:organizationId/agents/:agentId/documents",
    async (request, reply) => {
      const { organizationId, agentId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId
      );
      if (!membership) return reply.status(403).send({ error: "Access denied" });

      const db = getAdminClient();
      const documents = await getDocumentsByAgent(db, organizationId, agentId);
      return documents;
    }
  );

  // Upload document
  app.post<{ Params: { organizationId: string; agentId: string } }>(
    "/organizations/:organizationId/agents/:agentId/documents",
    async (request, reply) => {
      const { organizationId, agentId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      const data = await request.file();
      if (!data) {
        return reply.status(400).send({ error: "No file uploaded" });
      }

      const fileBuffer = await data.toBuffer().catch((error) => {
        if (error instanceof app.multipartErrors.RequestFileTooLargeError) {
          throw badRequest(`File too large. Max size: ${MAX_DOCUMENT_SIZE_BYTES / 1024 / 1024}MB`);
        }
        throw error;
      });
      const fileName = data.filename;
      const ext = fileName.split(".").pop()?.toLowerCase() as DocumentFileType;
      const title = (data.fields.title as any)?.value || fileName;

      const document = await uploadDocument({
        organizationId,
        agentId,
        title,
        fileName,
        fileBuffer,
        fileType: ext,
      });

      return reply.status(201).send(document);
    }
  );

  // Delete document
  app.delete<{ Params: { documentId: string } }>(
    "/documents/:documentId",
    async (request, reply) => {
      const db = getAdminClient();
      const doc = await getDocumentById(db, request.params.documentId);

      const membership = request.user.memberships.find(
        (m) => m.organization_id === doc.organization_id && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      await deleteDocument(db, doc.id);

      // O registro já foi apagado: falha ao remover o arquivo só deixa um órfão no Storage.
      const { error } = await db.storage.from("knowledge-documents").remove([doc.file_url]);
      if (error) request.log.warn({ err: error }, "Failed to remove document file from Storage");

      return reply.status(204).send();
    }
  );
}
