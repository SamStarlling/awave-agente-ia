"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Save } from "lucide-react";
import { toast } from "sonner";
import { setOrganizationSecret } from "@awave-agente/database";
import { LLM_PROVIDERS } from "@awave-agente/shared";
import type { LLMProvider, MemberRole } from "@awave-agente/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loadConfiguredProviders, removeOrganizationSecret, updateOrganizationName } from "@/lib/settings";
import { createClient } from "@/lib/supabase/client";
import { errorMessage, getMyRole, isAdmin } from "@/lib/team";
import { useOrganization } from "@/providers/organization-provider";

const PROVIDERS: Record<LLMProvider, { name: string; placeholder: string }> = {
  openai: { name: "OpenAI", placeholder: "sk-..." },
  anthropic: { name: "Anthropic", placeholder: "sk-ant-..." },
  google: { name: "Google AI", placeholder: "AI..." },
};

export default function SettingsPage() {
  const { currentOrg, refetch } = useOrganization();
  const orgId = currentOrg?.id;
  const [name, setName] = useState(currentOrg?.name ?? "");
  const [savingName, setSavingName] = useState(false);
  const [role, setRole] = useState<MemberRole | null>(null);
  const [roleLoaded, setRoleLoaded] = useState(false);
  const [apiKeys, setApiKeys] = useState<Partial<Record<LLMProvider, string>>>({});
  const [configured, setConfigured] = useState<LLMProvider[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showKeys, setShowKeys] = useState<Partial<Record<LLMProvider, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const canManage = isAdmin(role);

  useEffect(() => {
    setName(currentOrg?.name ?? "");
  }, [currentOrg?.name]);

  const fetchData = useCallback(async () => {
    if (!orgId) return;
    try {
      const client = createClient();
      const myRole = await getMyRole(client, orgId);
      setRole(myRole);
      setRoleLoaded(true);
      // O banco só deixa dono e admin verem quais provedores têm chave.
      if (isAdmin(myRole)) setConfigured(await loadConfiguredProviders(client, orgId));
      setLoadError(null);
    } catch (err) {
      const message = `Não foi possível carregar as configurações: ${errorMessage(err)}`;
      setLoadError(message);
      toast.error(message);
    }
  }, [orgId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (!currentOrg) return null;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    try {
      await updateOrganizationName(createClient(), currentOrg.id, name);
      toast.success("Nome atualizado.");
      await refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingName(false);
    }
  };

  const runKeyAction = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (err) {
      toast.error(errorMessage(err));
    }
    await fetchData();
    setBusy(false);
  };

  const handleSaveKey = (e: React.FormEvent, provider: LLMProvider) => {
    e.preventDefault();
    const key = apiKeys[provider]?.trim();
    if (!key) return;
    runKeyAction(async () => {
      await setOrganizationSecret(createClient(), currentOrg.id, provider, key);
      // Só limpa o campo se gravou, para não perder o que foi digitado.
      setApiKeys((prev) => ({ ...prev, [provider]: "" }));
    }, `Chave da ${PROVIDERS[provider].name} salva.`);
  };

  const handleRemoveKey = (provider: LLMProvider) => {
    if (!confirm("Remover esta chave?")) return;
    runKeyAction(
      () => removeOrganizationSecret(createClient(), currentOrg.id, provider),
      `Chave da ${PROVIDERS[provider].name} removida.`
    );
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Configurações</h1>

      {loadError && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" onClick={fetchData}>Tentar de novo</Button>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Organização</CardTitle>
          {roleLoaded && !canManage && (
            <CardDescription>Somente o dono e os admins podem alterar as configurações.</CardDescription>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSaveName} className="space-y-2">
            <Label htmlFor="org-name">Nome</Label>
            <div className="flex gap-2">
              <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canManage} />
              {canManage && (
                <Button type="submit" disabled={savingName || !name.trim() || name.trim() === currentOrg.name}>
                  <Save className="mr-2 h-4 w-4" />
                  {savingName ? "Salvando..." : "Salvar"}
                </Button>
              )}
            </div>
          </form>

          <div className="space-y-2">
            <Label htmlFor="org-slug">Slug</Label>
            <Input id="org-slug" value={currentOrg.slug} disabled />
          </div>

          <div className="space-y-2">
            <Label>Plano</Label>
            <div>
              <Badge>{currentOrg.plan}</Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {canManage && configured && !loadError && (
        <Card>
          <CardHeader>
            <CardTitle>Chaves de API dos provedores de IA</CardTitle>
            <CardDescription>
              Sem uma chave própria, é usada a chave global da plataforma, se houver. A chave salva não é
              exibida novamente, e a troca ou remoção pode levar até 5 minutos para valer.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {LLM_PROVIDERS.map((provider) => (
              <form key={provider} onSubmit={(e) => handleSaveKey(e, provider)} className="space-y-2">
                <div className="flex items-center gap-2">
                  <Label htmlFor={`key-${provider}`}>{PROVIDERS[provider].name}</Label>
                  {configured.includes(provider) && <Badge variant="secondary">Chave salva</Badge>}
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Input
                      id={`key-${provider}`}
                      type={showKeys[provider] ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-8"
                      value={apiKeys[provider] ?? ""}
                      onChange={(e) => setApiKeys((prev) => ({ ...prev, [provider]: e.target.value }))}
                      placeholder={
                        configured.includes(provider)
                          ? "Digite outra para substituir"
                          : PROVIDERS[provider].placeholder
                      }
                    />
                    <button
                      type="button"
                      aria-label={showKeys[provider] ? "Ocultar chave" : "Mostrar chave"}
                      onClick={() => setShowKeys((prev) => ({ ...prev, [provider]: !prev[provider] }))}
                      className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
                    >
                      {showKeys[provider] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <Button type="submit" variant="outline" disabled={busy || !apiKeys[provider]?.trim()}>
                    Salvar
                  </Button>
                  {configured.includes(provider) && (
                    <Button type="button" variant="ghost" disabled={busy} onClick={() => handleRemoveKey(provider)}>
                      Remover
                    </Button>
                  )}
                </div>
              </form>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
