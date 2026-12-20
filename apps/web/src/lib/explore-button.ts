/**
 * Botón flotante de Explorar (el de los filtros), en este dispositivo: su
 * opacidad, su color o una de tus insignias en lugar del logo, y dónde lo
 * dejaste al arrastrarlo. Se cambia en Ajustes, sección «Explorar».
 */
import { useSyncExternalStore } from "react";

export interface ExploreButtonPrefs {
  /** 0,35–1: lo transparente que se ve mientras no lo tocas. */
  opacity: number;
  /** Color del botón (#rrggbb); null = vidrio, como el resto de la app. */
  color: string | null;
  /** Chapa de una insignia (su `art`) en lugar del logo; null = logo de Sonora. */
  badge: string | null;
  /** Posición (fracción del ancho y del alto de Explorar); null = arriba a la izquierda. */
  pos: { x: number; y: number } | null;
}

const KEY = "sonora:explorar:boton";
const EVENT = "sonora:explorar:boton";
export const DEFAULT_BUTTON: ExploreButtonPrefs = { opacity: 0.9, color: null, badge: null, pos: null };

const HEX = /^#[0-9a-f]{6}$/i;
const ART = /^[a-z0-9-]{1,60}$/i;
const unit = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null);

let cacheText: string | null | undefined;
let cacheValue: ExploreButtonPrefs = DEFAULT_BUTTON;

/** Lee y valida (un valor manipulado o viejo vuelve a lo de siempre). */
export function readButtonPrefs(): ExploreButtonPrefs {
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(KEY);
  } catch {
    return DEFAULT_BUTTON;
  }
  if (text === cacheText) return cacheValue;
  cacheText = text;
  try {
    const raw = JSON.parse(text ?? "null") as Partial<ExploreButtonPrefs> | null;
    const x = unit(raw?.pos?.x);
    const y = unit(raw?.pos?.y);
    const op = unit(raw?.opacity);
    cacheValue = {
      opacity: op === null ? DEFAULT_BUTTON.opacity : Math.max(0.35, op),
      color: typeof raw?.color === "string" && HEX.test(raw.color) ? raw.color.toLowerCase() : null,
      badge: typeof raw?.badge === "string" && ART.test(raw.badge) ? raw.badge : null,
      pos: x !== null && y !== null ? { x, y } : null,
    };
  } catch {
    cacheValue = DEFAULT_BUTTON;
  }
  return cacheValue;
}

export function saveButtonPrefs(p: Partial<ExploreButtonPrefs>) {
  const next = { ...readButtonPrefs(), ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // sin almacenamiento: vale para esta visita
  }
  window.dispatchEvent(new Event(EVENT));
}

export function resetButtonPrefs() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // nada que borrar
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

export function useButtonPrefs(): ExploreButtonPrefs {
  return useSyncExternalStore(subscribe, readButtonPrefs, () => DEFAULT_BUTTON);
}

/** ¿Texto negro o blanco sobre este color? (luminancia relativa). */
export function inkOn(hex: string): "#000000" | "#ffffff" {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.4 ? "#000000" : "#ffffff";
}

// ───────────────────────── Colores del filtro ─────────────────────────

/** Colores del filtro de Explorar. En la URL va el nombre (?color=rojo) o el hex sin # (?color=3a7bd5). */
export const EXPLORE_COLORS: { slug: string; name: string; hex: string }[] = [
  { slug: "rojo", name: "Rojo", hex: "#e5383b" },
  { slug: "naranja", name: "Naranja", hex: "#f48c06" },
  { slug: "amarillo", name: "Amarillo", hex: "#ffd60a" },
  { slug: "verde", name: "Verde", hex: "#2dc653" },
  { slug: "turquesa", name: "Turquesa", hex: "#2ec4b6" },
  { slug: "azul", name: "Azul", hex: "#3a86ff" },
  { slug: "morado", name: "Morado", hex: "#8338ec" },
  { slug: "rosa", name: "Rosa", hex: "#ff5d8f" },
  { slug: "negro", name: "Negro", hex: "#000000" },
  { slug: "gris", name: "Gris", hex: "#8d8d8d" },
  { slug: "blanco", name: "Blanco", hex: "#ffffff" },
];

/** El color del filtro a partir del parámetro de la URL; null si no hay o no es válido. */
export function colorFromParam(raw: string | null): { key: string; name: string; hex: string } | null {
  if (!raw) return null;
  const named = EXPLORE_COLORS.find((c) => c.slug === raw);
  if (named) return { key: named.slug, name: named.name, hex: named.hex };
  return /^[0-9a-f]{6}$/i.test(raw) ? { key: raw.toLowerCase(), name: "Tu color", hex: `#${raw.toLowerCase()}` } : null;
}
