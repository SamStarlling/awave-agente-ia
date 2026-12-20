"use client";

import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { loadOrganizations } from "@/lib/organizations";
import type { Organization } from "@awave-agente/shared";

interface OrganizationContextType {
  organizations: Organization[];
  currentOrg: Organization | null;
  setCurrentOrg: (org: Organization) => void;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

const OrganizationContext = createContext<OrganizationContextType>({
  organizations: [],
  currentOrg: null,
  setCurrentOrg: () => {},
  loading: true,
  error: null,
  refetch: async () => {},
});

const STORAGE_KEY = "currentOrgId";

export function OrganizationProvider({ children }: { children: React.ReactNode }) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [currentOrg, setCurrentOrgState] = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    try {
      const orgs = await loadOrganizations(createClient());
      const savedOrgId = localStorage.getItem(STORAGE_KEY);
      setOrganizations(orgs);
      setCurrentOrgState(orgs.find((o) => o.id === savedOrgId) ?? orgs[0] ?? null);
      setError(null);
    } catch (err) {
      console.error("Erro ao carregar organizações", err);
      setError("Não foi possível carregar suas organizações.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const setCurrentOrg = useCallback((org: Organization) => {
    setCurrentOrgState(org);
    localStorage.setItem(STORAGE_KEY, org.id);
  }, []);

  return (
    <OrganizationContext.Provider
      value={{ organizations, currentOrg, setCurrentOrg, loading, error, refetch }}
    >
      {children}
    </OrganizationContext.Provider>
  );
}

export function useOrganization() {
  return useContext(OrganizationContext);
}
