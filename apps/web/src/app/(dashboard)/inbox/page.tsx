"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { ChatPanel } from "@/components/inbox/chat-panel";
import { ConversationList } from "@/components/inbox/conversation-list";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createLatest, filterConversations, STATUS_LABELS, type InboxConversation } from "@/lib/inbox";
import { useRealtime } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useOrganization } from "@/providers/organization-provider";

export default function InboxPage() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}

function Inbox() {
  const { currentOrg } = useOrganization();
  const orgId = currentOrg?.id;
  const router = useRouter();
  const selectedId = useSearchParams().get("id");
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [beginLoad] = useState(createLatest);

  const fetchConversations = useCallback(async () => {
    if (!orgId) return;
    const isLatest = beginLoad();

    let query = createClient()
      .from("conversations")
      .select("*, contacts(phone, name), agents(name)")
      .eq("organization_id", orgId)
      .order("last_message_at", { ascending: false });

    if (statusFilter !== "all") {
      query = query.eq("status", statusFilter);
    }

    const { data, error } = await query;
    if (!isLatest()) return;
    // Numa falha, a lista que já estava na tela é mantida.
    if (error) toast.error(`Erro ao carregar conversas: ${error.message}`, { id: "inbox-list" });
    else setConversations(data as InboxConversation[]);
    setLoading(false);
  }, [orgId, statusFilter, beginLoad]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useRealtime({
    table: "conversations",
    filter: `organization_id=eq.${orgId}`,
    onInsert: fetchConversations,
    onUpdate: fetchConversations,
    onSubscribed: fetchConversations,
    enabled: !!orgId,
  });

  if (!currentOrg) return null;

  const filtered = filterConversations(conversations, search);

  return (
    <div className="-m-4 flex h-[calc(100%+2rem)] md:-m-6 md:h-[calc(100%+3rem)]">
      {/* No celular aparece a lista ou a conversa, nunca as duas. */}
      <div className={cn("w-full flex-col border-r md:flex md:w-80", selectedId ? "hidden" : "flex")}>
        <div className="space-y-2 border-b p-3">
          <div className="relative">
            <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Buscar por nome ou telefone"
              placeholder="Buscar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full" aria-label="Filtrar status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <p className="p-4 text-sm text-muted-foreground">Carregando...</p>
          ) : filtered.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Nenhuma conversa encontrada.</p>
          ) : (
            <ConversationList
              conversations={filtered}
              selectedId={selectedId}
              onSelect={(id) => router.push(`/inbox?id=${id}`)}
            />
          )}
        </div>
      </div>

      <div className={cn("min-w-0 flex-1 md:flex", selectedId ? "flex" : "hidden")}>
        {selectedId ? (
          // A chave zera o rascunho e as mensagens ao trocar de conversa.
          <ChatPanel key={selectedId} conversationId={selectedId} organizationId={currentOrg.id} />
        ) : (
          <p className="m-auto text-sm text-muted-foreground">Selecione uma conversa</p>
        )}
      </div>
    </div>
  );
}
