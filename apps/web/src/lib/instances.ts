import { createInstanceSchema, type InstanceStatus } from "@awave-agente/shared";

export const STATUS_LABELS: Record<InstanceStatus, string> = {
  connected: "Conectada",
  connecting: "Conectando",
  disconnected: "Desconectada",
};

const NO_PERMISSION = "Você não tem permissão para fazer isso.";
const NAME_IN_USE = "Esse nome já está em uso.";
const SESSION_EXPIRED = "Sua sessão expirou. Entre novamente.";

const API_ERRORS = new Map([
  ["Instance name already in use", NAME_IN_USE],
  ["Already exists", NAME_IN_USE],
  ["Access denied", NO_PERMISSION],
  ["Admin access required", NO_PERMISSION],
  ["Owner access required", NO_PERMISSION],
  ["Missing or invalid authorization header", SESSION_EXPIRED],
  ["Invalid or expired token", SESSION_EXPIRED],
  ["Not found", "Instância não encontrada."],
  ["Related record not found", "Agente não encontrado."],
  ["Failed to delete instance from Evolution API", "A Evolution API não excluiu a instância. Tente de novo."],
]);

// A API responde em inglês: traduz o que é conhecido e, no resto, usa o texto da ação.
export function apiErrorMessage(err: unknown, fallback: string) {
  return (err instanceof Error && API_ERRORS.get(err.message)) || fallback;
}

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
  // Desistiu: falhas seguidas demais ou tempo esgotado.
  onStop: (message: string) => void;
  intervalMs?: number;
  maxFailures?: number;
  timeoutMs?: number;
}

// Uma consulta por vez, até conectar, desistir ou chamar a função devolvida.
export function startQrPolling({
  fetchQr,
  onImage,
  onConnected,
  onError,
  onStop,
  intervalMs = 5_000,
  maxFailures = 5,
  timeoutMs = 3 * 60_000,
}: QrPollingOptions) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  const deadline = Date.now() + timeoutMs;

  const tick = async () => {
    try {
      const qr = parseQrResponse(await fetchQr());
      if (stopped) return;
      if (qr.connected) return onConnected();
      failures = 0;
      onImage(qr.image);
    } catch (err) {
      if (stopped) return;
      const message = apiErrorMessage(err, "Não foi possível buscar o QR code.");
      if (++failures >= maxFailures) return onStop(message);
      onError(message);
    }
    if (Date.now() >= deadline) return onStop("O tempo para escanear o QR code acabou.");
    timer = setTimeout(tick, intervalMs);
  };
  tick();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
