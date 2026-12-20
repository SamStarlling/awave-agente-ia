import path from "node:path";
import { config } from "dotenv";

// O .env fica na raiz do monorepo, três níveis acima deste arquivo.
config({ path: path.resolve(__dirname, "../../../.env") });
