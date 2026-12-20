import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Destino do link de confirmação de e-mail: troca o código por uma sessão.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  let destination = "/login?erro=confirmacao";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) destination = "/inbox";
  }

  // Redirecionamento relativo: funciona também atrás de proxy.
  redirect(destination);
}
