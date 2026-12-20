import { tool } from "ai";
import { z } from "zod";
import { getAdminClient, searchKnowledgeChunks } from "@awave-agente/database";
import { generateEmbedding } from "../../embeddings/embedder";
import { resolveApiKey } from "../../lib/vault";

export function createSearchKnowledgeTool(organizationId: string, agentId: string) {
  return tool({
    description: "Search the knowledge base for relevant information about a topic. Use this to find answers from uploaded documents.",
    inputSchema: z.object({
      query: z.string().describe("The search query to find relevant information"),
    }),
    execute: async ({ query }) => {
      try {
        // Embeddings são sempre OpenAI, qualquer que seja o provedor do agente.
        const apiKey = await resolveApiKey(organizationId, "openai");
        const embedding = await generateEmbedding(query, apiKey);

        // Search in pgvector
        const db = getAdminClient();
        const results = await searchKnowledgeChunks(db, organizationId, agentId, embedding, 5);

        if (results.length === 0) {
          return "No relevant information found in the knowledge base.";
        }

        return results
          .map((r, i) => `[${i + 1}] (relevance: ${(r.similarity * 100).toFixed(1)}%)\n${r.content}`)
          .join("\n\n---\n\n");
      } catch (error) {
        // O detalhe fica no servidor: o modelo não pode ver ids nem repassá-los ao contato.
        console.error(`searchKnowledge failed for agent ${agentId}:`, (error as Error).message);
        return "Knowledge base is unavailable; do not guess.";
      }
    },
  });
}
