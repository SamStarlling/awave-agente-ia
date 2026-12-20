import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveApiKey } from "./vault";

const getSecret = vi.hoisted(() => vi.fn());
vi.mock("@awave-agente/database", () => ({ getAdminClient: () => ({}), getOrganizationSecret: getSecret }));

beforeEach(() => {
  vi.useFakeTimers();
  getSecret.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("resolveApiKey", () => {
  it("usa a chave da empresa e guarda em cache por 5 minutos, separada por empresa e provedor", async () => {
    getSecret.mockImplementation(async (_db, org, provider) => `${org}-${provider}`);

    await expect(resolveApiKey("org-a", "openai")).resolves.toBe("org-a-openai");
    await expect(resolveApiKey("org-a", "openai")).resolves.toBe("org-a-openai");
    await expect(resolveApiKey("org-b", "openai")).resolves.toBe("org-b-openai");
    await expect(resolveApiKey("org-a", "google")).resolves.toBe("org-a-google");
    expect(getSecret).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(5 * 60 * 1000);
    await resolveApiKey("org-a", "openai");
    expect(getSecret).toHaveBeenCalledTimes(4);
  });

  it("cai na variável de ambiente e falha quando não há chave nenhuma", async () => {
    getSecret.mockResolvedValue(null);
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-global");
    await expect(resolveApiKey("org-c", "anthropic")).resolves.toBe("chave-global");

    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expect(resolveApiKey("org-c", "anthropic")).rejects.toThrow('No API key found for provider "anthropic"');
  });
});
