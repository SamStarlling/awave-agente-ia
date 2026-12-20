import type { ToolSet } from "ai";
import type { ToolsConfig } from "@awave-agente/shared";
import { createSearchKnowledgeTool } from "./search-knowledge";
import { createSearchFaqTool } from "./search-faq";

interface RegistryParams {
  organizationId: string;
  agentId: string;
  toolsConfig: ToolsConfig;
}

export function buildToolsForAgent(params: RegistryParams) {
  const { organizationId, agentId, toolsConfig } = params;
  const tools: ToolSet = {};

  if (toolsConfig.search_knowledge) {
    tools.searchKnowledge = createSearchKnowledgeTool(organizationId, agentId);
  }

  if (toolsConfig.search_faq) {
    tools.searchFaq = createSearchFaqTool(organizationId, agentId);
  }

  return tools;
}
