/** Minúsculas y sin tildes. */
function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** Nombre de artista comparable: sin tildes, signos ni espacios dobles. */
export function normalizeName(s: string): string {
  return fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Clave de alias de género: como lo da el proveedor, en minúsculas y sin tildes. */
export function genreKey(s: string): string {
  return fold(s).replace(/\s+/g, " ");
}

export function slugify(s: string): string {
  return normalizeName(s).replace(/\s+/g, "-");
}
