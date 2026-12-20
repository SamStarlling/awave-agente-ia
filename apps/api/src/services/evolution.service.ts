interface SendTextPayload {
  number: string;
  text: string;
}

const TIMEOUT_MS = 10_000;

export class EvolutionError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(`Evolution API error ${status}: ${body}`);
  }
}

async function evolutionFetch(path: string, options: RequestInit = {}) {
  const response = await fetch(`${process.env.EVOLUTION_API_URL}${path}`, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      apikey: process.env.EVOLUTION_API_KEY!,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new EvolutionError(response.status, body);
  }

  return response.json();
}

export async function createInstance(instanceName: string, webhookUrl: string) {
  return evolutionFetch("/instance/create", {
    method: "POST",
    body: JSON.stringify({
      instanceName,
      integration: "WHATSAPP-BAILEYS",
      webhook: {
        enabled: true,
        url: webhookUrl,
        // A Evolution só manda o segredo se ele for configurado aqui; sem isso o webhook responde 401.
        headers: { apikey: process.env.WEBHOOK_SECRET },
        byEvents: false,
        base64: false,
        events: ["MESSAGES_UPSERT"],
      },
    }),
  });
}

export async function getInstanceStatus(instanceName: string) {
  return evolutionFetch(`/instance/connectionState/${encodeURIComponent(instanceName)}`);
}

// connectionState não traz o número: ele vem do JID do dono ("5511...:12@s.whatsapp.net").
export async function getInstancePhone(instanceName: string): Promise<string | null> {
  const list = await evolutionFetch(`/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`);
  const found = Array.isArray(list) ? list.find((item) => item?.name === instanceName) : null;
  return found?.ownerJid?.split(/[:@]/)[0] || null;
}

export async function getInstanceQrCode(instanceName: string) {
  return evolutionFetch(`/instance/connect/${encodeURIComponent(instanceName)}`);
}

export async function sendText(instanceName: string, payload: SendTextPayload) {
  return evolutionFetch(`/message/sendText/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    body: JSON.stringify({
      number: payload.number,
      text: payload.text,
    }),
  });
}

export async function deleteInstance(instanceName: string) {
  return evolutionFetch(`/instance/delete/${encodeURIComponent(instanceName)}`, {
    method: "DELETE",
  });
}

export async function logoutInstance(instanceName: string) {
  return evolutionFetch(`/instance/logout/${encodeURIComponent(instanceName)}`, {
    method: "DELETE",
  });
}
