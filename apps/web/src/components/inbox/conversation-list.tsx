"use client";

import { User } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatListTime, STATUS_COLORS, STATUS_LABELS, type InboxConversation } from "@/lib/inbox";
import { cn } from "@/lib/utils";

interface ConversationListProps {
  conversations: InboxConversation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function ConversationList({ conversations, selectedId, onSelect }: ConversationListProps) {
  return (
    <div className="flex flex-col">
      {conversations.map((conv) => (
        <button
          key={conv.id}
          type="button"
          onClick={() => onSelect(conv.id)}
          aria-current={selectedId === conv.id}
          className={cn(
            "flex items-center gap-3 border-b px-4 py-3 text-left transition-colors hover:bg-accent/50",
            selectedId === conv.id && "bg-accent"
          )}
        >
          <Avatar size="lg">
            <AvatarFallback>
              {conv.contacts?.name?.[0]?.toUpperCase() || <User className="h-4 w-4" />}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-medium">
                {conv.contacts?.name || conv.contacts?.phone || "Contato"}
              </p>
              <span className="text-xs text-muted-foreground">
                {formatListTime(conv.last_message_at)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                title={STATUS_LABELS[conv.status]}
                className={cn("h-2 w-2 shrink-0 rounded-full", STATUS_COLORS[conv.status])}
              />
              <span className="truncate text-xs text-muted-foreground">
                {conv.agents?.name ?? "Agente removido"}
              </span>
              {conv.is_human_takeover && (
                <Badge variant="outline" className="h-4 px-1 text-[10px]">Humano</Badge>
              )}
            </div>
            {conv.tags.length > 0 && (
              <p className="truncate text-[10px] text-muted-foreground">{conv.tags.join(" · ")}</p>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}
