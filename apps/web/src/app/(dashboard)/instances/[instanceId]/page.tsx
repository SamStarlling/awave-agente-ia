"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { useOrganization } from "@/providers/organization-provider";
import { QrCodeDialog } from "@/components/instances/qrcode-dialog";
import { InstanceStatus } from "@/components/instances/instance-status";
import { useMemberRole } from "@/components/instances/use-member-role";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Trash2, LogOut } from "lucide-react";
import type { Agent, EvolutionInstance } from "@awave-agente/shared";

function message(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

export default function InstanceDetailPage() {
  const { instanceId } = useParams<{ instanceId: string }>();
  const router = useRouter();
  const { currentOrg } = useOrganization();
  const orgId = currentOrg?.id;
  const role = useMemberRole(orgId);
  const canManage = role === "owner" || role === "admin";
  const [instance, setInstance] = useState<EvolutionInstance | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Descarta a resposta de uma consulta de status mais antiga que a última ação.
  const statusRequest = useRef(0);

  useEffect(() => {
    if (!orgId) return;
    let active = true;
    const fetchData = async () => {
      const supabase = createClient();
      const { data: inst, error } = await supabase
        .from("evolution_instances")
        .select("*")
        .eq("id", instanceId)
        .eq("organization_id", orgId)
        .maybeSingle();
      // 22P02: o id da URL não é um UUID, ou seja, não existe.
      if (error && error.code !== "22P02") throw error;

      if (inst) {
        const { data: agentList, error: agentsError } = await supabase
          .from("agents")
          .select("*")
          .eq("organization_id", orgId)
          .order("name");
        if (agentsError) throw agentsError;
        if (active) setAgents((agentList as Agent[]) ?? []);
      }
      if (active) setInstance(inst as EvolutionInstance | null);
    };
    fetchData()
      .catch((err) => {
        console.error("Erro ao carregar instância", err);
        if (!active) return;
        setLoadError(true);
        toast.error("Não foi possível carregar a instância.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [instanceId, orgId]);

  const refreshStatus = useCallback(async () => {
    const request = ++statusRequest.current;
    setRefreshing(true);
    try {
      const data: EvolutionInstance = await apiFetch(`/instances/${instanceId}/status`);
      if (request !== statusRequest.current) return;
      setInstance((prev) => prev && { ...prev, status: data.status, phone_number: data.phone_number });
    } catch (err) {
      if (request === statusRequest.current) {
        toast.error(message(err, "Erro ao consultar o status"), { id: "instance-status" });
      }
    } finally {
      if (request === statusRequest.current) setRefreshing(false);
    }
  }, [instanceId]);

  // O status salvo no banco pode estar velho: consulta a Evolution ao abrir.
  const loadedId = instance?.id;
  useEffect(() => {
    if (loadedId) refreshStatus();
  }, [loadedId, refreshStatus]);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(message(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const handleAssignAgent = (value: string) =>
    run(async () => {
      const updated: EvolutionInstance = await apiFetch(`/instances/${instanceId}`, {
        method: "PATCH",
        body: JSON.stringify({ active_agent_id: value === "none" ? null : value }),
      });
      setInstance((prev) => prev && { ...prev, active_agent_id: updated.active_agent_id });
      toast.success("Agente atualizado");
    }, "Erro ao vincular o agente");

  const handleLogout = () => {
    if (!confirm("Desconectar instância?")) return;
    run(async () => {
      await apiFetch(`/instances/${instanceId}/logout`, { method: "POST" });
      statusRequest.current++;
      setRefreshing(false);
      setInstance((prev) => prev && { ...prev, status: "disconnected" });
      toast.success("Instância desconectada");
    }, "Erro ao desconectar");
  };

  const handleDelete = () => {
    if (!confirm("Excluir instância permanentemente?")) return;
    run(async () => {
      await apiFetch(`/instances/${instanceId}`, { method: "DELETE" });
      toast.success("Instância excluída");
      router.push("/instances");
    }, "Erro ao excluir");
  };

  if (loading) return <p className="text-sm text-muted-foreground">Carregando...</p>;
  if (!instance) {
    return (
      <div className="space-y-3">
        <p>{loadError ? "Não foi possível carregar a instância." : "Instância não encontrada"}</p>
        <Button asChild variant="outline">
          <Link href="/instances">Voltar</Link>
        </Button>
      </div>
    );
  }

  // Inativos só aparecem se já estiverem vinculados.
  const options = agents.filter((a) => a.is_active || a.id === instance.active_agent_id);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Button asChild variant="ghost" size="icon">
          <Link href="/instances" aria-label="Voltar">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="text-2xl font-bold break-all">{instance.instance_name}</h1>
        <InstanceStatus status={instance.status} refreshing={refreshing} onRefresh={refreshStatus} />
      </div>

      <Card>
        <CardHeader><CardTitle>Conexão</CardTitle></CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Telefone</p>
              <p className="text-sm text-muted-foreground">{instance.phone_number || "Não informado"}</p>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                {instance.status === "connected" ? (
                  <Button variant="outline" onClick={handleLogout} disabled={busy}>
                    <LogOut className="mr-2 h-4 w-4" />
                    Desconectar
                  </Button>
                ) : (
                  <QrCodeDialog instanceId={instanceId} onConnected={refreshStatus} />
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Agente Vinculado</CardTitle></CardHeader>
        <CardContent>
          <Select
            value={instance.active_agent_id || "none"}
            onValueChange={handleAssignAgent}
            disabled={!canManage || busy}
          >
            <SelectTrigger aria-label="Agente vinculado">
              <SelectValue placeholder="Selecionar agente" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nenhum agente</SelectItem>
              {options.map((agent) => (
                <SelectItem key={agent.id} value={agent.id}>
                  {agent.name}{!agent.is_active && " (inativo)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-2 text-xs text-muted-foreground">
            O agente vinculado atenderá as mensagens recebidas nesta instância
          </p>
        </CardContent>
      </Card>

      {role === "owner" && (
        <div className="flex justify-end">
          <Button variant="destructive" onClick={handleDelete} disabled={busy}>
            <Trash2 className="mr-2 h-4 w-4" />
            Excluir Instância
          </Button>
        </div>
      )}
    </div>
  );
}
