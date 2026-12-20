import type { FastifyInstance } from "fastify";
import { createInstanceSchema, updateInstanceSchema } from "@awave-agente/shared";
import { getAdminClient } from "@awave-agente/database";
import {
  getInstancesByOrganization,
  getInstanceById,
  createInstance as createInstanceRecord,
  updateInstance,
  deleteInstance as deleteInstanceRecord,
} from "@awave-agente/database";
import {
  createInstance as createEvolutionInstance,
  getInstanceStatus,
  getInstanceQrCode,
  getInstancePhone,
  deleteInstance as deleteEvolutionInstance,
  logoutInstance,
  EvolutionError,
} from "../../services/evolution.service";
import { authMiddleware } from "../../middleware/auth";

export default async function instanceRoutes(app: FastifyInstance) {
  // All routes require auth
  app.addHook("preHandler", authMiddleware);

  // List instances for an organization
  app.get<{ Params: { organizationId: string } }>(
    "/organizations/:organizationId/instances",
    async (request, reply) => {
      const { organizationId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId
      );
      if (!membership) return reply.status(403).send({ error: "Access denied" });

      const db = getAdminClient();
      const instances = await getInstancesByOrganization(db, organizationId);
      return instances;
    }
  );

  // Create instance
  app.post<{ Params: { organizationId: string } }>(
    "/organizations/:organizationId/instances",
    async (request, reply) => {
      const { organizationId } = request.params;
      const membership = request.user.memberships.find(
        (m) => m.organization_id === organizationId && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      const parseResult = createInstanceSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({ error: parseResult.error.issues });
      }

      const { instance_name } = parseResult.data;
      // A Evolution roda em outro servidor: PUBLIC_API_URL é o endereço pelo qual ela alcança esta API.
      const publicUrl = process.env.PUBLIC_API_URL || `http://localhost:${process.env.API_PORT || 3001}`;
      const webhookUrl = `${publicUrl.replace(/\/+$/, "")}/webhooks/evolution`;

      // Create in Evolution API
      let evolutionResult;
      try {
        evolutionResult = await createEvolutionInstance(instance_name, webhookUrl);
      } catch (error) {
        // A Evolution responde 403 com este texto; os nomes valem para todas as empresas.
        if (error instanceof EvolutionError && /already in use/i.test(error.body)) {
          return reply.status(409).send({ error: "Instance name already in use" });
        }
        throw error;
      }

      // Save to database
      const db = getAdminClient();
      let instance;
      try {
        instance = await createInstanceRecord(db, {
          organization_id: organizationId,
          instance_name,
          instance_id: evolutionResult.instance?.instanceName || instance_name,
          webhook_url: webhookUrl,
        });
      } catch (error) {
        // Sem o registro, a instância ficaria órfã na Evolution e o nome ocupado.
        await deleteEvolutionInstance(instance_name).catch((err) => {
          request.log.warn({ err }, "Failed to remove orphan Evolution instance");
        });
        throw error;
      }

      return reply.status(201).send(instance);
    }
  );

  // Get instance status
  app.get<{ Params: { instanceId: string } }>(
    "/instances/:instanceId/status",
    async (request, reply) => {
      const db = getAdminClient();
      const instance = await getInstanceById(db, request.params.instanceId);

      const membership = request.user.memberships.find(
        (m) => m.organization_id === instance.organization_id
      );
      if (!membership) return reply.status(403).send({ error: "Access denied" });

      const status = await getInstanceStatus(instance.instance_name);

      // Sync status to DB
      const state = status?.instance?.state;
      const newStatus = state === "open" ? "connected" : state === "connecting" ? "connecting" : "disconnected";
      let phoneNumber = instance.phone_number;
      if (newStatus === "connected") {
        try {
          phoneNumber = (await getInstancePhone(instance.instance_name)) ?? phoneNumber;
        } catch (err) {
          request.log.warn({ err }, "Failed to fetch instance phone number");
        }
      }

      if (newStatus !== instance.status || phoneNumber !== instance.phone_number) {
        await updateInstance(db, instance.id, { status: newStatus, phone_number: phoneNumber });
      }

      return { ...instance, status: newStatus, phone_number: phoneNumber, live: status };
    }
  );

  // Get QR code
  app.get<{ Params: { instanceId: string } }>(
    "/instances/:instanceId/qrcode",
    async (request, reply) => {
      const db = getAdminClient();
      const instance = await getInstanceById(db, request.params.instanceId);

      const membership = request.user.memberships.find(
        (m) => m.organization_id === instance.organization_id && m.role !== "agent"
      );
      // Quem lê o QR code pode parear um número na instância da empresa.
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      const qrData = await getInstanceQrCode(instance.instance_name);
      return qrData;
    }
  );

  // Update instance (assign agent)
  app.patch<{ Params: { instanceId: string } }>(
    "/instances/:instanceId",
    async (request, reply) => {
      const db = getAdminClient();
      const instance = await getInstanceById(db, request.params.instanceId);

      const membership = request.user.memberships.find(
        (m) => m.organization_id === instance.organization_id && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      const parseResult = updateInstanceSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({ error: parseResult.error.issues });
      }

      if (Object.keys(parseResult.data).length === 0) {
        return reply.status(400).send({ error: "Nothing to update" });
      }

      const updated = await updateInstance(db, instance.id, parseResult.data);
      return updated;
    }
  );

  // Delete instance
  app.delete<{ Params: { instanceId: string } }>(
    "/instances/:instanceId",
    async (request, reply) => {
      const db = getAdminClient();
      const instance = await getInstanceById(db, request.params.instanceId);

      const membership = request.user.memberships.find(
        (m) => m.organization_id === instance.organization_id && m.role === "owner"
      );
      if (!membership) return reply.status(403).send({ error: "Owner access required" });

      // Delete from Evolution API
      try {
        await deleteEvolutionInstance(instance.instance_name);
      } catch (err) {
        // Só segue se ela já não existe lá; senão o número continuaria pareado sem registro aqui.
        const gone =
          err instanceof EvolutionError && err.status === 404 && /does not exist|not found/i.test(err.body);
        if (!gone) {
          request.log.warn({ err }, "Failed to delete instance from Evolution API");
          return reply.status(502).send({ error: "Failed to delete instance from Evolution API" });
        }
      }

      await deleteInstanceRecord(db, instance.id);
      return reply.status(204).send();
    }
  );

  // Logout instance
  app.post<{ Params: { instanceId: string } }>(
    "/instances/:instanceId/logout",
    async (request, reply) => {
      const db = getAdminClient();
      const instance = await getInstanceById(db, request.params.instanceId);

      const membership = request.user.memberships.find(
        (m) => m.organization_id === instance.organization_id && m.role !== "agent"
      );
      if (!membership) return reply.status(403).send({ error: "Admin access required" });

      await logoutInstance(instance.instance_name);
      await updateInstance(db, instance.id, { status: "disconnected" });

      return { ok: true };
    }
  );
}
