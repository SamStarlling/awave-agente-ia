"use client";

import { useCallback, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { KnowledgeDocument, KnowledgeFaq } from "@awave-agente/shared";
import { DocumentUpload } from "@/components/agents/document-upload";
import { FaqManager } from "@/components/agents/faq-manager";
import { LoadError } from "@/components/agents/load-error";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/hooks/use-load";
import { canManageAgents, getAgent, listKnowledge } from "@/lib/agents";
import { createClient } from "@/lib/supabase/client";
import { useOrganization } from "@/providers/organization-provider";

const POLL_MS = 3000;

export default function KnowledgePage() {
  const { agentId } = useParams<{ agentId: string }>();
  const { currentOrg } = useOrganization();
  const orgId = currentOrg!.id;

  const load = useCallback(async () => {
    const client = createClient();
    const [agent, canManage] = await Promise.all([
      getAgent(client, orgId, agentId),
      canManageAgents(client, orgId),
    ]);
    if (!agent) return null;
    const [documents, faqs] = await Promise.all([
      listKnowledge<KnowledgeDocument>(client, "knowledge_documents", orgId, agentId),
      listKnowledge<KnowledgeFaq>(client, "knowledge_faqs", orgId, agentId),
    ]);
    return { agent, canManage, documents, faqs };
  }, [orgId, agentId]);
  const { data, error, loading, reload } = useLoad(load);

  // O worker muda o status no banco: recarrega enquanto houver documento em processamento.
  const processing = !!data?.documents.some((doc) => doc.status === "processing");
  useEffect(() => {
    if (!processing) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    // Só agenda a próxima depois da resposta: em rede lenta os pedidos não se atropelam.
    const tick = async () => {
      await reload();
      if (!cancelled) timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [processing, reload]);

  if (loading) return <div>Carregando...</div>;
  if (data === null) return <div>Agente não encontrado</div>;
  if (!data) return <LoadError message={error ?? "Erro inesperado"} onRetry={reload} />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-4">
        <Button asChild variant="ghost" size="icon">
          <Link href={`/agents/${agentId}`} aria-label="Voltar ao agente">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="text-2xl font-bold">Base de Conhecimento: {data.agent.name}</h1>
      </div>

      {error && <LoadError message={error} onRetry={reload} />}
      <DocumentUpload
        orgId={orgId}
        agentId={agentId}
        documents={data.documents}
        canManage={data.canManage}
        onRefresh={reload}
      />
      <FaqManager
        orgId={orgId}
        agentId={agentId}
        faqs={data.faqs}
        canManage={data.canManage}
        onRefresh={reload}
      />
    </div>
  );
}
