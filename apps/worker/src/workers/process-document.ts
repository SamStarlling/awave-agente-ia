import { Worker } from "bullmq";
import { QUEUE_NAMES, type KnowledgeDocument } from "@awave-agente/shared";
import type { ProcessDocumentJobData } from "@awave-agente/queue";
import { getRedisConnection } from "@awave-agente/queue";
import { getAdminClient, getDocumentById, updateDocument, replaceChunks } from "@awave-agente/database";
import { resolveApiKey } from "../lib/vault";
import { chunkText } from "../embeddings/chunker";
import { generateEmbeddings } from "../embeddings/embedder";

const TEXT_TYPES = ["txt", "md", "csv"];

// O bucket é privado: file_url guarda o caminho do arquivo, baixado com service_role.
async function extractText({ file_url, file_type }: KnowledgeDocument): Promise<string> {
  // PDF e DOCX são binários: lidos como texto, virariam lixo na base de conhecimento.
  if (!TEXT_TYPES.includes(file_type)) {
    throw new Error(`Text extraction for .${file_type} files is not supported yet`);
  }

  const { data, error } = await getAdminClient().storage.from("knowledge-documents").download(file_url);
  if (error) throw error;

  return data.text();
}

export async function processDocument({ documentId, organizationId }: ProcessDocumentJobData) {
  const db = getAdminClient();

  try {
    const document = await getDocumentById(db, documentId);
    const text = await extractText(document);

    if (!text.trim()) {
      await updateDocument(db, documentId, {
        status: "error",
        error_message: "No text content extracted from document",
      });
      return;
    }

    const chunks = chunkText(text);

    // Resolve API key for embeddings (always uses OpenAI for embeddings)
    const apiKey = await resolveApiKey(organizationId, "openai");

    const embeddings = await generateEmbeddings(
      chunks.map((c) => c.content),
      apiKey
    );

    await replaceChunks(
      db,
      documentId,
      chunks.map((chunk, i) => ({
        document_id: documentId,
        organization_id: organizationId,
        content: chunk.content,
        metadata: chunk.metadata,
        embedding: embeddings[i],
        chunk_index: chunk.metadata.chunk_index,
      }))
    );

    await updateDocument(db, documentId, {
      status: "ready",
      chunk_count: chunks.length,
      error_message: null, // limpa o erro de uma tentativa anterior
    });

    console.log(`Processed document ${documentId}: ${chunks.length} chunks`);
  } catch (error) {
    // Erros do Supabase são objetos com `message`, não instâncias de Error.
    const message = (error as { message?: string })?.message || "Unknown error";
    // Se o documento sumiu, a gravação falha; o erro original é o que importa.
    await updateDocument(db, documentId, { status: "error", error_message: message }).catch(() => {});
    throw error;
  }
}

export function startProcessDocumentWorker() {
  const worker = new Worker<ProcessDocumentJobData>(
    QUEUE_NAMES.PROCESS_DOCUMENT,
    (job) => processDocument(job.data),
    {
      connection: getRedisConnection(),
      concurrency: 3,
    }
  );

  worker.on("failed", (job, err) => {
    console.error(`Document job ${job?.id} failed:`, err.message);
  });
  worker.on("error", (err) => console.error("Process-document worker error:", err.message));

  console.log("Process-document worker started");
  return worker;
}
