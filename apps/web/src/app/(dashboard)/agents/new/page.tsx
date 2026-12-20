"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AgentForm } from "@/components/agents/agent-form";
import { LoadError } from "@/components/agents/load-error";
import { useLoad } from "@/hooks/use-load";
import { canManageAgents, createAgent, errorText, toFormValues, type AgentFormValues } from "@/lib/agents";
import { createClient } from "@/lib/supabase/client";
import { useOrganization } from "@/providers/organization-provider";

export default function NewAgentPage() {
  const router = useRouter();
  const { currentOrg } = useOrganization();
  const orgId = currentOrg!.id;

  const load = useCallback(() => canManageAgents(createClient(), orgId), [orgId]);
  const { data: canManage, error, loading, reload } = useLoad(load);

  const handleSubmit = async (values: AgentFormValues) => {
    try {
      await createAgent(createClient(), orgId, values);
    } catch (err) {
      toast.error(errorText(err));
      return;
    }
    toast.success("Agente criado");
    router.push("/agents");
  };

  if (loading) return <div>Carregando...</div>;
  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!canManage) return <p>Só o dono ou um administrador pode criar agentes.</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Novo Agente</h1>
      <AgentForm defaultValues={toFormValues()} onSubmit={handleSubmit} submitLabel="Criar Agente" />
    </div>
  );
}
