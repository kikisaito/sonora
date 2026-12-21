/*
 * Formateadores creados una sola vez: `toLocaleString(locale, opciones)` crea
 * un Intl.DateTimeFormat nuevo en CADA llamada (~5 ms en un móvil lento) y
 * cada tarjeta del muro formatea su hora. Con 20 tarjetas eran ~100 ms al cargar.
 */
const cache = new Map<string, Intl.DateTimeFormat>();
function format(d: Date, options: Intl.DateTimeFormatOptions): string {
  const key = JSON.stringify(options);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("es-MX", options);
    cache.set(key, f);
  }
  return f.format(d);
}

const shortDate = (d: Date, sameYear: boolean) => format(d, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });

/** «hace cuánto» en español: ahora, hace 5 min, hace 3 h, ayer, hace 4 días, hace 2 sem o la fecha. */
export function timeAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso);
  const s = Math.max(0, (now - then.getTime()) / 1000);
  if (s < 60) return "ahora";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const days = Math.floor(s / 86400);
  if (days === 1) return "ayer";
  if (days < 7) return `hace ${days} días`;
  if (days < 35) return `hace ${Math.floor(days / 7)} sem`;
  return shortDate(then, then.getFullYear() === new Date(now).getFullYear());
}

/** Fecha completa para el título (al pasar el cursor) y lectores de pantalla. */
export function fullDate(iso: string): string {
  return format(new Date(iso), { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
}

const hora = (d: Date) => format(d, { hour: "numeric", minute: "2-digit" });

/**
 * Cuándo se publicó, con la hora: ahora, hace 12 min, hoy, 2:32 p.m.; ayer,
 * 9:10 a.m.; 18 dic, 2:32 p.m.; o 18 dic 2025, 2:32 p.m. (hora local).
 */
export function postTime(iso: string, now = Date.now()): string {
  const then = new Date(iso);
  const s = Math.max(0, (now - then.getTime()) / 1000);
  if (s < 60) return "ahora";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  const hoy = new Date(now);
  hoy.setHours(0, 0, 0, 0);
  const dia = new Date(then);
  dia.setHours(0, 0, 0, 0);
  const dias = Math.round((hoy.getTime() - dia.getTime()) / 86_400_000);
  if (dias <= 0) return `hoy, ${hora(then)}`;
  if (dias === 1) return `ayer, ${hora(then)}`;
  return `${shortDate(then, then.getFullYear() === new Date(now).getFullYear())}, ${hora(then)}`;
}
