import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function fakeWindow(initial?: string) {
  const store = new Map<string, string>();
  if (initial !== undefined) store.set("sonora:explorar:boton", initial);
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    dispatchEvent: () => true,
  });
  return store;
}

describe("botón flotante de Explorar", () => {
  it("por defecto: vidrio, logo, casi opaco y arriba a la izquierda", async () => {
    fakeWindow();
    const { readButtonPrefs } = await import("@/lib/explore-button");
    expect(readButtonPrefs()).toEqual({ opacity: 0.9, color: null, badge: null, pos: null });
  });

  it("guarda y combina lo elegido; restablecer lo deja como al principio", async () => {
    fakeWindow();
    const { readButtonPrefs, saveButtonPrefs, resetButtonPrefs } = await import("@/lib/explore-button");
    saveButtonPrefs({ opacity: 0.5 });
    saveButtonPrefs({ color: "#FF7A59", badge: "fundador" });
    saveButtonPrefs({ pos: { x: 0.8, y: 0.1 } });
    expect(readButtonPrefs()).toEqual({ opacity: 0.5, color: "#ff7a59", badge: "fundador", pos: { x: 0.8, y: 0.1 } });
    resetButtonPrefs();
    expect(readButtonPrefs().color).toBeNull();
  });

  it("un valor manipulado no rompe nada: se valida campo por campo", async () => {
    fakeWindow(JSON.stringify({ opacity: 0, color: "red;background:url(x)", badge: "../../evil", pos: { x: 9, y: "a" } }));
    const { readButtonPrefs } = await import("@/lib/explore-button");
    expect(readButtonPrefs()).toEqual({ opacity: 0.35, color: null, badge: null, pos: null });
  });

  it("JSON roto: lo de siempre", async () => {
    fakeWindow("{no es json");
    const { readButtonPrefs } = await import("@/lib/explore-button");
    expect(readButtonPrefs().opacity).toBe(0.9);
  });

  it("el icono se ve en negro sobre colores claros y en blanco sobre oscuros", async () => {
    const { inkOn } = await import("@/lib/explore-button");
    expect(inkOn("#ffffff")).toBe("#000000");
    expect(inkOn("#ffd60a")).toBe("#000000");
    expect(inkOn("#000000")).toBe("#ffffff");
    expect(inkOn("#8338ec")).toBe("#ffffff");
  });
});

describe("color del filtro en la URL", () => {
  it("acepta un nombre de la paleta o un hex de 6 cifras; nada más", async () => {
    const { colorFromParam } = await import("@/lib/explore-button");
    expect(colorFromParam("rojo")).toEqual({ key: "rojo", name: "Rojo", hex: "#e5383b" });
    expect(colorFromParam("3A7BD5")).toEqual({ key: "3a7bd5", name: "Tu color", hex: "#3a7bd5" });
    expect(colorFromParam(null)).toBeNull();
    expect(colorFromParam("")).toBeNull();
    expect(colorFromParam("#3a7bd5")).toBeNull();
    expect(colorFromParam("fucsia")).toBeNull();
    expect(colorFromParam("3a7bd5' or 1=1")).toBeNull();
  });
});
