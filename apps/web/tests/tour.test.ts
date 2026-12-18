import { afterEach, describe, expect, it, vi } from "vitest";
import { startTour, TOUR_EVENT } from "@/lib/tour";

afterEach(() => vi.unstubAllGlobals());

describe("recorrido guiado (tutorial)", () => {
  it("«Ver el tutorial» avisa con su evento (el estado vive en la cuenta, no en el navegador)", () => {
    const events: string[] = [];
    vi.stubGlobal("window", { dispatchEvent: (e: Event) => events.push(e.type) });
    startTour();
    expect(events).toEqual([TOUR_EVENT]);
  });
});
