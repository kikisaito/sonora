import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function fakeWindow(initial?: string) {
  const store = new Map<string, string>();
  if (initial !== undefined) store.set("sonora:buscador", initial);
  vi.stubGlobal("window", {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    dispatchEvent: () => true,
  });
  return store;
}

describe("preferencias del buscador", () => {
  it("por defecto busca en todo y recuerda", async () => {
    fakeWindow();
    const { readSearchPrefs } = await import("@/lib/search-prefs");
    expect(readSearchPrefs()).toEqual({ kinds: ["users", "songs", "artists", "hashtags"], recent: true });
  });

  it("guarda lo elegido", async () => {
    fakeWindow();
    const { readSearchPrefs, saveSearchPrefs } = await import("@/lib/search-prefs");
    saveSearchPrefs({ kinds: ["songs"], recent: false });
    expect(readSearchPrefs()).toEqual({ kinds: ["songs"], recent: false });
  });

  it("un valor manipulado o roto no se cuela en la consulta", async () => {
    fakeWindow(JSON.stringify({ kinds: ["songs", "posts&limit=999", "__proto__", "songs"], recent: "sí" }));
    const { readSearchPrefs } = await import("@/lib/search-prefs");
    expect(readSearchPrefs()).toEqual({ kinds: ["songs"], recent: true });
  });

  it("JSON roto o sin tipos vuelve a lo de siempre", async () => {
    fakeWindow("{roto");
    let m = await import("@/lib/search-prefs");
    expect(m.readSearchPrefs().kinds).toHaveLength(4);
    vi.resetModules();
    fakeWindow(JSON.stringify({ kinds: [] }));
    m = await import("@/lib/search-prefs");
    expect(m.readSearchPrefs().kinds).toHaveLength(4);
  });
});
