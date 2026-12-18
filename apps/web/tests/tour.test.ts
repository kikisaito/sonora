import { afterEach, describe, expect, it, vi } from "vitest";
import { isTourPending, markTourPending, markTourSeen, startTour, TOUR_EVENT } from "@/lib/tour";

/** window de mentira (las pruebas corren en Node): almacenamiento y eventos. */
function fakeWindow(opts: { broken?: boolean } = {}) {
  const store = new Map<string, string>();
  const events: string[] = [];
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => {
        if (opts.broken) throw new Error("SecurityError");
        return store.get(k) ?? null;
      },
      setItem: (k: string, v: string) => {
        if (opts.broken) throw new Error("QuotaExceededError");
        store.set(k, v);
      },
    },
    dispatchEvent: (e: Event) => events.push(e.type),
  });
  return { store, events };
}

afterEach(() => vi.unstubAllGlobals());

describe("recorrido guiado (tutorial)", () => {
  it("una cuenta que nunca terminó el registro aquí no lo tiene pendiente", () => {
    fakeWindow();
    expect(isTourPending("u1")).toBe(false);
  });

  it("al terminar el registro queda pendiente y al cerrarlo, visto", () => {
    fakeWindow();
    markTourPending("u1");
    expect(isTourPending("u1")).toBe(true);
    markTourSeen("u1");
    expect(isTourPending("u1")).toBe(false);
  });

  it("es por cuenta: otra persona en el mismo navegador no hereda el estado", () => {
    fakeWindow();
    markTourPending("u1");
    expect(isTourPending("u2")).toBe(false);
  });

  it("sin almacenamiento (modo privado estricto) no falla y no se abre solo", () => {
    fakeWindow({ broken: true });
    expect(() => markTourPending("u1")).not.toThrow();
    expect(() => markTourSeen("u1")).not.toThrow();
    expect(isTourPending("u1")).toBe(false);
  });

  it("«Ver el tutorial» avisa con su evento", () => {
    const { events } = fakeWindow();
    startTour();
    expect(events).toEqual([TOUR_EVENT]);
  });
});
