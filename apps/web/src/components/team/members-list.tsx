"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { MemberRole, OrganizationMember } from "@awave-agente/shared";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { errorMessage, isAdmin, removeMember, ROLE_LABELS, updateMemberRole, type InviteRole } from "@/lib/team";

interface MembersListProps {
  members: OrganizationMember[];
  currentUserId: string;
  currentUserEmail: string;
  currentUserRole: MemberRole | null;
  onRefresh: () => Promise<void>;
}

export function MembersList({
  members,
  currentUserId,
  currentUserEmail,
  currentUserRole,
  onRefresh,
}: MembersListProps) {
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await onRefresh();
    setBusy(false);
  };

  return (
    <div className="space-y-2">
      {members.map((member) => {
        const isCurrentUser = member.user_id === currentUserId;
        const isOwner = member.role === "owner";
        // A tabela de membros não traz nome nem e-mail.
        const label = isCurrentUser ? `${currentUserEmail} (você)` : `Membro ${member.user_id.slice(0, 8)}`;

        return (
          <div key={member.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar>
                <AvatarFallback>
                  {(isCurrentUser ? currentUserEmail : member.user_id).slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">
                  Desde {new Date(member.created_at).toLocaleDateString("pt-BR")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isAdmin(currentUserRole) && !isOwner && !isCurrentUser ? (
                <>
                  <Select
                    value={member.role}
                    disabled={busy}
                    onValueChange={(role) =>
                      run(() => updateMemberRole(createClient(), member.id, role as InviteRole), "Função alterada.")
                    }
                  >
                    <SelectTrigger size="sm" className="w-28" aria-label={`Função de ${label}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">{ROLE_LABELS.admin}</SelectItem>
                      <SelectItem value="agent">{ROLE_LABELS.agent}</SelectItem>
                    </SelectContent>
                  </Select>
                  {currentUserRole === "owner" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={busy}
                      aria-label={`Remover ${label}`}
                      onClick={() => {
                        if (confirm("Remover este membro?")) {
                          run(() => removeMember(createClient(), member.id), "Membro removido.");
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </>
              ) : (
                <Badge variant={isOwner ? "default" : "secondary"}>{ROLE_LABELS[member.role]}</Badge>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
