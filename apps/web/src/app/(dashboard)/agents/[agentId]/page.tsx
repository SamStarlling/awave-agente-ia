"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AgentForm } from "@/components/agents/agent-form";
import { LoadError } from "@/components/agents/load-error";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/hooks/use-load";
import {
  canManageAgents,
  deleteAgent,
  errorText,
  getAgent,
  toFormValues,
  updateAgent,
  type AgentFormValues,
} from "@/lib/agents";
import { createClient } from "@/lib/supabase/client";
import { useOrganization } from "@/providers/organization-provider";

export default function EditAgentPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const router = useRouter();
  const { currentOrg } = useOrganization();
  const orgId = currentOrg!.id;
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    const client = createClient();
    const [agent, canManage] = await Promise.all([
      getAgent(client, orgId, agentId),
      canManageAgents(client, orgId),
    ]);
    return { agent, canManage };
  }, [orgId, agentId]);
  const { data, error, loading, reload } = useLoad(load);

  const handleSubmit = async (values: AgentFormValues) => {
    try {
      await updateAgent(createClient(), orgId, agentId, values);
    } catch (err) {
      toast.error(errorText(err));
      return;
    }
    toast.success("Agente salvo");
    router.push("/agents");
  };

  const handleDelete = async () => {
    if (!confirm("Excluir este agente? Os documentos e as FAQs dele também serão excluídos.")) return;
    setDeleting(true);
    try {
      await deleteAgent(createClient(), orgId, agentId);
    } catch (err) {
      toast.error(errorText(err));
      setDeleting(false);
      return;
    }
    toast.success("Agente excluído");
    router.push("/agents");
  };

  if (loading) return <div>Carregando...</div>;
  if (!data) return <LoadError message={error ?? "Erro inesperado"} onRetry={reload} />;
  const { agent, canManage } = data;
  if (!agent) return <div>Agente não encontrado</div>;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{agent.name}</h1>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href={`/agents/${agentId}/knowledge`}>Base de Conhecimento</Link>
          </Button>
          {canManage && (
            <Button
              variant="destructive"
              size="icon"
              aria-label="Excluir agente"
              onClick={handleDelete}
              disabled={deleting}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <AgentForm
        key={agent.id}
        defaultValues={toFormValues(agent)}
        onSubmit={handleSubmit}
        submitLabel="Salvar Alterações"
        readOnly={!canManage}
      />
    </div>
  );
}
