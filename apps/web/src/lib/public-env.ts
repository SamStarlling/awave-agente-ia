import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

type Env = Record<string, string | undefined>;

// Lista fechada: só estes três valores vão para o navegador. A service_role nunca entra aqui.
export function publicEnv(rootEnv: Env, processEnv: Env) {
  const env: Env = { ...rootEnv, ...processEnv };
  return {
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || "",
    NEXT_PUBLIC_API_URL: env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
  };
}

export function missingEnvWarning(env: ReturnType<typeof publicEnv>): string | null {
  const missing = (["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const).filter(
    (name) => !env[name]
  );
  if (!missing.length) return null;
  return `[web] ${missing.join(" e ")} vazia(s): o login não vai funcionar. Defina SUPABASE_URL e SUPABASE_ANON_KEY no .env da raiz antes do build.`;
}

// Lê o arquivo sem jogar os segredos no process.env do servidor web.
export function readEnvFile(file: string): Env {
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}
