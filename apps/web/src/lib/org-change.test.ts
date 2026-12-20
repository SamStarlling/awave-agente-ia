import { describe, expect, it } from "vitest";
import { pathAfterOrgChange } from "./org-change";

describe("pathAfterOrgChange", () => {
  it("volta à raiz da seção quando a organização muda numa rota de detalhe", () => {
    expect(pathAfterOrgChange("a", "b", "/agents/1")).toBe("/agents");
    expect(pathAfterOrgChange("a", "b", "/agents/1/knowledge")).toBe("/agents");
    expect(pathAfterOrgChange("a", "b", "/instances/9")).toBe("/instances");
  });

  it("fica onde está na raiz, sem troca ou na primeira carga", () => {
    expect(pathAfterOrgChange("a", "b", "/agents")).toBeNull();
    expect(pathAfterOrgChange("a", "a", "/agents/1")).toBeNull();
    expect(pathAfterOrgChange(null, "a", "/agents/1")).toBeNull();
  });
});
