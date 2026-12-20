"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { addTag, MAX_TAG_LENGTH, updateConversation } from "@/lib/inbox";
import { createClient } from "@/lib/supabase/client";

interface TagsInputProps {
  conversationId: string;
  tags: string[];
  onUpdate: () => Promise<void>;
}

export function TagsInput({ conversationId, tags, onUpdate }: TagsInputProps) {
  const [input, setInput] = useState("");
  // Uma gravação por vez: a lista é enviada inteira e só muda depois do onUpdate.
  const [saving, setSaving] = useState(false);
  // O que já foi gravado vale mesmo que o recarregamento da conversa falhe.
  const [saved, setSaved] = useState(tags);
  useEffect(() => setSaved(tags), [tags]);

  const save = async (next: () => string[] | null) => {
    if (saving) return false;
    try {
      const newTags = next();
      if (!newTags) return false;
      setSaving(true);
      await updateConversation(createClient(), conversationId, { tags: newTags });
      setSaved(newTags);
      await onUpdate();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar a tag");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async () => {
    if (await save(() => addTag(saved, input))) setInput("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {saved.map((tag) => (
          <Badge key={tag} variant="secondary" className="max-w-full gap-1">
            <span className="truncate">{tag}</span>
            <button
              type="button"
              aria-label={`Remover tag ${tag}`}
              disabled={saving}
              onClick={() => save(() => saved.filter((t) => t !== tag))}
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
      </div>
      <Input
        aria-label="Nova tag"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) handleAdd();
        }}
        placeholder="Adicionar tag..."
        maxLength={MAX_TAG_LENGTH}
        readOnly={saving}
        className="h-8 text-xs"
      />
    </div>
  );
}
