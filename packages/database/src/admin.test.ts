import { afterEach, describe, expect, it, vi } from "vitest";
import { getAdminClient } from "./index";

afterEach(() => vi.unstubAllEnvs());

describe("getAdminClient", () => {
  it("falha sem as variáveis do Supabase", () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() => getAdminClient()).toThrow("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  });

  it("reaproveita o mesmo cliente", () => {
    vi.stubEnv("SUPABASE_URL", "http://localhost:54321");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
    expect(getAdminClient()).toBe(getAdminClient());
  });
});
