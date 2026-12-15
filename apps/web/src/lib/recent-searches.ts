/**
 * Búsquedas recientes: se guardan solo en este dispositivo (localStorage),
 * por cuenta, y nunca se envían al servidor. Como mucho MAX.
 */
import { useMemo, useSyncExternalStore } from "react";

export interface RecentSearch {
  label: string;
  detail: string;
  /** Ruta interna a la que lleva (siempre empieza por "/"). */
  href: string;
}

const MAX = 8;
const key = (userId: string) => `sonora:busquedas:${userId}`;

/** Solo rutas internas: un valor manipulado en localStorage no puede llevar fuera de Sonora. */
function safeHref(h: unknown): h is string {
  return typeof h === "string" && h.startsWith("/") && !h.startsWith("//") && !h.includes("\\") && h.length <= 300;
}

const EVENT = "sonora:busquedas";

function parse(text: string | null): RecentSearch[] {
  try {
    const raw: unknown = JSON.parse(text || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((r): r is RecentSearch => typeof r?.label === "string" && typeof r?.detail === "string" && safeHref(r?.href))
      .map((r) => ({ label: r.label.slice(0, 80), detail: r.detail.slice(0, 80), href: r.href }))
      .slice(0, MAX);
  } catch {
    return [];
  }
}

export function readRecent(userId: string | null | undefined): RecentSearch[] {
  if (!userId || typeof window === "undefined") return [];
  try {
    return parse(window.localStorage.getItem(key(userId)));
  } catch {
    return [];
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Las recientes de esta cuenta, al día (sin desajustes entre servidor y navegador). */
export function useRecentSearches(userId: string | null | undefined): RecentSearch[] {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return userId ? (window.localStorage.getItem(key(userId)) ?? "") : "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  return useMemo(() => parse(raw), [raw]);
}

function write(userId: string, items: RecentSearch[]) {
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(items.slice(0, MAX)));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Sin espacio o modo privado: no pasa nada
  }
}

export function addRecent(userId: string | null | undefined, item: RecentSearch): void {
  if (!userId || !safeHref(item.href)) return;
  write(userId, [item, ...readRecent(userId).filter((r) => r.href !== item.href)]);
}

export function removeRecent(userId: string | null | undefined, href: string): RecentSearch[] {
  if (!userId) return [];
  const next = readRecent(userId).filter((r) => r.href !== href);
  write(userId, next);
  return next;
}

export function clearRecent(userId: string | null | undefined): void {
  if (!userId) return;
  try {
    window.localStorage.removeItem(key(userId));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // nada
  }
}
