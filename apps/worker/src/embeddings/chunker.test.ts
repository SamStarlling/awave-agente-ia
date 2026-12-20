import { describe, expect, it } from "vitest";
import { chunkText } from "./chunker";

// Todo caractere do texto precisa estar em algum trecho, sem buracos.
function expectCoverage(text: string) {
  const chunks = chunkText(text);
  let covered = 0;
  chunks.forEach(({ content, metadata }, i) => {
    expect(metadata.chunk_index).toBe(i);
    expect(metadata.start_char).toBeLessThanOrEqual(covered);
    expect(metadata.end_char).toBeGreaterThan(covered);
    expect(content).toBe(text.slice(metadata.start_char, metadata.end_char).trim());
    expect(content.length).toBeLessThanOrEqual(1002);
    covered = metadata.end_char;
  });
  expect(covered).toBe(text.length);
  return chunks;
}

describe("chunkText", () => {
  it.each([1, 999, 1000, 1001, 1200, 1800, 5000, 100_000])("termina e cobre um texto de %i caracteres", (size) => {
    expectCoverage("a".repeat(size));
  });

  it("corta em fim de frase e sobrepõe os trechos", () => {
    const chunks = expectCoverage("Uma frase de tamanho médio para o teste. ".repeat(100));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].content.endsWith(".")).toBe(true);
    expect(chunks[1].metadata.start_char).toBe(chunks[0].metadata.end_char - 200);
  });

  it("não varre o texto inteiro a cada trecho quando não há separador", () => {
    const text = "a".repeat(2_000_000);
    const start = performance.now();
    chunkText(text);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("não devolve trecho vazio", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("  \n\n ")).toEqual([]);
  });

  it("não corta um emoji ao meio", () => {
    for (const text of ["x" + "😀".repeat(2000), "😀".repeat(2000)]) {
      for (const { content } of chunkText(text)) expect(content).not.toMatch(/\p{Surrogate}/u);
    }
  });
});
