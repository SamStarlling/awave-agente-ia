import { z } from "zod";

export const toolsConfigSchema = z.object({
  search_knowledge: z.boolean().default(true),
  search_faq: z.boolean().default(true),
});

const agentFields = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500),
  system_prompt: z.string().min(1).max(10000),
  model: z.string().min(1),
  provider: z.enum(["openai", "anthropic", "google"]),
  temperature: z.number().min(0).max(2),
  max_tokens: z.number().int().min(1).max(16384),
  tools_config: toolsConfigSchema,
});

export const createAgentSchema = agentFields.extend({
  description: agentFields.shape.description.default(""),
  temperature: agentFields.shape.temperature.default(0.7),
  max_tokens: agentFields.shape.max_tokens.default(1024),
  tools_config: agentFields.shape.tools_config.default({ search_knowledge: true, search_faq: true }),
});

// Sem valores padrão: no Zod 4 eles entrariam numa edição parcial e apagariam a configuração salva.
export const updateAgentSchema = agentFields.partial();
