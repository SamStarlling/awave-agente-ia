import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiErrorMessage, instanceNameError, parseQrResponse, startQrPolling } from "./instances";

describe("instanceNameError", () => {
  it("aceita só letras, números, - e _", () => {
    expect(instanceNameError("loja_01-b")).toBeNull();
    for (const name of ["", "minha loja", "são", "a/b", "a".repeat(101)]) {
      expect(instanceNameError(name)).not.toBeNull();
    }
  });
});

describe("apiErrorMessage", () => {
  it("traduz o que conhece e usa o texto da ação no resto", () => {
    expect(apiErrorMessage(new Error("Instance name already in use"), "x")).toBe("Esse nome já está em uso.");
    expect(apiErrorMessage(new Error("Already exists"), "x")).toBe("Esse nome já está em uso.");
    expect(apiErrorMessage(new Error("Admin access required"), "x")).toMatch(/permissão/);
    for (const err of [new Error("Internal server error"), new TypeError("Failed to fetch"), new Error("constructor"), null]) {
      expect(apiErrorMessage(err, "Erro ao excluir")).toBe("Erro ao excluir");
    }
  });
});

describe("parseQrResponse", () => {
  it("aceita base64 com ou sem o prefixo data:", () => {
    expect(parseQrResponse({ base64: "data:image/png;base64,AAA" }).image).toBe("data:image/png;base64,AAA");
    expect(parseQrResponse({ base64: "AAA" }).image).toBe("data:image/png;base64,AAA");
  });

  it("reconhece instância já conectada e QR ainda não gerado", () => {
    expect(parseQrResponse({ instance: { state: "open" } })).toEqual({ connected: true, image: null });
    expect(parseQrResponse({})).toEqual({ connected: false, image: null });
  });

  it("trata erro devolvido com status 200", () => {
    expect(() => parseQrResponse({ error: true })).toThrow();
  });
});

describe("startQrPolling", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const callbacks = () => ({ onImage: vi.fn(), onConnected: vi.fn(), onError: vi.fn(), onStop: vi.fn(), intervalMs: 100 });

  it("repete mesmo após erro e para ao conectar", async () => {
    const fetchQr = vi
      .fn()
      .mockRejectedValueOnce(new Error("fora do ar"))
      .mockResolvedValueOnce({ base64: "AAA" })
      .mockResolvedValue({ instance: { state: "open" } });
    const cb = callbacks();
    startQrPolling({ fetchQr, ...cb });
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchQr).toHaveBeenCalledTimes(3);
    expect(cb.onError).toHaveBeenCalledTimes(1);
    expect(cb.onImage).toHaveBeenCalledTimes(1);
    expect(cb.onConnected).toHaveBeenCalledTimes(1);
  });

  it("desiste após falhas seguidas, mas um sucesso zera a contagem", async () => {
    const fail = () => Promise.reject(new Error("x"));
    const fetchQr = vi.fn<() => Promise<{ base64: string }>>(fail).mockImplementationOnce(fail).mockResolvedValueOnce({ base64: "AAA" });
    const cb = callbacks();
    startQrPolling({ fetchQr, ...cb, maxFailures: 3 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchQr).toHaveBeenCalledTimes(5);
    expect(cb.onStop).toHaveBeenCalledTimes(1);
  });

  it("desiste depois do tempo limite", async () => {
    const fetchQr = vi.fn().mockResolvedValue({ base64: "AAA" });
    const cb = callbacks();
    startQrPolling({ fetchQr, ...cb, timeoutMs: 300 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchQr.mock.calls.length).toBeLessThanOrEqual(4);
    expect(cb.onStop).toHaveBeenCalledTimes(1);
  });

  it("não chama nada nem reagenda depois de parado, mesmo com consulta em andamento", async () => {
    let resolve!: (value: { base64: string }) => void;
    const fetchQr = vi.fn(() => new Promise<{ base64: string }>((r) => (resolve = r)));
    const cb = callbacks();
    const stop = startQrPolling({ fetchQr, ...cb });
    stop();
    resolve({ base64: "AAA" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchQr).toHaveBeenCalledTimes(1);
    expect(cb.onImage).not.toHaveBeenCalled();
  });
});
