"use client";

import { StatusBadge } from "@/components/instances/status-badge";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
import type { InstanceStatus as Status } from "@awave-agente/shared";

interface InstanceStatusProps {
  status: Status;
  refreshing: boolean;
  onRefresh: () => void;
}

export function InstanceStatus({ status, refreshing, onRefresh }: InstanceStatusProps) {
  return (
    <div className="flex items-center gap-2">
      <StatusBadge status={status} />
      <Button variant="ghost" size="icon" aria-label="Atualizar status" onClick={onRefresh} disabled={refreshing}>
        <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
      </Button>
    </div>
  );
}
