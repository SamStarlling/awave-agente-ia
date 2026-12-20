"use client";

import { useRef, useState } from "react";
import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { DocumentStatus, KnowledgeDocument } from "@awave-agente/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { errorText } from "@/lib/agents";
import { DOCUMENT_ACCEPT, deleteDocument, documentProblem, uploadDocument } from "@/lib/documents";

interface DocumentUploadProps {
  orgId: string;
  agentId: string;
  documents: KnowledgeDocument[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
}

const STATUS = {
  ready: { label: "Pronto", variant: "default" },
  processing: { label: "Processando", variant: "secondary" },
  error: { label: "Erro", variant: "destructive" },
} as const satisfies Record<DocumentStatus, unknown>;

export function DocumentUpload({ orgId, agentId, documents, canManage, onRefresh }: DocumentUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Permite escolher o mesmo arquivo de novo.
    e.target.value = "";
    if (!file) return;
    const problem = documentProblem(file);
    if (problem) {
      toast.error(problem);
      return;
    }

    setUploading(true);
    try {
      await uploadDocument(orgId, agentId, file);
      toast.success("Documento enviado");
    } catch (err) {
      toast.error(errorText(err));
    }
    // Mesmo com falha o registro pode ter sido criado, com status de erro.
    await onRefresh();
    setUploading(false);
  };

  const handleDelete = async (docId: string) => {
    if (!confirm("Excluir documento?")) return;
    setDeletingId(docId);
    try {
      await deleteDocument(docId);
    } catch (err) {
      toast.error(errorText(err));
    }
    await onRefresh();
    setDeletingId(null);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Documentos</CardTitle>
        {canManage && (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept={DOCUMENT_ACCEPT}
              onChange={handleUpload}
              className="hidden"
            />
            <Button onClick={() => fileInputRef.current?.click()} disabled={uploading} size="sm">
              {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Enviar arquivo
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum documento enviado</p>
        ) : (
          <div className="space-y-2">
            {documents.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{doc.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {doc.file_type.toUpperCase()} - {doc.chunk_count} trechos
                    </p>
                    {doc.status === "error" && doc.error_message && (
                      <p className="text-xs text-destructive">{doc.error_message}</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={STATUS[doc.status].variant}>{STATUS[doc.status].label}</Badge>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Excluir ${doc.title}`}
                      disabled={deletingId === doc.id}
                      onClick={() => handleDelete(doc.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
