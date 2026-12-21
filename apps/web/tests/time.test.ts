import { describe, expect, it } from "vitest";
import { fullDate, postTime, timeAgo } from "@/lib/time";

const NOW = new Date("2026-12-15T18:00:00Z").getTime();
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("hace cuánto", () => {
  it("de ahora a semanas, y la fecha cuando es viejo", () => {
    expect(timeAgo(ago(20_000), NOW)).toBe("ahora");
    expect(timeAgo(ago(5 * 60_000), NOW)).toBe("hace 5 min");
    expect(timeAgo(ago(3 * 3_600_000), NOW)).toBe("hace 3 h");
    expect(timeAgo(ago(30 * 3_600_000), NOW)).toBe("ayer");
    expect(timeAgo(ago(4 * 86_400_000), NOW)).toBe("hace 4 días");
    expect(timeAgo(ago(15 * 86_400_000), NOW)).toBe("hace 2 sem");
    expect(timeAgo("2025-03-01T12:00:00Z", NOW)).toMatch(/2025/);
    // Un reloj adelantado no da «hace -3 min»
    expect(timeAgo(ago(-180_000), NOW)).toBe("ahora");
  });
});

describe("cuándo se publicó (con hora)", () => {
  // Fechas en hora local para no depender de la zona horaria del equipo
  const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m, d, h, min).getTime();
  const ahora = at(2026, 11, 20, 18, 30);
  const iso = (t: number) => new Date(t).toISOString();
  it("muestra la hora salvo en lo recién publicado", () => {
    expect(postTime(iso(ahora - 20_000), ahora)).toBe("ahora");
    expect(postTime(iso(ahora - 12 * 60_000), ahora)).toBe("hace 12 min");
    expect(postTime(iso(at(2026, 11, 20, 9, 5)), ahora)).toMatch(/^hoy, 9:05/);
    expect(postTime(iso(at(2026, 11, 19, 23, 40)), ahora)).toMatch(/^ayer, 11:40/);
    expect(postTime(iso(at(2026, 11, 3, 14, 32)), ahora)).toMatch(/^3 dic.*, 2:32/);
    expect(postTime(iso(at(2025, 4, 1, 8, 0)), ahora)).toMatch(/2025, 8:00/);
  });
});

describe("formateadores reutilizados (v3.14.2)", () => {
  // Antes cada llamada creaba un Intl.DateTimeFormat con toLocale…String; el
  // texto tiene que ser exactamente el mismo con los formateadores guardados
  const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m, d, h, min);
  const ahora = at(2026, 11, 20, 18, 30).getTime();
  it("mismo texto que toLocaleString y toLocaleDateString", () => {
    const d = at(2026, 2, 7, 14, 5);
    expect(fullDate(d.toISOString())).toBe(d.toLocaleString("es-MX", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }));
    const hora = d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
    expect(postTime(d.toISOString(), ahora)).toBe(`${d.toLocaleDateString("es-MX", { day: "numeric", month: "short" })}, ${hora}`);
    const viejo = at(2024, 6, 1, 9, 0);
    expect(timeAgo(viejo.toISOString(), ahora)).toBe(viejo.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }));
  });
  it("muchas llamadas seguidas no se estorban entre formatos", () => {
    const fechas = Array.from({ length: 200 }, (_, i) => at(2026, i % 12, 1 + (i % 27), i % 24, i % 60).toISOString());
    for (const f of fechas) {
      const d = new Date(f);
      expect(fullDate(f)).toBe(d.toLocaleString("es-MX", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }));
    }
  });
});
