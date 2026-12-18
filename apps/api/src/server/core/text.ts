import { z } from "zod";

/**
 * Limpieza de texto escrito por usuarios o recibido de proveedores.
 *
 * Elimina:
 * - caracteres de control (incluido \u0000, que Postgres rechaza);
 * - controles de dirección (U+202A–202E, U+2066–2069, U+200E/200F), usados
 *   para invertir texto y suplantar nombres ("Trojan Source");
 * - caracteres de ancho cero (U+200B–200D, U+2060, U+FEFF), usados para
 *   crear nombres que parecen idénticos a otros.
 * - sustitutos UTF-16 sueltos (mitad de un emoji, texto mal cortado): Postgres
 *   los guardaba como «�» (estrés v3.10).
 * Normaliza a NFC y recorta espacios.
 */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const CONTROL_SINGLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const CONTROL_MULTI = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const INVISIBLE = /[​-‏‪-‮⁠-⁩﻿]/g;

export function cleanText(input: string, opts: { multiline?: boolean } = {}): string {
  let s = input.replace(LONE_SURROGATE, "").normalize("NFC").replace(INVISIBLE, "");
  if (opts.multiline) {
    s = s.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(CONTROL_SINGLE, "").replace(/\n{3,}/g, "\n\n");
  } else {
    s = s.replace(/[\r\n\t]+/g, " ").replace(CONTROL_MULTI, "").replace(/ {2,}/g, " ");
  }
  return s.trim();
}

/** Recorta a `max` caracteres sin partir un par sustituto (emoji). */
export function truncate(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max).join("");
}

/** Esquema Zod de texto limpio con longitud máxima (y mínima opcional). */
export function safeText(max: number, opts: { min?: number; multiline?: boolean; label?: string } = {}) {
  const label = opts.label ?? "El texto";
  return z
    .string()
    .max(max * 4) // corta entradas absurdas antes de procesarlas
    .transform((s) => cleanText(s, { multiline: opts.multiline }))
    .pipe(
      z
        .string()
        .min(opts.min ?? 0, `${label} no puede estar vacío`)
        .max(max, `${label} admite como máximo ${max} caracteres`),
    );
}
