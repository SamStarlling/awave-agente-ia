import { getAdminClient } from "@awave-agente/database";
import { createDocument, getAgentById, updateDocument } from "@awave-agente/database";
import { getProcessDocumentQueue, withRedisTimeout } from "@awave-agente/queue";
import { MAX_DOCUMENT_SIZE_BYTES, ALLOWED_DOCUMENT_TYPES, ALLOWED_DOCUMENT_MIME_TYPES } from "@awave-agente/shared";
import type { DocumentFileType } from "@awave-agente/shared";

interface UploadDocumentParams {
  organizationId: string;
  agentId: string;
  title: string;
  fileName: string;
  fileBuffer: Buffer;
  fileType: DocumentFileType;
}

// Erro de entrada do usuário: o tratador de erros do app devolve o statusCode e a mensagem.
export function badRequest(message: string) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function agentNotFound() {
  return Object.assign(new Error("Agent not found"), { statusCode: 404 });
}

// O Storage recusa acentos, espaços e outros símbolos na chave ("Invalid key").
export function sanitizeFileName(fileName: string) {
  return fileName
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .slice(-100);
}

export async function uploadDocument(params: UploadDocumentParams) {
  const { organizationId, agentId, title, fileName, fileBuffer, fileType } = params;

  // Validate file type
  if (!ALLOWED_DOCUMENT_TYPES.includes(fileType as any)) {
    throw badRequest(`Invalid file type: ${fileType}. Allowed: ${ALLOWED_DOCUMENT_TYPES.join(", ")}`);
  }

  // Validate file size
  if (fileBuffer.length > MAX_DOCUMENT_SIZE_BYTES) {
    throw badRequest(`File too large. Max size: ${MAX_DOCUMENT_SIZE_BYTES / 1024 / 1024}MB`);
  }

  if (fileBuffer.length === 0) {
    throw badRequest("File is empty");
  }

  // Os ids entram no caminho do Storage: "../" gravaria na pasta de outra empresa.
  if (!UUID.test(organizationId) || !UUID.test(agentId)) throw agentNotFound();

  const db = getAdminClient();

  const agent = await getAgentById(db, agentId);
  if (agent.organization_id !== organizationId) throw agentNotFound();

  // Upload to Supabase Storage
  const storagePath = `${organizationId}/${agentId}/${Date.now()}-${sanitizeFileName(fileName)}`;
  const { error: storageError } = await db.storage
    .from("knowledge-documents")
    .upload(storagePath, fileBuffer, {
      contentType: ALLOWED_DOCUMENT_MIME_TYPES[fileType],
      upsert: false,
    });

  if (storageError) throw storageError;

  // Create document record
  let document;
  try {
    document = await createDocument(db, {
      organization_id: organizationId,
      agent_id: agentId,
      title,
      file_name: fileName,
      file_url: storagePath, // bucket privado: guarda o caminho, e o worker baixa com service_role
      file_type: fileType,
      file_size_bytes: fileBuffer.length,
      status: "processing",
    });
  } catch (error) {
    // Ex.: agente apagado durante o upload. Não deixa o arquivo órfão no Storage.
    await db.storage.from("knowledge-documents").remove([storagePath]);
    throw error;
  }

  // Enqueue processing job
  try {
    const queue = getProcessDocumentQueue();
    await withRedisTimeout(
      queue.add("process-document", {
        documentId: document.id,
        organizationId,
        agentId,
      })
    );
  } catch (error) {
    // Sem o job o documento ficaria em "processing" para sempre.
    await updateDocument(db, document.id, {
      status: "error",
      error_message: "Could not queue the document for processing. Delete it and upload again.",
    });
    throw error;
  }

  return document;
}
