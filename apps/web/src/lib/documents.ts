import { ALLOWED_DOCUMENT_TYPES, MAX_DOCUMENT_SIZE_BYTES } from "@awave-agente/shared";
import { apiFetch } from "@/lib/api";

export const DOCUMENT_ACCEPT = ALLOWED_DOCUMENT_TYPES.map((type) => `.${type}`).join(",");

// Evita enviar um arquivo que a API vai recusar.
export function documentProblem(file: { name: string; size: number }) {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (!(ALLOWED_DOCUMENT_TYPES as readonly string[]).includes(ext ?? "")) {
    return `Tipo não aceito. Use: ${ALLOWED_DOCUMENT_TYPES.join(", ")}.`;
  }
  if (file.size === 0) return "O arquivo está vazio.";
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return `Arquivo grande demais (máximo ${MAX_DOCUMENT_SIZE_BYTES / 1024 / 1024} MB).`;
  }
  return null;
}

export function uploadDocument(orgId: string, agentId: string, file: File) {
  const body = new FormData();
  // A API só lê os campos que chegam antes do arquivo.
  body.append("title", file.name.slice(0, 200));
  body.append("file", file);
  return apiFetch(`/organizations/${orgId}/agents/${agentId}/documents`, { method: "POST", body });
}

export function deleteDocument(documentId: string) {
  return apiFetch(`/documents/${documentId}`, { method: "DELETE" });
}
