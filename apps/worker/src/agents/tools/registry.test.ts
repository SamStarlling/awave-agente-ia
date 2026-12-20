import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildToolsForAgent } from "./registry";

const mocks = vi.hoisted(() => ({
  getFaqsByAgent: vi.fn(),
  searchKnowledgeChunks: vi.fn(),
  resolveApiKey: vi.fn(),
  generateEmbedding: vi.fn(),
}));
vi.mock("@awave-agente/database", () => ({ getAdminClient: () => ({}), ...mocks }));
vi.mock("../../lib/vault", () => ({ resolveApiKey: mocks.resolveApiKey }));
vi.mock("../../embeddings/embedder", () => ({ generateEmbedding: mocks.generateEmbedding }));

const build = (search_knowledge: boolean, search_faq: boolean) =>
  buildToolsForAgent({ organizationId: "org", agentId: "ag", toolsConfig: { search_knowledge, search_faq } });

const run = (tool: any, query: string) => tool.execute({ query }, {});

beforeEach(() => vi.resetAllMocks());

describe("registry de tools", () => {
  it("monta só as tools ligadas no agente", () => {
    expect(Object.keys(build(true, true))).toEqual(["searchKnowledge", "searchFaq"]);
    expect(Object.keys(build(false, true))).toEqual(["searchFaq"]);
    expect(Object.keys(build(false, false))).toEqual([]);
  });

  it("a busca na base usa a chave OpenAI, qualquer que seja o provedor do agente", async () => {
    mocks.resolveApiKey.mockResolvedValue("chave-openai");
    mocks.generateEmbedding.mockResolvedValue([1]);
    mocks.searchKnowledgeChunks.mockResolvedValue([{ content: "trecho", similarity: 0.5 }]);

    await expect(run(build(true, false).searchKnowledge, "preço")).resolves.toContain("trecho");

    expect(mocks.resolveApiKey).toHaveBeenCalledWith("org", "openai");
    expect(mocks.generateEmbedding).toHaveBeenCalledWith("preço", "chave-openai");
    expect(mocks.searchKnowledgeChunks).toHaveBeenCalledWith({}, "org", "ag", [1], 5);
  });

  it("falha de uma tool vira resposta neutra, sem vazar ids ao modelo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.resolveApiKey.mockRejectedValue(new Error('No API key in organization "org"'));
    mocks.getFaqsByAgent.mockRejectedValue({ message: "agent ag: permission denied" });
    const tools = build(true, true);

    await expect(run(tools.searchKnowledge, "x")).resolves.toBe("Knowledge base is unavailable; do not guess.");
    await expect(run(tools.searchFaq, "x")).resolves.toBe("FAQ database is unavailable; do not guess.");
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("a busca de FAQ ignora acentos e pontuação e não devolve FAQ sem relação", async () => {
    mocks.getFaqsByAgent.mockResolvedValue([{ question: "Qual o horário?", answer: "Das 9h às 18h" }]);
    const { searchFaq } = build(false, true);

    await expect(run(searchFaq, "horario?")).resolves.toContain("Das 9h às 18h");
    await expect(run(searchFaq, "entrega grátis")).resolves.toBe("No matching FAQs found for this query.");
    await expect(run(searchFaq, "??")).resolves.toBe("No matching FAQs found for this query.");
  });
});
