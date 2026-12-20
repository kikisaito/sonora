"use client";

import { useEffect, useRef, useState } from "react";

interface Item {
  id: string;
  label: string;
}

/**
 * Índice de Ajustes: una barra pegada bajo la cabecera con una píldora por
 * sección. Un toque lleva a la sección y la píldora de la que estás leyendo se
 * marca sola. En el móvil se desliza de lado. Las secciones se descubren en el
 * DOM (las que tienen data-nav), así que una que no se muestra (p. ej. sin
 * solicitudes) no aparece. También abre la sección del enlace (#busqueda).
 */
export function SettingsNav() {
  const [items, setItems] = useState<Item[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const jumping = useRef(false);
  // El salto en curso (uno nuevo cancela el anterior)
  const settling = useRef<(() => void) | null>(null);

  useEffect(() => {
    const read = () => {
      const found = [...document.querySelectorAll<HTMLElement>("section[data-nav][id]")].map((el) => ({ id: el.id, label: el.dataset.nav! }));
      setItems((prev) => (prev.map((p) => p.id).join() === found.map((f) => f.id).join() ? prev : found));
    };
    read();
    // Algunas secciones llegan después (cargan sus datos): se vuelve a mirar
    const obs = new MutationObserver(read);
    obs.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  // Sección visible: la que cruza la franja de arriba de la pantalla
  useEffect(() => {
    if (!items.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (jumping.current) return;
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-140px 0px -55% 0px" },
    );
    for (const it of items) {
      const el = document.getElementById(it.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [items]);

  // Abrir la sección del enlace (#busqueda) cuando ya existe
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id || !items.some((i) => i.id === id)) return;
    const t = setTimeout(() => go(id, false), 50);
    return () => clearTimeout(t);
  }, [items.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps -- solo la primera vez que hay secciones

  // Cambios de #sección con la página ya abierta (enlaces como «Personalizar búsqueda»)
  useEffect(() => {
    const onHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id && document.getElementById(id)?.dataset.nav) go(id, false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // La píldora activa siempre a la vista en la barra (móvil)
  useEffect(() => {
    if (!active || !bar.current) return;
    // Solo de lado: scrollIntoView movería también la página hacia la barra pegada
    const chip = bar.current.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (chip) bar.current.scrollTo({ left: chip.offsetLeft - bar.current.clientWidth / 2 + chip.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  /**
   * Salta a la sección y la mantiene ahí mientras las de arriba terminan de
   * cargar (crecen y la empujarían fuera de la vista). Si la persona se mueve
   * por su cuenta, se deja de corregir.
   */
  function go(id: string, push = true) {
    const el = document.getElementById(id);
    if (!el) return;
    setActive(id);
    jumping.current = true;
    el.scrollIntoView({ block: "start" });
    if (push) history.replaceState(null, "", `#${id}`);
    settling.current?.();
    let stop = false;
    const quit = () => (stop = true);
    settling.current = quit;
    window.addEventListener("wheel", quit, { once: true, passive: true });
    window.addEventListener("touchstart", quit, { once: true, passive: true });
    window.addEventListener("keydown", quit, { once: true });
    const want = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    let n = 0;
    const t = window.setInterval(() => {
      const top = el.getBoundingClientRect().top;
      if (!stop && Math.abs(top - want) > 8) el.scrollIntoView({ block: "start" });
      if (stop || ++n >= 16) {
        window.clearInterval(t);
        jumping.current = false;
        window.removeEventListener("wheel", quit);
        window.removeEventListener("touchstart", quit);
        window.removeEventListener("keydown", quit);
      }
    }, 150);
  }

  if (items.length < 2) return null;
  return (
    <nav aria-label="Secciones de Ajustes" className="sticky top-[60px] z-20 -mx-4 bg-background/80 px-4 py-2 backdrop-blur-md sm:mx-0 sm:rounded-full sm:px-0">
      <div ref={bar} className="flex gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap sm:justify-center sm:overflow-visible">
        {items.map((it) => (
          <a
            key={it.id}
            data-id={it.id}
            href={`#${it.id}`}
            aria-current={active === it.id ? "location" : undefined}
            onClick={(e) => {
              e.preventDefault();
              go(it.id);
            }}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors duration-(--dur-base) ${active === it.id ? "bg-white text-black" : "bg-white/[0.07] text-white/70 hover:text-white"}`}
          >
            {it.label}
          </a>
        ))}
      </div>
    </nav>
  );
}
