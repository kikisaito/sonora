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
  const sameYear = then.getFullYear() === new Date(now).getFullYear();
  return then.toLocaleDateString("es-MX", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/** Fecha completa para el título (al pasar el cursor) y lectores de pantalla. */
export function fullDate(iso: string): string {
  return new Date(iso).toLocaleString("es-MX", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
}
