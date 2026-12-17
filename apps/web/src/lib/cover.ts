/**
 * Portadas al tamaño justo. Deezer (`…/1000x1000-000000-80-0-0.jpg`) e iTunes
 * (`…/1000x1000bb.jpg`) sirven cualquier tamaño cambiando la ruta: una
 * miniatura de 48 px no necesita la portada de 1000 px (~10 veces más bytes).
 * Cualquier otra URL (fotos subidas, URLs firmadas) se devuelve tal cual.
 */
const DEEZER = /\/(\d{2,4})x(\d{2,4})(-\d{6}-\d{1,3}-0-0\.(?:jpg|png|webp))$/;
const ITUNES = /\/(\d{2,4})x(\d{2,4})(bb\.(?:jpg|png|webp))$/;

export function cover(url: string, px: number): string;
export function cover(url: string | null | undefined, px: number): string | undefined;
export function cover(url: string | null | undefined, px: number): string | undefined {
  if (!url) return undefined;
  if (DEEZER.test(url)) return url.replace(DEEZER, `/${px}x${px}$3`);
  if (ITUNES.test(url)) return url.replace(ITUNES, `/${px}x${px}$3`);
  return url;
}

/** ¿Es una portada redimensionable (cuadrada) de Deezer o iTunes? */
export function isCover(url: string | null | undefined): boolean {
  return !!url && (DEEZER.test(url) || ITUNES.test(url));
}

/** srcset para una portada que ocupa el ancho de una tarjeta (250, 500 y 1000 px). */
export function coverSrcSet(url: string | null | undefined): string | undefined {
  if (!isCover(url)) return undefined;
  return [250, 500, 1000].map((w) => `${cover(url, w)} ${w}w`).join(", ");
}
