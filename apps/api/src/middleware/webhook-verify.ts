import type { FastifyRequest, FastifyReply } from "fastify";

export async function webhookVerifyMiddleware(request: FastifyRequest, reply: FastifyReply) {
  const secret = process.env.WEBHOOK_SECRET;

  // Sem segredo configurado, recusa tudo: aceitar deixaria qualquer um injetar mensagens.
  if (!secret) {
    request.log.error("WEBHOOK_SECRET not set — rejecting webhook");
    return reply.status(500).send({ error: "Webhook secret not configured" });
  }

  const apiKey = request.headers["apikey"] || request.headers["x-api-key"];

  if (apiKey !== secret) {
    return reply.status(401).send({ error: "Invalid webhook secret" });
  }
}
