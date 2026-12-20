/**
 * Preferencias del buscador de la cabecera (en este dispositivo): qué aparece
 * en las coincidencias mientras escribes y si se guardan las búsquedas
 * recientes. Se cambian en Ajustes, sección «Búsqueda».
 */
import { useSyncExternalStore } from "react";

export type SearchKind = "users" | "songs" | "artists" | "hashtags";
export const SEARCH_KINDS: { kind: SearchKind; label: string }[] = [
  { kind: "users", label: "Personas" },
  { kind: "songs", label: "Canciones" },
  { kind: "artists", label: "Artistas" },
  { kind: "hashtags", label: "#Hashtags" },
];

export interface SearchPrefs {
  kinds: SearchKind[];
  recent: boolean;
}

const KEY = "sonora:buscador";
const EVENT = "sonora:buscador";
const DEFAULT: SearchPrefs = { kinds: ["users", "songs", "artists", "hashtags"], recent: true };
const VALID = new Set<string>(DEFAULT.kinds);

let cacheText: string | null | undefined;
let cacheValue: SearchPrefs = DEFAULT;

/** Lee y valida (un valor manipulado o viejo vuelve a lo de siempre). */
export function readSearchPrefs(): SearchPrefs {
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(KEY);
  } catch {
    return DEFAULT;
  }
  if (text === cacheText) return cacheValue;
  cacheText = text;
  try {
    const raw = JSON.parse(text ?? "null") as Partial<SearchPrefs> | null;
    const kinds = Array.isArray(raw?.kinds) ? raw.kinds.filter((k): k is SearchKind => typeof k === "string" && VALID.has(k)) : DEFAULT.kinds;
    cacheValue = { kinds: kinds.length ? [...new Set(kinds)] : DEFAULT.kinds, recent: typeof raw?.recent === "boolean" ? raw.recent : true };
  } catch {
    cacheValue = DEFAULT;
  }
  return cacheValue;
}

export function saveSearchPrefs(p: SearchPrefs) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ kinds: p.kinds.length ? p.kinds : DEFAULT.kinds, recent: p.recent }));
  } catch {
    // sin almacenamiento: vale para esta visita
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSearchPrefs(): SearchPrefs {
  return useSyncExternalStore(subscribe, readSearchPrefs, () => DEFAULT);
}
