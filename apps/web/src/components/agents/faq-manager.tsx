"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { KnowledgeFaq } from "@awave-agente/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createFaq, deleteFaq, errorText, updateFaq } from "@/lib/agents";
import { createClient } from "@/lib/supabase/client";

interface FaqManagerProps {
  orgId: string;
  agentId: string;
  faqs: KnowledgeFaq[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
}

// id null = FAQ nova.
type Draft = { id: string | null; question: string; answer: string };

export function FaqManager({ orgId, agentId, faqs, canManage, onRefresh }: FaqManagerProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  // Devolve false na falha, para o formulário não perder o que foi digitado.
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    let ok = true;
    try {
      await action();
    } catch (err) {
      ok = false;
      toast.error(errorText(err));
    }
    await onRefresh();
    setBusy(false);
    return ok;
  };

  const question = draft?.question.trim();
  const answer = draft?.answer.trim();

  const handleSave = async () => {
    if (!draft || !question || !answer) return;
    const ok = await run(() =>
      draft.id
        ? updateFaq(createClient(), orgId, draft.id, { question, answer })
        : createFaq(createClient(), { organization_id: orgId, agent_id: agentId, question, answer })
    );
    if (ok) setDraft(null);
  };

  const handleDelete = async (faqId: string) => {
    if (!confirm("Excluir FAQ?")) return;
    const ok = await run(() => deleteFaq(createClient(), orgId, faqId));
    if (ok && draft?.id === faqId) setDraft(null);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>FAQs</CardTitle>
        {canManage && (
          <Button size="sm" onClick={() => setDraft({ id: null, question: "", answer: "" })}>
            <Plus className="mr-2 h-4 w-4" />
            Adicionar FAQ
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {draft && (
          <div className="space-y-3 rounded-md border p-4">
            <Input
              placeholder="Pergunta"
              aria-label="Pergunta"
              maxLength={1000}
              value={draft.question}
              onChange={(e) => setDraft({ ...draft, question: e.target.value })}
            />
            <Textarea
              placeholder="Resposta"
              aria-label="Resposta"
              maxLength={5000}
              value={draft.answer}
              onChange={(e) => setDraft({ ...draft, answer: e.target.value })}
              rows={3}
            />
            <div className="flex gap-2">
              <Button onClick={handleSave} disabled={busy || !question || !answer} size="sm">
                {busy ? "Salvando..." : "Salvar"}
              </Button>
              <Button variant="ghost" onClick={() => setDraft(null)} size="sm">
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {faqs.length === 0 ? (
          !draft && <p className="text-sm text-muted-foreground">Nenhuma FAQ cadastrada</p>
        ) : (
          <div className="space-y-2">
            {faqs.map((faq) => (
              <div key={faq.id} className="flex items-start justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0 flex-1 break-words">
                  <p className="text-sm font-medium">{faq.question}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{faq.answer}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    aria-label="FAQ ativa"
                    checked={faq.is_active}
                    disabled={!canManage || busy}
                    onCheckedChange={(v) => run(() => updateFaq(createClient(), orgId, faq.id, { is_active: v }))}
                  />
                  {canManage && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Editar FAQ"
                        onClick={() => setDraft({ id: faq.id, question: faq.question, answer: faq.answer })}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Excluir FAQ"
                        disabled={busy}
                        onClick={() => handleDelete(faq.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
