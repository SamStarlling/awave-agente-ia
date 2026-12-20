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
  enabled = true,
}: UseRealtimeOptions<T>) {
  // Os callbacks ficam numa ref para não refazer a inscrição a cada render.
  const handlers = useRef({ onInsert, onUpdate, onDelete });
  useEffect(() => {
    handlers.current = { onInsert, onUpdate, onDelete };
  });

  useEffect(() => {
    if (!enabled) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`realtime:${table}:${filter || "all"}:${++channelCount}`)
      .on<T>(
        "postgres_changes",
        { event: event as "*", schema: "public", table, ...(filter ? { filter } : {}) },
        (payload: RealtimePostgresChangesPayload<T>) => {
          if (payload.eventType === "INSERT") handlers.current.onInsert?.(payload.new);
          if (payload.eventType === "UPDATE") handlers.current.onUpdate?.(payload.new);
          if (payload.eventType === "DELETE") handlers.current.onDelete?.(payload.old);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [table, filter, event, enabled]);
}
