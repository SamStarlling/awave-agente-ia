import Fastify from "fastify";
import cors from "@fastify/cors";
import evolutionWebhookRoutes from "./routes/webhooks/evolution";
import messageSendRoutes from "./routes/messages/send";
import instanceRoutes from "./routes/instances/index";
import knowledgeDocumentRoutes from "./routes/knowledge/documents";
import knowledgeFaqRoutes from "./routes/knowledge/faqs";

// Códigos do PostgREST/Postgres que são erro de quem chamou, não do servidor.
const DB_ERRORS: Record<string, [number, string]> = {
  PGRST116: [404, "Not found"], // .single() sem resultado
  "22P02": [404, "Not found"], // id que não é UUID
  "23503": [404, "Related record not found"], // ex.: agente de outra empresa
  "23505": [409, "Already exists"],
};

export function buildApp(options: { logger?: boolean } = {}) {
  const app = Fastify({ logger: options.logger ?? false });

  // Precisa vir antes das rotas, que herdam o tratador.
  app.setErrorHandler((error: { code?: string; statusCode?: unknown; message?: string }, request, reply) => {
    const known = DB_ERRORS[error.code ?? ""];
    if (known) return reply.status(known[0]).send({ error: known[1] });

    const status = error.statusCode;
    if (typeof status === "number" && status >= 400 && status < 500) {
      return reply.status(status).send({ error: error.message });
    }

    // O detalhe fica no log: mensagens do banco e da Evolution não vão para o cliente.
    request.log.error({ err: error }, "Request failed");
    return reply.status(500).send({ error: "Internal server error" });
  });

  // O padrão do plugin é só GET, HEAD e POST; o painel também edita e apaga.
  app.register(cors, { origin: true, methods: ["GET", "HEAD", "POST", "PATCH", "DELETE"] });

  app.get("/health", async () => {
    return { status: "ok", timestamp: new Date().toISOString() };
  });

  app.register(evolutionWebhookRoutes);
  app.register(messageSendRoutes);
  app.register(instanceRoutes);
  app.register(knowledgeDocumentRoutes);
  app.register(knowledgeFaqRoutes);

  return app;
}
