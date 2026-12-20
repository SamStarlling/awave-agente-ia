"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import type { ConversationStatus } from "@awave-agente/shared";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { STATUS_LABELS, updateConversation, type InboxConversation, type Member } from "@/lib/inbox";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { NotesPanel } from "./notes-panel";
import { TagsInput } from "./tags-input";
import { TakeoverBar } from "./takeover-bar";

interface SidePanelProps {
  conversation: InboxConversation;
  onUpdate: () => Promise<void>;
  onClose: () => void;
  className?: string;
}

export function SidePanel({ conversation, onUpdate, onClose, className }: SidePanelProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const organizationId = conversation.organization_id;

  useEffect(() => {
    const load = async () => {
      const supabase = createClient();
      const [auth, result] = await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from("organization_members")
          .select("user_id, role")
          .eq("organization_id", organizationId),
      ]);
      const error = auth.error ?? result.error;
      if (error) toast.error(`Erro ao carregar a equipe: ${error.message}`);
      setCurrentUserId(auth.data.user?.id ?? null);
      setMembers((result.data ?? []) as Member[]);
    };
    load();
  }, [organizationId]);

  const handleStatusChange = async (status: string) => {
    try {
      await updateConversation(createClient(), conversation.id, {
        status: status as ConversationStatus,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao mudar o status");
    }
    await onUpdate();
  };

  return (
    <aside className={cn("w-full shrink-0 space-y-4 overflow-y-auto border-l p-4 lg:w-72", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Contato</h3>
          <p className="truncate text-sm">{conversation.contacts?.name || "Sem nome"}</p>
          <p className="text-xs text-muted-foreground">{conversation.contacts?.phone}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Fechar detalhes"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <Separator />

      <div>
        <h3 className="mb-2 text-sm font-semibold">Status</h3>
        <Select value={conversation.status} onValueChange={handleStatusChange}>
          <SelectTrigger className="w-full" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Separator />

      <div>
        <h3 className="mb-2 text-sm font-semibold">Atendimento</h3>
        <TakeoverBar
          conversationId={conversation.id}
          isHumanTakeover={conversation.is_human_takeover}
          assignedTo={conversation.assigned_to}
          members={members}
          currentUserId={currentUserId}
          onUpdate={onUpdate}
        />
      </div>

      <Separator />

      <div>
        <h3 className="mb-2 text-sm font-semibold">Tags</h3>
        <TagsInput conversationId={conversation.id} tags={conversation.tags} onUpdate={onUpdate} />
      </div>

      <Separator />

      <div>
        <h3 className="mb-2 text-sm font-semibold">Notas Internas</h3>
        <NotesPanel
          conversationId={conversation.id}
          organizationId={organizationId}
          members={members}
          currentUserId={currentUserId}
        />
      </div>
    </aside>
  );
}
