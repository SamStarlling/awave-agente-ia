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
  mocks.getDocumentById.mockResolvedValue({ file_url: "o/d.txt", file_type: "txt" });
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

  it("recusa PDF em vez de indexar o binário como texto", async () => {
    mocks.getDocumentById.mockResolvedValue({ file_url: "o/d.pdf", file_type: "pdf" });

    await expect(processDocument(job)).rejects.toThrow("not supported");

    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.generateEmbeddings).not.toHaveBeenCalled();
  });
});
