import { createClient } from "@/lib/supabase/client";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

// A API manda um texto ou, na validação (400), a lista de problemas do Zod.
function errorMessage(error: unknown) {
  if (typeof error === "string") return error;
  if (Array.isArray(error)) return error.map((issue) => issue?.message).filter(Boolean).join(", ");
  return "";
}

export async function apiFetch(path: string, options: RequestInit = {}) {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();

  const headers = new Headers(options.headers);
  // Só para corpo em texto: o Fastify recusa JSON vazio, e o FormData define o próprio tipo.
  if (typeof options.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (session) headers.set("Authorization", `Bearer ${session.access_token}`);

  const response = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(errorMessage(body?.error) || `API error: ${response.status}`);
  }

  if (response.status === 204) return null;
  return response.json();
}
