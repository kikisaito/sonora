"use client";

import { useEffect, useRef } from "react";
import { useSonner } from "sonner";
import { play } from "@/lib/sounds";

const TOCABLE = 'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="option"], summary';

/**
 * Sonidos de la interfaz para toda la app (lib/sounds.ts):
 *  - un «tic» suave al tocar botones, enlaces, pestañas y opciones (salvo los
 *    que tienen su propio sonido, marcados con data-sound);
 *  - los avisos (toasts) de éxito y de error suenan a confirmación o a error.
 * No pinta nada.
 */
export function UiSounds() {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary || e.button > 0) return;
      const el = (e.target as Element | null)?.closest?.(TOCABLE);
      if (!el || el.closest("[data-sound]")) return;
      if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
      play("tap");
    };
    document.addEventListener("pointerdown", onDown, { capture: true, passive: true });
    return () => document.removeEventListener("pointerdown", onDown, { capture: true });
  }, []);

  const { toasts } = useSonner();
  const seen = useRef(new Set<string | number>());
  useEffect(() => {
    for (const t of toasts) {
      if (seen.current.has(t.id)) continue;
      seen.current.add(t.id);
      if (t.type === "success") play("success");
      else if (t.type === "error") play("error");
    }
  }, [toasts]);

  return null;
}
