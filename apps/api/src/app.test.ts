import { describe, expect, it } from "vitest";
import { buildApp } from "./app";

describe("API", () => {
  it("responde no /health", async () => {
    const response = await buildApp().inject("/health");
    expect(response.json()).toMatchObject({ status: "ok" });
  });

  it.each(["POST", "PATCH", "DELETE"])("deixa o painel usar %s", async (method) => {
    const response = await buildApp().inject({
      method: "OPTIONS",
      url: "/qualquer",
      headers: { origin: "http://localhost:3000", "access-control-request-method": method },
    });
    expect(String(response.headers["access-control-allow-methods"]).split(/,\s*/)).toContain(method);
  });
});
