"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { startQrPolling } from "@/lib/instances";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { QrCode, Loader2 } from "lucide-react";

interface QrCodeDialogProps {
  instanceId: string;
  onConnected: () => void;
}

export function QrCodeDialog({ instanceId, onConnected }: QrCodeDialogProps) {
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  // Mudar reinicia a consulta ("Tentar de novo").
  const [attempt, setAttempt] = useState(0);
  // Guardado em ref para um novo callback do pai não reiniciar a consulta.
  const onConnectedRef = useRef(onConnected);
  useEffect(() => {
    onConnectedRef.current = onConnected;
  });

  useEffect(() => {
    if (!open) return;
    setImage(null);
    setError(null);
    setStopped(false);
    return startQrPolling({
      fetchQr: () => apiFetch(`/instances/${instanceId}/qrcode`),
      onImage: (next) => {
        setImage(next);
        setError(null);
      },
      onConnected: () => {
        setOpen(false);
        toast.success("WhatsApp conectado");
        onConnectedRef.current();
      },
      onError: (message) => {
        // A imagem que já está na tela continua valendo.
        setError(message);
        // O id evita empilhar um aviso a cada tentativa.
        toast.error(message, { id: "qrcode" });
      },
      onStop: (message) => {
        setImage(null);
        setError(message);
        setStopped(true);
      },
    });
  }, [open, instanceId, attempt]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <QrCode className="mr-2 h-4 w-4" />
          Conectar via QR Code
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Escanear QR Code</DialogTitle>
          <DialogDescription>No WhatsApp, abra Aparelhos conectados e escaneie o código.</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-[300px] items-center justify-center">
          {stopped ? (
            <div className="space-y-3 text-center">
              <p role="alert" className="text-destructive">{error}</p>
              <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</Button>
            </div>
          ) : image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="QR Code" className="h-64 w-64 bg-white" />
          ) : error ? (
            <p role="alert" className="text-center text-destructive">{error}</p>
          ) : (
            <Loader2 aria-label="Gerando QR code" className="h-8 w-8 animate-spin text-muted-foreground" />
          )}
        </div>
        <p className="text-center text-xs text-muted-foreground">O QR Code se atualiza sozinho</p>
      </DialogContent>
    </Dialog>
  );
}
