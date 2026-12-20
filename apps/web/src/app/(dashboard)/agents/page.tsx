"use client";

import { useCallback } from "react";
import Link from "next/link";
import { Bot, Plus } from "lucide-react";
import { AgentCard } from "@/components/agents/agent-card";
import { LoadError } from "@/components/agents/load-error";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/hooks/use-load";
import { canManageAgents, listAgents } from "@/lib/agents";
import { createClient } from "@/lib/supabase/client";
import { useOrganization } from "@/providers/organization-provider";

export default function AgentsPage() {
  const { currentOrg } = useOrganization();
  const orgId = currentOrg!.id;

  const load = useCallback(async () => {
    const client = createClient();
    const [agents, canManage] = await Promise.all([
      listAgents(client, orgId),
      canManageAgents(client, orgId),
    ]);
    return { agents, canManage };
  }, [orgId]);
  const { data, error, loading, reload } = useLoad(load);

  if (loading) return <div>Carregando...</div>;
  if (!data) return <LoadError message={error ?? "Erro inesperado"} onRetry={reload} />;

  const newButton = (label: string, className?: string) =>
    data.canManage && (
      <Button asChild className={className}>
        <Link href="/agents/new">
          <Plus className="mr-2 h-4 w-4" />
          {label}
        </Link>
      </Button>
    );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Agentes</h1>
        {newButton("Novo Agente")}
      </div>

      {data.agents.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center">
          <Bot className="mx-auto h-12 w-12 text-muted-foreground" />
          <h3 className="mt-4 text-lg font-semibold">Nenhum agente</h3>
          <p className="text-muted-foreground">
            {data.canManage
              ? "Crie seu primeiro agente para começar"
              : "Um dono ou administrador da organização pode criar agentes"}
          </p>
          {newButton("Criar Agente", "mt-4")}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.agents.map((agent) => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
        </div>
      )}
    </div>
  );
}
