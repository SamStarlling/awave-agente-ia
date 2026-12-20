"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";

// Papel do usuário na organização; null enquanto carrega (a tela esconde as ações).
export function useMemberRole(organizationId: string | undefined) {
  const [role, setRole] = useState<"owner" | "admin" | "agent" | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let active = true;
    const load = async () => {
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error("Sessão expirada");
      const { data, error } = await supabase
        .from("organization_members")
        .select("role")
        .eq("organization_id", organizationId)
        .eq("user_id", auth.user.id)
        .single();
      if (error) throw error;
      if (active) setRole(data.role);
    };
    load().catch(() => {
      if (active) toast.error("Não foi possível carregar suas permissões.");
    });
    return () => {
      active = false;
    };
  }, [organizationId]);

  return role;
}
