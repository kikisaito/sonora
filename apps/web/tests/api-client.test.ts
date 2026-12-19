import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, errorMessage } from "@/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** fetch que nunca responde (salvo que lo cancelen), como una API colgada. */
function colgada() {
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => new Promise((_res, rej) => init.signal?.addEventListener("abort", () => rej(Object.assign(new Error("abortado"), { name: "AbortError" })))));
}

describe("cliente de la API (api())", () => {
  it("una API colgada se corta a los 20 s con un aviso claro", async () => {
    vi.useFakeTimers();
    colgada();
    const p = api("/api/feed/for-you").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(20_001);
    const e = await p;
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe("TIMEOUT");
    expect(errorMessage(e)).toMatch(/tardando demasiado/);
  });

  it("las subidas tienen más margen (2 min)", async () => {
    vi.useFakeTimers();
    colgada();
    let settled = false;
    const p = api("/api/posts/media", { method: "POST", form: new FormData() }).catch((e: unknown) => ((settled = true), e));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(60_001);
    expect(((await p) as ApiError).code).toBe("TIMEOUT");
  });

  it("si quien llama cancela, sigue siendo una cancelación (sin aviso)", async () => {
    colgada();
    const ctrl = new AbortController();
    const p = api("/api/search?q=a", { signal: ctrl.signal }).catch((e: unknown) => e);
    ctrl.abort();
    const e = await p;
    expect(e).not.toBeInstanceOf(ApiError);
    expect(errorMessage(e)).toBe("");
  });

  it("una página HTML de un proxy (502) se convierte en un error legible", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html><body>Bad gateway</body></html>", { status: 502 }));
    const e = await api("/api/session").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(502);
    expect(errorMessage(e)).toMatch(/no respondió bien/);
  });

  it("los errores de la API llegan con su código y mensaje", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "RATE_LIMITED", message: "Vas muy rápido" }), { status: 429 }));
    const e = (await api("/api/x").catch((x: unknown) => x)) as ApiError;
    expect([e.status, e.code, e.message]).toEqual([429, "RATE_LIMITED", "Vas muy rápido"]);
  });
});
