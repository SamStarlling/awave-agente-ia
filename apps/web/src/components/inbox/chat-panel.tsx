"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Info, Send } from "lucide-react";
import { toast } from "sonner";
import type { Message } from "@awave-agente/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { createLatest, mergeMessages, type InboxConversation } from "@/lib/inbox";
import { useRealtime } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { MessageBubble } from "./message-bubble";
import { SidePanel } from "./side-panel";

// Só as mais recentes: o Supabase corta em 1000 linhas e cortaria justamente as novas.
const MESSAGE_LIMIT = 500;

interface ChatPanelProps {
  conversationId: string;
  organizationId: string;
}

export function ChatPanel({ conversationId, organizationId }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  // undefined: carregando; null: não existe nesta organização.
  const [conversation, setConversation] = useState<InboxConversation | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [beginConversationLoad] = useState(createLatest);

  // `replace` descarta da tela o que foi apagado no banco (envio que falhou).
  const fetchMessages = useCallback(
    async (replace = false) => {
      const { data, error } = await createClient()
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: false })
        .limit(MESSAGE_LIMIT);
      if (error) {
        // Id que não é uuid: a consulta da conversa já mostra "não encontrada".
        if (error.code !== "22P02") toast.error(`Erro ao carregar mensagens: ${error.message}`);
        return;
      }
      setMessages((prev) => mergeMessages(replace ? [] : prev, data as Message[]));
    },
    [conversationId, organizationId]
  );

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

  const lastMessageId = messages.at(-1)?.id;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "nearest" });
  }, [lastMessageId, showDetails]);

  const addMessage = useCallback((message: Message) => {
    setMessages((prev) => mergeMessages(prev, [message]));
  }, []);

  useRealtime<Message>({
    table: "messages",
    filter: `conversation_id=eq.${conversationId}`,
    onInsert: addMessage,
    onUpdate: addMessage,
    onSubscribed: () => fetchMessages(),
  });

  // Reflete mudanças feitas por outros, como o worker devolvendo o atendimento ao robô.
  useRealtime({
    table: "conversations",
    filter: `id=eq.${conversationId}`,
    onUpdate: fetchConversation,
    onSubscribed: fetchConversation,
  });

  const handleSend = async () => {
    const content = input.trim();
    if (!content || sending) return;
    setSending(true);

    try {
      await apiFetch("/messages/send", {
        method: "POST",
        body: JSON.stringify({ conversation_id: conversationId, content }),
      });
      setInput("");
      await fetchMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar");
      await fetchMessages(true);
    } finally {
      setSending(false);
    }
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

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} />
          ))}
          <div ref={bottomRef} />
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
          <div className="flex gap-2">
            <Input
              aria-label="Mensagem"
              value={input}
              onChange={(e) => setInput(e.target.value)}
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
