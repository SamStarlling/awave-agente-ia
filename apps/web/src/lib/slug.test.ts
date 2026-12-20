import { describe, expect, it } from "vitest";
import { slugify } from "./slug";

describe("slugify", () => {
  it("troca acentos pela letra simples e separa com hífen", () => {
    expect(slugify("  Ação & Cia. São João  ")).toBe("acao-cia-sao-joao");
  });

  it("devolve vazio quando não sobra letra nem número", () => {
    expect(slugify("!!! ")).toBe("");
  });
});
