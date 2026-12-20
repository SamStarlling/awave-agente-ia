"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { InviteDialog } from "@/components/team/invite-dialog";
import { MembersList } from "@/components/team/members-list";
import { PendingInvitations } from "@/components/team/pending-invitations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { cancelInvitation, errorMessage, isAdmin, isExpired, loadTeam, ROLE_LABELS } from "@/lib/team";
import { useOrganization } from "@/providers/organization-provider";

export default function TeamPage() {
  const { currentOrg } = useOrganization();
  const orgId = currentOrg?.id;
  const [team, setTeam] = useState<Awaited<ReturnType<typeof loadTeam>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!orgId) return;
    try {
      setTeam(await loadTeam(createClient(), orgId));
      setError(null);
    } catch (err) {
      const message = `Não foi possível carregar a equipe: ${errorMessage(err)}`;
      setError(message);
      toast.error(message);
    }
  }, [orgId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCancel = async (id: string) => {
    if (!confirm("Cancelar este convite?")) return;
    try {
      await cancelInvitation(createClient(), id);
      toast.success("Convite cancelado.");
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await fetchData();
  };

  if (!orgId) return null;

  const canManage = isAdmin(team?.role ?? null);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Equipe</h1>
        {team && canManage && (
          <InviteDialog organizationId={orgId} pending={team.invitations} onInvited={fetchData} />
        )}
      </div>

      <PendingInvitations />

      {error && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          <Button variant="outline" onClick={fetchData}>Tentar de novo</Button>
        </div>
      )}
      {!team && !error && <p className="text-sm text-muted-foreground">Carregando...</p>}

      {team && (
        <Card>
          <CardHeader>
            <CardTitle>Membros ({team.members.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <MembersList
              members={team.members}
              currentUserId={team.userId}
              currentUserEmail={team.email}
              currentUserRole={team.role}
              onRefresh={fetchData}
            />
          </CardContent>
        </Card>
      )}

      {team && team.invitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Convites pendentes ({team.invitations.filter((i) => !isExpired(i)).length})</CardTitle>
            <CardDescription>
              Nenhum e-mail é enviado: avise a pessoa para entrar com o e-mail convidado e aceitar.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {team.invitations.map((invitation) => (
              <div key={invitation.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm">{invitation.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {isExpired(invitation) ? "Expirou em " : "Expira em "}
                    {new Date(invitation.expires_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{ROLE_LABELS[invitation.role]}</Badge>
                  {canManage && (
                    <Button variant="ghost" size="sm" onClick={() => handleCancel(invitation.id)}>
                      Cancelar
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
