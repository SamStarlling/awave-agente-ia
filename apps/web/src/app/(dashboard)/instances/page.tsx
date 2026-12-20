"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useOrganization } from "@/providers/organization-provider";
import { apiFetch } from "@/lib/api";
import { instanceNameError } from "@/lib/instances";
import { InstanceCard, type InstanceListItem } from "@/components/instances/instance-card";
import { useMemberRole } from "@/components/instances/use-member-role";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Radio } from "lucide-react";

export default function InstancesPage() {
  const { currentOrg } = useOrganization();
  const orgId = currentOrg?.id;
  const role = useMemberRole(orgId);
  const canManage = role === "owner" || role === "admin";
  // null = ainda não carregou.
  const [instances, setInstances] = useState<InstanceListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const nameError = newName ? instanceNameError(newName) : null;

  const fetchInstances = useCallback(async () => {
    if (!orgId) return;
    setFailed(false);
    try {
      setInstances((await apiFetch(`/organizations/${orgId}/instances`)) ?? []);
    } catch (err) {
      setFailed(true);
      toast.error(err instanceof Error ? err.message : "Erro ao carregar instâncias");
    }
  }, [orgId]);

  useEffect(() => {
    fetchInstances();
  }, [fetchInstances]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!orgId || creating || instanceNameError(newName)) return;
    setCreating(true);
    try {
      await apiFetch(`/organizations/${orgId}/instances`, {
        method: "POST",
        body: JSON.stringify({ instance_name: newName }),
      });
      toast.success("Instância criada");
      setNewName("");
      setDialogOpen(false);
      await fetchInstances();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao criar instância";
      toast.error(message === "Instance name already in use" ? "Esse nome já está em uso" : message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Instâncias WhatsApp</h1>
        {canManage && (
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Nova Instância
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Criar Instância</DialogTitle>
              </DialogHeader>
              <form className="space-y-4" onSubmit={handleCreate}>
                <Input
                  aria-label="Nome da instância"
                  aria-invalid={!!nameError}
                  placeholder="Nome da instância"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                {nameError && <p className="text-xs text-destructive">{nameError}</p>}
                <Button type="submit" disabled={creating || !newName || !!nameError} className="w-full">
                  {creating ? "Criando..." : "Criar"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {failed ? (
        <Button variant="outline" onClick={fetchInstances}>Tentar de novo</Button>
      ) : !instances ? (
        <p className="text-sm text-muted-foreground">Carregando...</p>
      ) : instances.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center">
          <Radio className="mx-auto h-12 w-12 text-muted-foreground" />
          <h3 className="mt-4 text-lg font-semibold">Nenhuma instância</h3>
          <p className="text-muted-foreground">
            {canManage ? "Conecte seu WhatsApp criando uma instância" : "Peça a um administrador para criar uma instância"}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {instances.map((instance) => (
            <InstanceCard key={instance.id} instance={instance} />
          ))}
        </div>
      )}
    </div>
  );
}
