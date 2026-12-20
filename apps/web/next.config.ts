import path from "node:path";
import type { NextConfig } from "next";
import { missingEnvWarning, publicEnv, readEnvFile } from "./src/lib/public-env";

// O .env fica na raiz do monorepo.
const env = publicEnv(readEnvFile(path.resolve(__dirname, "../../.env")), process.env);
const warning = missingEnvWarning(env);
if (warning) console.warn(warning);

const nextConfig: NextConfig = {
  env,
  // Os pacotes do workspace exportam TypeScript.
  transpilePackages: ["@awave-agente/database", "@awave-agente/shared"],
};

export default nextConfig;
