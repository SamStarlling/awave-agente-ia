import { Badge } from "@/components/ui/badge";
import { STATUS_LABELS } from "@/lib/instances";
import type { InstanceStatus } from "@awave-agente/shared";

const VARIANTS = {
  connected: "default",
  connecting: "secondary",
  disconnected: "destructive",
} as const;

export function StatusBadge({ status }: { status: InstanceStatus }) {
  return <Badge variant={VARIANTS[status]}>{STATUS_LABELS[status]}</Badge>;
}
