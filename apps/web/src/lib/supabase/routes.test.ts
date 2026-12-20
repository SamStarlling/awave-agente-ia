import { describe, expect, it } from "vitest";
import { getRedirectPath } from "./routes";

describe("getRedirectPath", () => {
  it("manda visitante sem sessão para /login nas páginas protegidas", () => {
    for (const path of ["/inbox", "/onboarding", "/agents/1", "/authx", "/login-falso"]) {
      expect(getRedirectPath(path, false)).toBe("/login");
    }
  });

  it("libera as páginas públicas sem sessão", () => {
    for (const path of ["/", "/login", "/register", "/auth/callback"]) {
      expect(getRedirectPath(path, false)).toBeNull();
    }
  });

  it("tira quem já entrou das telas de login e cadastro", () => {
    expect(getRedirectPath("/login", true)).toBe("/inbox");
    expect(getRedirectPath("/register", true)).toBe("/inbox");
    expect(getRedirectPath("/inbox", true)).toBeNull();
  });
});
