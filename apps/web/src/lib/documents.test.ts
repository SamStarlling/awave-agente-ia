import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./api";
import { documentProblem, uploadDocument } from "./documents";

vi.mock("./api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.clearAllMocks());

describe("documentProblem", () => {
  it("aceita os tipos da API, com extensão em maiúsculas", () => {
    expect(documentProblem({ name: "Manual.PDF", size: 1 })).toBeNull();
  });

  it("recusa tipo errado, vazio e grande demais", () => {
    expect(documentProblem({ name: "foto.png", size: 1 })).toContain("Tipo");
    expect(documentProblem({ name: "a.txt", size: 0 })).toContain("vazio");
    expect(documentProblem({ name: "a.txt", size: 51 * 1024 * 1024 })).toContain("grande");
  });
});

describe("uploadDocument", () => {
  it("envia o título antes do arquivo, que é o que a API lê", async () => {
    await uploadDocument("o", "a", new File(["x"], "a.txt"));
    const body = vi.mocked(apiFetch).mock.calls[0][1]!.body as FormData;
    expect([...body.keys()]).toEqual(["title", "file"]);
  });
});
