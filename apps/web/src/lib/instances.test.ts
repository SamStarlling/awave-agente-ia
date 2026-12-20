import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { instanceNameError, parseQrResponse, startQrPolling } from "./instances";

describe("instanceNameError", () => {
  it("aceita só letras, números, - e _", () => {
    expect(instanceNameError("loja_01-b")).toBeNull();
    for (const name of ["", "minha loja", "são", "a/b", "a".repeat(101)]) {
      expect(instanceNameError(name)).not.toBeNull();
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

  const callbacks = () => ({ onImage: vi.fn(), onConnected: vi.fn(), onError: vi.fn(), intervalMs: 100 });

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
    expect(cb.onError).toHaveBeenCalledWith("fora do ar");
    expect(cb.onImage).toHaveBeenCalledTimes(1);
    expect(cb.onConnected).toHaveBeenCalledTimes(1);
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
