"use client";

import { useState } from "react";
import { Bot, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { memberLabel, takeoverPatch, updateConversation, type Member } from "@/lib/inbox";
import { createClient } from "@/lib/supabase/client";

interface TakeoverBarProps {
  conversationId: string;
  isHumanTakeover: boolean;
  assignedTo: string | null;
  members: Member[];
  currentUserId: string | null;
  onUpdate: () => Promise<void>;
}

export function TakeoverBar({
  conversationId,
  isHumanTakeover,
  assignedTo,
  members,
  currentUserId,
  onUpdate,
}: TakeoverBarProps) {
  const [saving, setSaving] = useState(false);

  const save = async (patch: Parameters<typeof updateConversation>[2]) => {
    setSaving(true);
    try {
      await updateConversation(createClient(), conversationId, patch);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    }
    await onUpdate();
    setSaving(false);
  };

  // Quem foi removido da organização continua aparecendo como responsável.
  const options = members.map((m) => m.user_id);
  if (assignedTo && !options.includes(assignedTo)) options.push(assignedTo);

  return (
    <div className="space-y-2">
      <Button
        variant={isHumanTakeover ? "default" : "outline"}
        size="sm"
        className="w-full"
        disabled={saving || !currentUserId}
        onClick={() => save(takeoverPatch(!isHumanTakeover, currentUserId!))}
      >
        {isHumanTakeover ? (
          <>
            <Bot className="mr-2 h-4 w-4" />
            Devolver ao Agente
          </>
        ) : (
          <>
            <UserCheck className="mr-2 h-4 w-4" />
            Assumir Conversa
          </>
        )}
      </Button>

      <Select
        value={assignedTo ?? "none"}
        onValueChange={(userId) => save({ assigned_to: userId === "none" ? null : userId })}
        disabled={saving}
      >
        <SelectTrigger className="w-full" aria-label="Responsável">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Sem responsável</SelectItem>
          {options.map((userId) => (
            <SelectItem key={userId} value={userId}>
              {memberLabel(userId, members, currentUserId)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
