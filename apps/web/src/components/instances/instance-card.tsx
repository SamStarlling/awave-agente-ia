"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/instances/status-badge";
import { Radio, Phone } from "lucide-react";
import type { EvolutionInstance } from "@awave-agente/shared";

export type InstanceListItem = EvolutionInstance & {
  agents?: { id: string; name: string } | null;
};

export function InstanceCard({ instance }: { instance: InstanceListItem }) {
  return (
    <Link href={`/instances/${instance.id}`}>
      <Card className="transition-colors hover:bg-accent/50">
        <CardHeader className="flex flex-row items-center gap-3 pb-2">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-500/10">
            <Radio className="h-5 w-5 text-green-500" />
          </div>
          <div className="min-w-0 flex-1">
            <CardTitle className="truncate text-base">{instance.instance_name}</CardTitle>
            {instance.phone_number && (
              <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <Phone className="h-3 w-3" />
                {instance.phone_number}
              </p>
            )}
          </div>
          <StatusBadge status={instance.status} />
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Agente: {instance.agents?.name || "Nenhum vinculado"}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}
