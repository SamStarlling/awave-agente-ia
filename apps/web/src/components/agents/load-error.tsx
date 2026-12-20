import { Button } from "@/components/ui/button";

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="space-y-3">
      <p role="alert" className="text-sm text-destructive">{message}</p>
      <Button variant="outline" onClick={onRetry}>Tentar de novo</Button>
    </div>
  );
}
