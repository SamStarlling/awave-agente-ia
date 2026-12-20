"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PendingInvitations } from "@/components/team/pending-invitations";
import { createOrganization } from "@awave-agente/database";
import { createClient } from "@/lib/supabase/client";
import { slugify } from "@/lib/slug";
import { useOrganization } from "@/providers/organization-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function OnboardingPage() {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { refetch } = useOrganization();

  const slug = slugify(name);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // A função do banco cria a empresa e torna o usuário logado o dono
      const org = await createOrganization(createClient(), { name: name.trim(), slug });
      localStorage.setItem("currentOrgId", org.id);
      await refetch();
      router.push("/inbox");
    } catch (err) {
      // 23505: slug repetido. O erro do Supabase não é necessariamente um Error.
      const { code, message } = err as { code?: string; message?: string };
      setError(
        code === "23505"
          ? "Já existe uma organização com esse nome. Escolha outro."
          : message || "Erro ao criar organização"
      );
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-6">
      <PendingInvitations />
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Criar organização</CardTitle>
          <CardDescription>Configure sua primeira organização para começar</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nome da organização</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Minha Empresa"
                required
              />
              {slug && (
                <p className="text-xs text-muted-foreground">Slug: {slug}</p>
              )}
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading || !slug}>
              {loading ? "Criando..." : "Criar organização"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
