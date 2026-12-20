"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OrganizationInvitation } from "@awave-agente/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { acceptInvitation, errorMessage, loadMyInvitations, ROLE_LABELS } from "@/lib/team";
import { useOrganization } from "@/providers/organization-provider";

// Convites recebidos pelo usuário logado. O banco não deixa quem ainda não é membro
// ler o nome da organização, por isso ele não aparece.
export function PendingInvitations() {
  const { currentOrg, setCurrentOrg, refetch } = useOrganization();
  const router = useRouter();
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setInvitations(await loadMyInvitations(createClient()));
    } catch (err) {
      toast.error(`Não foi possível buscar seus convites: ${errorMessage(err)}`);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAccept = async (id: string) => {
    setAcceptingId(id);
    try {
      await acceptInvitation(createClient(), id);
      // Fixa a organização atual, para a lista nova não trocar a seleção sozinha.
      if (currentOrg) setCurrentOrg(currentOrg);
      await refetch();
      if (currentOrg) {
        toast.success("Convite aceito. Troque de organização no menu lateral.");
        await load();
      } else {
        toast.success("Convite aceito.");
        router.push("/inbox");
      }
    } catch (err) {
      toast.error(errorMessage(err));
      await load();
    } finally {
      setAcceptingId(null);
    }
  };

  if (invitations.length === 0) return null;

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Convites para você</CardTitle>
        <CardDescription>Aceite para entrar na organização que convidou seu e-mail.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {invitations.map((invitation) => (
          <div key={invitation.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
            <div>
              <p className="text-sm">Convite como {ROLE_LABELS[invitation.role]}</p>
              <p className="text-xs text-muted-foreground">
                Enviado em {new Date(invitation.created_at).toLocaleDateString("pt-BR")}, expira em{" "}
                {new Date(invitation.expires_at).toLocaleDateString("pt-BR")}
              </p>
            </div>
            <Button size="sm" onClick={() => handleAccept(invitation.id)} disabled={acceptingId !== null}>
              {acceptingId === invitation.id ? "Aceitando..." : "Aceitar"}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
