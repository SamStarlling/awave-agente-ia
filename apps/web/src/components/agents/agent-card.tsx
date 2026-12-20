import Link from "next/link";
import type { Agent } from "@awave-agente/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bot } from "lucide-react";

export function AgentCard({ agent }: { agent: Agent }) {
  return (
    <Link href={`/agents/${agent.id}`}>
      <Card className="h-full transition-colors hover:bg-accent/50">
        <CardHeader className="flex flex-row items-center gap-3 pb-2">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <Bot className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <CardTitle className="truncate text-base">{agent.name}</CardTitle>
            <p className="truncate text-sm text-muted-foreground">{agent.description || "Sem descrição"}</p>
          </div>
          <Badge variant={agent.is_active ? "default" : "secondary"}>
            {agent.is_active ? "Ativo" : "Inativo"}
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>Modelo: {agent.model}</span>
            <span>Provedor: {agent.provider}</span>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
