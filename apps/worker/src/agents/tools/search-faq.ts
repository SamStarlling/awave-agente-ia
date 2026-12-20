import { tool } from "ai";
import { z } from "zod";
import { getAdminClient, getFaqsByAgent } from "@awave-agente/database";

// Sem acentos e sem pontuação, para "horário?" casar com "horario".
function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function createSearchFaqTool(organizationId: string, agentId: string) {
  return tool({
    description: "Search the FAQ database for common questions and answers. Use this when the user asks a question that might have a standard answer.",
    inputSchema: z.object({
      query: z.string().describe("The question to search for in the FAQ database"),
    }),
    execute: async ({ query }) => {
      try {
        const db = getAdminClient();
        const faqs = await getFaqsByAgent(db, organizationId, agentId);

        if (faqs.length === 0) {
          return "No FAQs configured for this agent.";
        }

        // Simple keyword matching
        const queryWords = normalize(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);

        const scored = faqs.map((faq) => {
          const faqText = normalize(`${faq.question} ${faq.answer}`);
          const matchCount = queryWords.filter((word) => faqText.includes(word)).length;
          return { faq, score: matchCount / (queryWords.length || 1) };
        });

        const relevant = scored
          .filter((s) => s.score > 0.3)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);

        if (relevant.length === 0) {
          return "No matching FAQs found for this query.";
        }

        return relevant
          .map((r, i) => `[FAQ ${i + 1}]\nQ: ${r.faq.question}\nA: ${r.faq.answer}`)
          .join("\n\n---\n\n");
      } catch (error) {
        console.error(`searchFaq failed for agent ${agentId}:`, (error as Error).message);
        return "FAQ database is unavailable; do not guess.";
      }
    },
  });
}
