import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";

interface UseRealtimeOptions<T> {
  table: string;
  filter?: string;
  event?: "INSERT" | "UPDATE" | "DELETE" | "*";
  onInsert?: (payload: T) => void;
  onUpdate?: (payload: T) => void;
  // DELETE só traz as colunas da chave (com RLS), e o `filter` não se aplica a ele.
  onDelete?: (payload: Partial<T>) => void;
  // Chamado quando a inscrição está ativa, inclusive ao reconectar: recarregar aqui
  // recupera o que mudou enquanto não havia conexão.
  onSubscribed?: () => void;
  // Falha na inscrição (o cliente continua tentando; onSubscribed avisa quando voltar).
  onError?: () => void;
  enabled?: boolean;
}

// Cada inscrição precisa de um canal próprio: o cliente reaproveita canais de mesmo nome.
let channelCount = 0;

export function useRealtime<T extends object>({
  table,
  filter,
  event = "*",
  onInsert,
  onUpdate,
  onDelete,
  onSubscribed,
  onError,
  enabled = true,
}: UseRealtimeOptions<T>) {
  // Os callbacks ficam numa ref para não refazer a inscrição a cada render.
  const handlers = useRef({ onInsert, onUpdate, onDelete, onSubscribed, onError });
  useEffect(() => {
    handlers.current = { onInsert, onUpdate, onDelete, onSubscribed, onError };
  });

  const waitForChanges = !!onSubscribed;

  useEffect(() => {
    if (!enabled) return;

    const supabase = createClient();
    const channel = supabase
      .channel(
        `realtime:${table}:${filter || "all"}:${++channelCount}`,
        // Sem isto, SUBSCRIBED pode chegar antes de o servidor começar a enviar as mudanças.
        waitForChanges ? { config: { postgres_changes_options: { wait: true } } } : undefined
      )
      .on<T>(
        "postgres_changes",
        { event: event as "*", schema: "public", table, ...(filter ? { filter } : {}) },
        (payload: RealtimePostgresChangesPayload<T>) => {
          if (payload.eventType === "INSERT") handlers.current.onInsert?.(payload.new);
          if (payload.eventType === "UPDATE") handlers.current.onUpdate?.(payload.new);
          if (payload.eventType === "DELETE") handlers.current.onDelete?.(payload.old);
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") handlers.current.onSubscribed?.();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") handlers.current.onError?.();
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [table, filter, event, enabled, waitForChanges]);
}
