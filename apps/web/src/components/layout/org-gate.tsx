"use client";

import { Fragment, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { pathAfterOrgChange } from "@/lib/org-change";
import { useOrganization } from "@/providers/organization-provider";

// Só mostra as páginas do painel quando há uma organização selecionada.
export function OrgGate({ children }: { children: React.ReactNode }) {
  const { currentOrg, loading, error, refetch } = useOrganization();
  const pathname = usePathname();
  const router = useRouter();
  const isOnboarding = pathname === "/onboarding";
  const needsOnboarding = !loading && !error && !currentOrg && !isOnboarding;
  const orgId = currentOrg?.id ?? null;
  const [renderedOrgId, setRenderedOrgId] = useState(orgId);
  const redirectTo = pathAfterOrgChange(renderedOrgId, orgId, pathname);

  useEffect(() => {
    // Só assume a nova organização depois de sair da rota de detalhe.
    if (redirectTo) router.replace(redirectTo);
    else setRenderedOrgId(orgId);
  }, [redirectTo, orgId, router]);

  useEffect(() => {
    if (needsOnboarding) router.replace("/onboarding");
  }, [needsOnboarding, router]);

  if (isOnboarding) return children;

  const loadError = error && (
    <div className="mb-4 space-y-3">
      <p role="alert" className="text-sm text-destructive">{error}</p>
      <Button variant="outline" onClick={() => refetch()} disabled={loading}>
        {loading ? "Carregando..." : "Tentar de novo"}
      </Button>
    </div>
  );

  if (currentOrg && !redirectTo) {
    // A chave recria a página ao trocar de organização, sem sobrar dado da anterior.
    return (
      <>
        {loadError}
        <Fragment key={currentOrg.id}>{children}</Fragment>
      </>
    );
  }
  if (loadError) return loadError;
  return <p className="text-sm text-muted-foreground">Carregando...</p>;
}
