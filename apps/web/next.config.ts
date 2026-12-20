import path from "node:path";
import type { NextConfig } from "next";
import { publicEnv, readEnvFile } from "./src/lib/public-env";

const nextConfig: NextConfig = {
  // O .env fica na raiz do monorepo.
  env: publicEnv(readEnvFile(path.resolve(__dirname, "../../.env")), process.env),
  // Os pacotes do workspace exportam TypeScript.
  transpilePackages: ["@awave-agente/database", "@awave-agente/shared"],
};

export default nextConfig;
