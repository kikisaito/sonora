import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** window de mentira con almacenamiento y, si se pide, un AudioContext que cuenta notas. */
function fakeWindow(withAudio: boolean) {
  const store = new Map<string, string>();
  const notes: number[] = [];
  class FakeAudioContext {
    state = "running";
    currentTime = 0;
    destination = {};
    createGain() {
      return { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x };
    }
    createOscillator() {
      return {
        type: "sine",
        frequency: { setValueAtTime: (f: number) => notes.push(f), exponentialRampToValueAtTime() {} },
        connect: (x: unknown) => x,
        start() {},
        stop() {},
      };
    }
    resume() {
      return Promise.resolve();
    }
  }
  vi.stubGlobal("window", {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    dispatchEvent: () => true,
    AudioContext: withAudio ? FakeAudioContext : undefined,
  });
  return { notes };
}

describe("sonidos de la interfaz", () => {
  it("vienen encendidos y se pueden apagar (se recuerda)", async () => {
    fakeWindow(true);
    const s = await import("@/lib/sounds");
    expect(s.soundsEnabled()).toBe(true);
    s.setSoundsEnabled(false);
    expect(s.soundsEnabled()).toBe(false);
  });

  it("cada acción toca sus notas; apagados no suena nada", async () => {
    const { notes } = fakeWindow(true);
    const s = await import("@/lib/sounds");
    s.play("like");
    expect(notes).toEqual([1047, 1568]);
    s.setSoundsEnabled(false);
    notes.length = 0;
    s.play("repost");
    s.play("success");
    expect(notes).toEqual([]);
  });

  it("varios toques seguidos suenan una sola vez", async () => {
    const { notes } = fakeWindow(true);
    const s = await import("@/lib/sounds");
    s.play("tap");
    s.play("tap");
    s.play("tap");
    expect(notes).toHaveLength(1);
  });

  it("sin Web Audio (navegadores viejos) no falla nada", async () => {
    fakeWindow(false);
    const s = await import("@/lib/sounds");
    expect(() => {
      s.play("like");
      s.play("error");
    }).not.toThrow();
  });
});
