import { describe, expect, it } from "vitest";
import { publicEnv } from "./public-env";

describe("publicEnv", () => {
  it("usa SUPABASE_URL e SUPABASE_ANON_KEY da raiz e não vaza outros segredos", () => {
    const env = publicEnv(
      { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "segredo" },
      {}
    );
    expect(env).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
      NEXT_PUBLIC_API_URL: "http://localhost:3001",
    });
  });

  it("dá prioridade às variáveis do ambiente e às NEXT_PUBLIC_", () => {
    const env = publicEnv(
      { SUPABASE_URL: "arquivo", NEXT_PUBLIC_API_URL: "http://arquivo" },
      { NEXT_PUBLIC_SUPABASE_URL: "explicita", NEXT_PUBLIC_API_URL: "http://api" }
    );
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("explicita");
    expect(env.NEXT_PUBLIC_API_URL).toBe("http://api");
  });
});
