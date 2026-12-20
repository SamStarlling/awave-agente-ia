"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft, Info, Send } from "lucide-react";
import { toast } from "sonner";
import type { Message } from "@awave-agente/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import {
  createDraftStore,
  createLatest,
  isNearBottom,
  mergeMessages,
  sendErrorMessage,
  STATUS_LABELS,
  syncMessages,
  type InboxConversation,
} from "@/lib/inbox";
import { useRealtime } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { MessageBubble } from "./message-bubble";
import { RealtimeWarning } from "./realtime-warning";
import { SidePanel } from "./side-panel";

// Só as mais recentes: o Supabase corta em 1000 linhas e cortaria justamente as novas.
const MESSAGE_LIMIT = 500;

const drafts = createDraftStore();

interface ChatPanelProps {
  conversationId: string;
  organizationId: string;
}

export function ChatPanel({ conversationId, organizationId }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  // undefined: carregando; null: não existe nesta organização.
  const [conversation, setConversation] = useState<InboxConversation | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const getDraft = () => drafts.get(conversationId);
  const { text: input, sending } = useSyncExternalStore(drafts.subscribe, getDraft, getDraft);
  const [messagesOffline, setMessagesOffline] = useState(false);
  const [conversationOffline, setConversationOffline] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const messagesRef = useRef<Message[]>([]);
  const deletedRef = useRef(new Set<string>());
  const [beginMessagesLoad] = useState(createLatest);
  const [beginConversationLoad] = useState(createLatest);

  const fetchMessages = useCallback(async () => {
    const isLatest = beginMessagesLoad();
    const knownBefore = new Set(messagesRef.current.map((m) => m.id));
    const { data, error } = await createClient()
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_LIMIT);
    if (!isLatest()) return;
    if (error) {
      // Id que não é uuid: a consulta da conversa já mostra "não encontrada".
      if (error.code !== "22P02") toast.error(`Erro ao carregar mensagens: ${error.message}`);
      return;
    }
    setMessages((prev) =>
      syncMessages(prev, data as Message[], knownBefore, deletedRef.current)
    );
  }, [conversationId, organizationId, beginMessagesLoad]);

  const fetchConversation = useCallback(async () => {
    const isLatest = beginConversationLoad();
    const { data, error } = await createClient()
      .from("conversations")
      .select("*, contacts(phone, name), agents(name)")
      .eq("id", conversationId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (!isLatest()) return;
    if (error && error.code !== "22P02") {
      setLoadError(true);
      toast.error(`Erro ao carregar a conversa: ${error.message}`);
      return;
    }
    setLoadError(false);
    setConversation(data as InboxConversation | null);
  }, [conversationId, organizationId, beginConversationLoad]);

  useEffect(() => {
    fetchMessages();
    fetchConversation();
  }, [fetchMessages, fetchConversation]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // A área de mensagens só existe depois que a conversa carrega.
  const ready = !!conversation;
  const lastMessageId = messages.at(-1)?.id;
  useEffect(() => {
    const el = scrollRef.current;
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [ready, lastMessageId, showDetails]);

  const addMessage = useCallback((message: Message) => {
    setMessages((prev) => mergeMessages(prev, [message]));
  }, []);

  useRealtime<Message>({
    table: "messages",
    filter: `conversation_id=eq.${conversationId}`,
    onInsert: addMessage,
    onUpdate: addMessage,
    onSubscribed: () => {
      setMessagesOffline(false);
      fetchMessages();
    },
    onError: () => setMessagesOffline(true),
  });

  // DELETE não aceita filtro e só traz o id: inscrição separada, e ids de outras conversas não fazem nada.
  useRealtime<Message>({
    table: "messages",
    event: "DELETE",
    onDelete: ({ id }) => {
      if (!id) return;
      deletedRef.current.add(id);
      setMessages((prev) => prev.filter((m) => m.id !== id));
    },
  });

  // Reflete mudanças feitas por outros, como o worker devolvendo o atendimento ao robô.
  useRealtime({
    table: "conversations",
    filter: `id=eq.${conversationId}`,
    onUpdate: fetchConversation,
    onSubscribed: () => {
      setConversationOffline(false);
      fetchConversation();
    },
    onError: () => setConversationOffline(true),
  });

  const handleSend = async () => {
    const content = input.trim();
    if (!content || drafts.get(conversationId).sending) return;
    const contact = conversation?.contacts?.name || conversation?.contacts?.phone || "o contato";
    drafts.set(conversationId, { sending: true });

    try {
      await apiFetch("/messages/send", {
        method: "POST",
        body: JSON.stringify({ conversation_id: conversationId, content }),
      });
      drafts.set(conversationId, { text: "" });
      atBottomRef.current = true;
    } catch (err) {
      toast.error(`Mensagem para ${contact} não enviada. ${sendErrorMessage(err)}`);
    }
    await fetchMessages();
    drafts.set(conversationId, { sending: false });
  };

  const backLink = (
    <Button asChild variant="ghost" size="icon" className="md:hidden">
      <Link href="/inbox" aria-label="Voltar para a lista">
        <ArrowLeft className="h-4 w-4" />
      </Link>
    </Button>
  );

  if (!conversation) {
    return (
      <div className="m-auto flex flex-col items-center gap-2 text-sm text-muted-foreground">
        {loadError ? (
          <>
            <p>Não foi possível carregar a conversa.</p>
            <Button variant="outline" onClick={fetchConversation}>Tentar de novo</Button>
          </>
        ) : (
          <p>{conversation === null ? "Conversa não encontrada." : "Carregando..."}</p>
        )}
        {backLink}
      </div>
    );
  }

  const instanceRemoved = !conversation.evolution_instance_id;

  return (
    <div className="flex h-full w-full min-w-0">
      <div className={cn("min-w-0 flex-1 flex-col lg:flex", showDetails ? "hidden" : "flex")}>
        <div className="flex items-center gap-2 border-b px-4 py-3">
          {backLink}
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {conversation.contacts?.name || conversation.contacts?.phone || "Contato"}
            </p>
            <p className="text-xs text-muted-foreground">{conversation.contacts?.phone}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Detalhes da conversa"
            onClick={() => setShowDetails(true)}
          >
            <Info className="h-4 w-4" />
          </Button>
        </div>

        {(messagesOffline || conversationOffline) && <RealtimeWarning />}

        <div
          ref={scrollRef}
          onScroll={(e) => {
            atBottomRef.current = isNearBottom(e.currentTarget);
          }}
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} />
          ))}
        </div>

        <div className="space-y-2 border-t p-4">
          {instanceRemoved ? (
            <p className="text-xs text-muted-foreground">
              A instância do WhatsApp desta conversa foi removida. Não é possível enviar mensagens.
            </p>
          ) : (
            !conversation.is_human_takeover && (
              <p className="text-xs text-muted-foreground">
                O agente continua respondendo. Assuma a conversa para pausá-lo.
              </p>
            )
          )}
          {!instanceRemoved && ["resolved", "closed"].includes(conversation.status) && (
            <p role="status" className="text-xs text-yellow-700 dark:text-yellow-500">
              Conversa com status “{STATUS_LABELS[conversation.status]}”: a mensagem será enviada,
              mas ela não é reaberta e a resposta do contato entra em outra conversa.
            </p>
          )}
          <div className="flex gap-2">
            <Input
              aria-label="Mensagem"
              value={input}
              onChange={(e) => drafts.set(conversationId, { text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Digite uma mensagem..."
              maxLength={10000}
              readOnly={sending}
              disabled={instanceRemoved}
            />
            <Button
              onClick={handleSend}
              disabled={sending || instanceRemoved || !input.trim()}
              size="icon"
              aria-label="Enviar"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <SidePanel
        conversation={conversation}
        onUpdate={fetchConversation}
        onClose={() => setShowDetails(false)}
        className={showDetails ? "block" : "hidden lg:block"}
      />
    </div>
  );
}
