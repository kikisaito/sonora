import { describe, expect, it } from "vitest";
import { timeAgo } from "@/lib/time";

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
