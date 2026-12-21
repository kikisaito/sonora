"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Barra fina arriba mientras llega la pantalla de un enlace interno.
 *
 * Todas las pantallas de la app son dinámicas (el nonce de la CSP exige HTML
 * por petición; el prerenderizado parcial no es compatible), así que Next
 * espera la respuesta del servidor antes de cambiar de pantalla: 0,3 s con la
 * función caliente y hasta 2 s fría. Sin señal, el toque parecía no hacer
 * nada. La barra sale solo si la espera pasa de ~150 ms (estilos en globals.css)
 * y desaparece en cuanto cambia la dirección.
 */
export function NavProgress() {
  const pathname = usePathname();
  const current = useRef(pathname);
  const [from, setFrom] = useState<string | null>(null);

  useEffect(() => {
    current.current = pathname;
  }, [pathname]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      // Solo otra pantalla del propio sitio (no anclas ni cambios de consulta)
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      setFrom(current.current);
      clearTimeout(timer);
      // Por si la navegación se cancela: nunca se queda puesta
      timer = setTimeout(() => setFrom(null), 12_000);
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      clearTimeout(timer);
    };
  }, []);

  // Al cambiar la dirección deja de cumplirse sola: no hace falta apagarla
  return from !== null && from === pathname ? <span aria-hidden className="nav-progress" /> : null;
}

