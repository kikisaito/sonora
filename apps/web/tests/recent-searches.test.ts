import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addRecent, clearRecent, readRecent, removeRecent } from "@/lib/recent-searches";

/** localStorage de mentira (las pruebas corren en Node). */
function fakeWindow() {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    dispatchEvent: () => true,
  });
  return store;
}

beforeEach(() => void fakeWindow());
afterEach(() => vi.unstubAllGlobals());

describe("búsquedas recientes", () => {
  it("guarda por cuenta, sin repetidos, lo último primero y como mucho 8", () => {
    for (let i = 0; i < 12; i++) addRecent("ana", { label: `q${i}`, detail: "Búsqueda", href: `/search?q=q${i}` });
    addRecent("ana", { label: "q5", detail: "Búsqueda", href: "/search?q=q5" });
    const list = readRecent("ana");
    expect(list).toHaveLength(8);
    expect(list[0]!.href).toBe("/search?q=q5");
    expect(new Set(list.map((r) => r.href)).size).toBe(8);
    expect(readRecent("beto")).toEqual([]);
    expect(removeRecent("ana", "/search?q=q5")).toHaveLength(7);
    clearRecent("ana");
    expect(readRecent("ana")).toEqual([]);
  });

  it("nunca lleva fuera de Sonora aunque se manipule el almacenamiento", () => {
    addRecent("ana", { label: "x", detail: "", href: "https://malo.example" });
    addRecent("ana", { label: "x", detail: "", href: "//malo.example" });
    expect(readRecent("ana")).toEqual([]);
    window.localStorage.setItem(
      "sonora:busquedas:ana",
      JSON.stringify([{ label: "x", detail: "", href: "/\\malo.example" }, { label: "ok", detail: "", href: "/u/ana" }, "basura", null]),
    );
    expect(readRecent("ana").map((r) => r.href)).toEqual(["/u/ana"]);
    window.localStorage.setItem("sonora:busquedas:ana", "{no es json");
    expect(readRecent("ana")).toEqual([]);
  });
});
