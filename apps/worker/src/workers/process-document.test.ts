import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { processDocument } from "./process-document";

const mocks = vi.hoisted(() => ({
  getDocumentById: vi.fn(),
  updateDocument: vi.fn(),
  replaceChunks: vi.fn(),
  download: vi.fn(),
  generateEmbeddings: vi.fn(),
}));
vi.mock("@awave-agente/database", () => ({
  getAdminClient: () => ({ storage: { from: () => ({ download: mocks.download }) } }),
  ...mocks,
}));
vi.mock("@awave-agente/queue", () => ({ getRedisConnection: () => ({}) }));
vi.mock("../lib/vault", () => ({ resolveApiKey: async () => "k" }));
vi.mock("../embeddings/embedder", () => ({ generateEmbeddings: mocks.generateEmbeddings }));

const job = { documentId: "d", organizationId: "o", agentId: "a" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.updateDocument.mockResolvedValue({});
  mocks.replaceChunks.mockResolvedValue(undefined);
  mocks.getDocumentById.mockResolvedValue({ organization_id: "o", file_url: "o/d.txt", file_type: "txt" });
  mocks.download.mockResolvedValue({ data: new Blob(["texto do documento"]), error: null });
  mocks.generateEmbeddings.mockResolvedValue([[1]]);
});

describe("processDocument", () => {
  it("grava os trechos e marca o documento como pronto", async () => {
    await processDocument(job);

    expect(mocks.replaceChunks.mock.calls[0][2]).toMatchObject([
      { document_id: "d", organization_id: "o", content: "texto do documento", embedding: [1], chunk_index: 0 },
    ]);
    expect(mocks.updateDocument).toHaveBeenCalledWith(expect.anything(), "d", {
      status: "ready",
      chunk_count: 1,
      error_message: null,
    });
  });

  it("guarda a mensagem de um erro do Supabase e repassa o erro", async () => {
    mocks.replaceChunks.mockRejectedValue({ message: "timeout no banco" });

    await expect(processDocument(job)).rejects.toMatchObject({ message: "timeout no banco" });

    expect(mocks.updateDocument).toHaveBeenCalledWith(expect.anything(), "d", {
      status: "error",
      error_message: "timeout no banco",
    });
  });

  const fixture = (name: string, file_type: string) => {
    mocks.getDocumentById.mockResolvedValue({ organization_id: "o", file_url: `o/${name}`, file_type });
    const bytes = readFileSync(new URL(`../documents/fixtures/${name}`, import.meta.url));
    mocks.download.mockResolvedValue({ data: new Blob([bytes]), error: null });
  };

  it.each([
    ["texto.pdf", "pdf", "Horario de atendimento das 9h as 18h"],
    ["texto.docx", "docx", "Política de devolução em 7 dias"],
  ])("extrai o texto de %s", async (name, type, text) => {
    fixture(name, type);

    await processDocument(job);

    expect(mocks.generateEmbeddings).toHaveBeenCalledWith([text], "k");
  });

  it("documento sem texto continua como erro", async () => {
    fixture("sem-texto.pdf", "pdf");

    await processDocument(job);

    expect(mocks.updateDocument).toHaveBeenCalledWith(expect.anything(), "d", {
      status: "error",
      error_message: "No text content extracted from document",
    });
    expect(mocks.generateEmbeddings).not.toHaveBeenCalled();
  });

  it("aborta, sem gravar nada, se o documento é de outra empresa", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getDocumentById.mockResolvedValue({ organization_id: "outra", file_url: "x", file_type: "txt" });

    await processDocument(job);

    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.updateDocument).not.toHaveBeenCalled();
    expect(mocks.replaceChunks).not.toHaveBeenCalled();
  });

  it("apaga os trechos parciais quando a gravação falha no meio", async () => {
    mocks.replaceChunks.mockRejectedValueOnce({ message: "lote 2 falhou" });

    await expect(processDocument(job)).rejects.toMatchObject({ message: "lote 2 falhou" });

    expect(mocks.replaceChunks).toHaveBeenLastCalledWith(expect.anything(), "d", []);
  });
});
