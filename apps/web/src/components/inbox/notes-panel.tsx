"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import type { ConversationNote } from "@awave-agente/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { memberLabel, type Member } from "@/lib/inbox";
import { createClient } from "@/lib/supabase/client";

interface NotesPanelProps {
  conversationId: string;
  organizationId: string;
  members: Member[];
  currentUserId: string | null;
}

export function NotesPanel({
  conversationId,
  organizationId,
  members,
  currentUserId,
}: NotesPanelProps) {
  const [notes, setNotes] = useState<ConversationNote[]>([]);
  const [newNote, setNewNote] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchNotes = useCallback(async () => {
    const { data, error } = await createClient()
      .from("conversation_notes")
      .select("*")
      .eq("conversation_id", conversationId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false });
    if (error) toast.error(`Erro ao carregar notas: ${error.message}`);
    else setNotes(data as ConversationNote[]);
  }, [conversationId, organizationId]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  const handleAdd = async () => {
    if (!newNote.trim() || !currentUserId) return;
    setSaving(true);

    const { error } = await createClient().from("conversation_notes").insert({
      conversation_id: conversationId,
      organization_id: organizationId,
      user_id: currentUserId,
      content: newNote.trim(),
    });

    // Numa falha, o texto continua no campo.
    if (error) toast.error(`Erro ao salvar a nota: ${error.message}`);
    else {
      setNewNote("");
      await fetchNotes();
    }
    setSaving(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Textarea
          aria-label="Nova nota"
          value={newNote}
          onChange={(e) => setNewNote(e.target.value)}
          placeholder="Nota interna..."
          rows={2}
          maxLength={5000}
          readOnly={saving}
          className="text-xs"
        />
        <Button
          size="icon"
          aria-label="Salvar nota"
          onClick={handleAdd}
          disabled={saving || !currentUserId || !newNote.trim()}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <div className="space-y-2">
        {notes.map((note) => (
          <div key={note.id} className="rounded-md bg-yellow-50 p-2 text-xs dark:bg-yellow-900/20">
            <p className="whitespace-pre-wrap break-words">{note.content}</p>
            <p className="mt-1 text-muted-foreground">
              {memberLabel(note.user_id, members, currentUserId)} ·{" "}
              {new Date(note.created_at).toLocaleString("pt-BR")}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
