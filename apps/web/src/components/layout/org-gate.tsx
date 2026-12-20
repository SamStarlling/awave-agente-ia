"use client";

import { Fragment, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/providers/organization-provider";

// Só mostra as páginas do painel quando há uma organização selecionada.
export function OrgGate({ children }: { children: React.ReactNode }) {
  const { currentOrg, loading, error, refetch } = useOrganization();
  const pathname = usePathname();
  const router = useRouter();
  const isOnboarding = pathname === "/onboarding";
  const needsOnboarding = !loading && !error && !currentOrg && !isOnboarding;

  useEffect(() => {
    if (needsOnboarding) router.replace("/onboarding");
  }, [needsOnboarding, router]);

  if (isOnboarding) return children;
  // A chave recria a página ao trocar de organização, sem sobrar dado da anterior.
  if (currentOrg) return <Fragment key={currentOrg.id}>{children}</Fragment>;
  if (error) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" onClick={() => refetch()}>Tentar de novo</Button>
      </div>
    );
  }
  return <p className="text-sm text-muted-foreground">Carregando...</p>;
}
