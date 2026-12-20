import { createInstanceSchema, type InstanceStatus } from "@awave-agente/shared";

export const STATUS_LABELS: Record<InstanceStatus, string> = {
  connected: "Conectada",
  connecting: "Conectando",
  disconnected: "Desconectada",
};

export function instanceNameError(name: string): string | null {
  if (createInstanceSchema.safeParse({ instance_name: name }).success) return null;
  return 'Use até 100 caracteres: letras sem acento, números, "-" e "_".';
}

interface QrResponse {
  base64?: string;
  instance?: { state?: string };
  error?: boolean;
}

// /qrcode repassa a resposta da Evolution: o QR ({ base64, code, pairingCode }) ou, se já
// pareada, { instance: { state: "open" } }. `code` é o texto do QR, não uma imagem.
export function parseQrResponse(data: QrResponse | null) {
  // A Evolution devolve algumas falhas com status 200.
  if (data?.error) throw new Error("A Evolution API não conseguiu gerar o QR code.");
  const base64 = data?.base64;
  return {
    connected: data?.instance?.state === "open",
    image: !base64 ? null : base64.startsWith("data:") ? base64 : `data:image/png;base64,${base64}`,
  };
}

interface QrPollingOptions {
  fetchQr: () => Promise<QrResponse | null>;
  onImage: (image: string | null) => void;
  onConnected: () => void;
  onError: (message: string) => void;
  intervalMs?: number;
}

// Uma consulta por vez, até conectar ou até chamar a função devolvida.
export function startQrPolling({ fetchQr, onImage, onConnected, onError, intervalMs = 5_000 }: QrPollingOptions) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const tick = async () => {
    try {
      const qr = parseQrResponse(await fetchQr());
      if (stopped) return;
      if (qr.connected) return onConnected();
      onImage(qr.image);
    } catch (err) {
      if (stopped) return;
      onError(err instanceof Error ? err.message : "Erro ao buscar o QR code");
    }
    timer = setTimeout(tick, intervalMs);
  };
  tick();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
