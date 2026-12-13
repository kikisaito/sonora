/**
 * Colores que eligen las personas (tarjetas y fichas). Solo se aceptan
 * #rrggbb: nunca se interpola en CSS un texto libre.
 */
export const HEX = /^#[0-9a-f]{6}$/i;

export function safeHex(c: string | null | undefined): string | null {
  return c && HEX.test(c) ? c.toLowerCase() : null;
}

/** Luminancia relativa (WCAG) de un #rrggbb. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** ¿Va mejor texto oscuro sobre este fondo? (el que da más contraste). */
export function prefersDarkText(hex: string): boolean {
  const l = luminance(hex);
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05);
}

/** Paleta para elegir rápido; también se puede elegir cualquier color. */
export const SWATCHES = ["#0a0a0a", "#f4f4f2", "#ff4d2e", "#ffb800", "#2bd67b", "#1e6bff", "#7b2cff", "#ff3d9a"];
