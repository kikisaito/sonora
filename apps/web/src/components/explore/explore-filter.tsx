"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { EXPLORE_COLORS, inkOn, saveButtonPrefs, useButtonPrefs, type ExploreButtonPrefs } from "@/lib/explore-button";

const SIZE = 44;
const MARGIN = 12;

/** Aviso de la primera vez («aquí se filtra»): se apaga al abrir los filtros o al cerrarlo. */
const HINT = "sonora:explorar:pista";
const HINT_EVENT = "sonora:explorar:pista";
function hintPending() {
  try {
    return window.localStorage.getItem(HINT) === null;
  } catch {
    return false;
  }
}
function dismissHint() {
  try {
    window.localStorage.setItem(HINT, "1");
  } catch {
    // sin almacenamiento: vuelve a salir la próxima vez
  }
  window.dispatchEvent(new Event(HINT_EVENT));
}
function subscribeHint(cb: () => void) {
  window.addEventListener(HINT_EVENT, cb);
  return () => window.removeEventListener(HINT_EVENT, cb);
}

/**
 * El botón en sí (también lo usa la vista previa de Ajustes): un círculo de
 * 44 px con el logo de Sonora o la chapa elegida, en vidrio o en tu color, y
 * una marca pequeña de filtros para que se entienda para qué sirve.
 */
export function ExploreButtonFace({ prefs, dot }: { prefs: ExploreButtonPrefs; dot?: string | null }) {
  // Si la chapa no carga (ya no existe en el catálogo), se vuelve al logo
  const [broken, setBroken] = useState<string | null>(null);
  const badge = prefs.badge && prefs.badge !== broken ? prefs.badge : null;
  const ink = prefs.color ? inkOn(prefs.color) : "#ffffff";
  return (
    <span
      className={`relative grid size-11 place-items-center rounded-full shadow-[0_8px_24px_rgba(0,0,0,.35)] ${prefs.color ? "" : "glass-strong"}`}
      style={prefs.color ? { background: prefs.color, color: ink } : undefined}
    >
      {badge ? (
        <img src={`/chapas/${encodeURIComponent(badge)}.webp`} alt="" width={34} height={34} className="size-[34px] rounded-full" onError={() => setBroken(badge)} />
      ) : (
        <LogoMark className="size-7" />
      )}
      <span aria-hidden className="absolute -bottom-1 -right-1 grid size-[18px] place-items-center rounded-full bg-white text-black ring-2 ring-black">
        <SlidersHorizontalIcon className="size-2.5" strokeWidth={3} />
      </span>
      {dot !== undefined && dot !== null && (
        <span aria-hidden className="absolute -right-0.5 -top-0.5 size-3.5 rounded-full ring-2 ring-black" style={{ background: dot }} />
      )}
    </span>
  );
}

/**
 * Filtros de Explorar en un botón flotante pequeño (en lugar de la barra de
 * géneros). Se arrastra a donde estorbe menos (se recuerda) y al tocarlo abre
 * los filtros de color y género: en el móvil, una hoja que sube desde abajo;
 * en pantallas grandes, un panel. Lo que está filtrado se ve arriba en chips
 * que se quitan con un toque. Su aspecto se cambia en Ajustes.
 */
export function ExploreFilter({
  genres,
  genre,
  color,
  onGenre,
  onColor,
  onClear,
}: {
  genres: { slug: string; name: string }[];
  genre: string | null;
  color: { key: string; name: string; hex: string } | null;
  onGenre: (slug: string | null) => void;
  onColor: (key: string | null) => void;
  /** Quita los dos filtros a la vez (dos cambios seguidos se pisarían). */
  onClear: () => void;
}) {
  const prefs = useButtonPrefs();
  const [open, setOpen] = useState(false);
  const hintPendingNow = useSyncExternalStore(subscribeHint, hintPending, () => false);
  // Sale un poco después de entrar, para no juntarse con el aviso del lienzo
  const [hintReady, setHintReady] = useState(false);
  useEffect(() => {
    if (!hintPendingNow) return;
    const t = setTimeout(() => setHintReady(true), 2500);
    return () => clearTimeout(t);
  }, [hintPendingNow]);
  const hint = hintPendingNow && hintReady;
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  // Tamaño de Explorar, para colocar el botón y que nunca quede fuera
  useEffect(() => {
    const parent = btn.current?.offsetParent as HTMLElement | null;
    if (!parent) return;
    const ro = new ResizeObserver(() => setBox({ w: parent.clientWidth, h: parent.clientHeight }));
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  // Cerrar con Escape (y devolver el foco al botón)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const maxX = Math.max(MARGIN, (box?.w ?? 0) - SIZE - MARGIN);
  const maxY = Math.max(MARGIN, (box?.h ?? 0) - SIZE - MARGIN);
  const clampX = (x: number) => Math.min(maxX, Math.max(MARGIN, x));
  const clampY = (y: number) => Math.min(maxY, Math.max(MARGIN, y));
  const saved = prefs.pos && box ? { x: clampX(prefs.pos.x * box.w), y: clampY(prefs.pos.y * box.h) } : { x: MARGIN, y: MARGIN };
  const at = live ?? saved;

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: at.x, oy: at.y, moved: false };
    // Se captura ya: un gesto rápido saldría del botón antes de contar como arrastre
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    // Con el dedo hace falta algo más de recorrido: un toque tembloroso no es arrastrar
    if (!d.moved && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 10 : 6)) return;
    if (!d.moved) {
      d.moved = true;
      setOpen(false);
    }
    setLive({ x: clampX(d.ox + dx), y: clampY(d.oy + dy) });
  }
  function onPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.moved && live && box) saveButtonPrefs({ pos: { x: live.x / box.w, y: live.y / box.h } });
    setLive(null);
    // El clic que sigue a un arrastre no abre el panel
    if (d.moved) setTimeout(() => (drag.current = null), 0);
    else drag.current = null;
  }

  function toggle() {
    if (drag.current?.moved) return;
    if (hintPendingNow) dismissHint();
    setOpen((o) => !o);
  }

  const genreName = genres.find((g) => g.slug === genre)?.name ?? null;
  const active = [color?.name, genreName].filter(Boolean).join(" y ");
  const custom = !!color && !EXPLORE_COLORS.some((c) => c.slug === color.key);
  const dot = color ? color.hex : genre ? "#ffffff" : null;
  // El aviso va al lado contrario del botón, para no salirse de la pantalla
  const onRight = !!box && at.x > box.w / 2;
  const onBottom = !!box && at.y > box.h / 2;

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={active ? `Filtros de Explorar: ${active}` : "Filtros de Explorar"}
        title="Filtrar por color o género (arrástralo para moverlo)"
        onClick={toggle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
          setLive(null);
        }}
        className="explore-fab absolute left-0 top-0 z-30 touch-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        style={{
          transform: `translate3d(${at.x}px, ${at.y}px, 0)`,
          opacity: open || live || hint ? 1 : prefs.opacity,
          visibility: box ? undefined : "hidden",
        }}
        data-dragging={live ? "" : undefined}
      >
        <ExploreButtonFace prefs={prefs} dot={dot} />
      </button>

      {/* La primera vez: qué hace el botón */}
      {hint && box && !open && !live && (
        <div
          role="note"
          className="step-in absolute z-30 flex w-max max-w-[min(15rem,calc(100%-5rem))] items-center gap-1 rounded-2xl bg-white py-1.5 pl-3.5 pr-1.5 text-sm font-semibold text-black shadow-[0_10px_30px_rgba(0,0,0,.45)]"
          style={{
            top: onBottom ? undefined : at.y + 2,
            bottom: onBottom ? box.h - at.y - SIZE + 2 : undefined,
            left: onRight ? undefined : at.x + SIZE + 10,
            right: onRight ? box.w - at.x + 10 : undefined,
          }}
        >
          <span>Toca aquí para filtrar por color o género</span>
          <button type="button" onClick={dismissHint} aria-label="Entendido" className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-black/10">
            <XIcon className="size-3.5" />
          </button>
        </div>
      )}

      {/* Lo que está filtrado, a la vista y con un toque para quitarlo */}
      {(color || genreName) && !open && (
        <div role="group" aria-label="Filtros activos" className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center gap-1.5 px-16">
          {color && (
            <button
              type="button"
              onClick={() => onColor(null)}
              aria-label={`Quitar el color ${color.name}`}
              className="pointer-events-auto inline-flex h-9 min-w-0 items-center gap-2 rounded-full bg-black/70 pl-1.5 pr-3 text-sm font-semibold ring-1 ring-white/15 backdrop-blur-xl hover:bg-black/85"
            >
              <span aria-hidden className="size-6 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: color.hex }} />
              <span className="truncate">{color.name}</span>
              <XIcon aria-hidden className="size-3.5 shrink-0 text-white/70" />
            </button>
          )}
          {genreName && (
            <button
              type="button"
              onClick={() => onGenre(null)}
              aria-label={`Quitar el género ${genreName}`}
              className="pointer-events-auto inline-flex h-9 min-w-0 items-center gap-2 rounded-full bg-black/70 px-3 text-sm font-semibold ring-1 ring-white/15 backdrop-blur-xl hover:bg-black/85"
            >
              <span className="truncate">{genreName}</span>
              <XIcon aria-hidden className="size-3.5 shrink-0 text-white/70" />
            </button>
          )}
        </div>
      )}

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[55]">
            {/* Tocar fuera cierra */}
            <button type="button" tabIndex={-1} aria-hidden onClick={() => setOpen(false)} className="absolute inset-0 cursor-default bg-black/55 md:bg-black/25" />
            <div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-label="Filtros de Explorar"
              className="player-in absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-[28px] bg-[#0b0b0b]/95 ring-1 ring-white/10 backdrop-blur-2xl md:inset-x-auto md:bottom-auto md:left-1/2 md:top-24 md:max-h-[calc(100dvh-8rem)] md:w-[30rem] md:-translate-x-1/2 md:rounded-[28px]"
            >
              <div aria-hidden className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/25 md:hidden" />
              <div className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-3 md:pt-5">
                <h2 className="font-display text-2xl">Filtrar Explorar</h2>
                <button
                  type="button"
                  aria-label="Cerrar"
                  data-autofocus
                  onClick={() => setOpen(false)}
                  className="ml-auto grid size-10 place-items-center rounded-full bg-white/[0.07] hover:bg-white/15"
                >
                  <XIcon className="size-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 pb-4">
                <section>
                  <h3 className="text-sm font-semibold">Color de la portada</h3>
                  <p className="mb-3 mt-0.5 text-xs text-white/55">Verás las portadas de ese color o de uno parecido.</p>
                  <div role="group" aria-label="Color de la portada" className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-6">
                    {EXPLORE_COLORS.map((c) => {
                      const on = color?.key === c.slug;
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          aria-pressed={on}
                          onClick={() => onColor(on ? null : c.slug)}
                          className="group flex flex-col items-center gap-1.5 rounded-2xl py-1 text-xs text-white/75 hover:text-white"
                        >
                          <span
                            className={`grid size-11 place-items-center rounded-full transition-transform duration-(--dur-fast) group-hover:scale-105 ${on ? "ring-2 ring-white ring-offset-2 ring-offset-black" : "ring-1 ring-white/25"}`}
                            style={{ background: c.hex, color: inkOn(c.hex) }}
                          >
                            {on && <CheckIcon className="size-5" />}
                          </span>
                          <span className={on ? "font-semibold text-white" : ""}>{c.name}</span>
                        </button>
                      );
                    })}
                    <label className="group flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl py-1 text-xs text-white/75 hover:text-white">
                      <span
                        className={`relative grid size-11 place-items-center overflow-hidden rounded-full transition-transform duration-(--dur-fast) group-hover:scale-105 ${custom ? "ring-2 ring-white ring-offset-2 ring-offset-black" : "ring-1 ring-white/25"}`}
                        style={{ background: custom && color ? color.hex : "conic-gradient(#e5383b, #ffd60a, #2dc653, #3a86ff, #8338ec, #e5383b)" }}
                      >
                        {custom && color && <CheckIcon className="size-5" style={{ color: inkOn(color.hex) }} />}
                        <input
                          type="color"
                          aria-label="Elegir otro color"
                          value={color?.hex ?? "#3a86ff"}
                          onChange={(e) => onColor(e.target.value.slice(1).toLowerCase())}
                          className="absolute inset-0 size-full cursor-pointer opacity-0"
                        />
                      </span>
                      <span className={custom ? "font-semibold text-white" : ""}>Otro</span>
                    </label>
                  </div>
                </section>

                <section>
                  <h3 className="mb-3 text-sm font-semibold">Género</h3>
                  <div role="group" aria-label="Género" className="flex flex-wrap gap-2">
                    {[{ slug: null as string | null, name: "Todos" }, ...genres].map((g) => {
                      const on = (genre ?? null) === g.slug;
                      return (
                        <button
                          key={g.slug ?? "todo"}
                          type="button"
                          aria-pressed={on}
                          onClick={() => onGenre(g.slug)}
                          className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors duration-(--dur-base) ${on ? "bg-white text-black" : "bg-white/[0.07] text-white/80 hover:bg-white/15 hover:text-white"}`}
                        >
                          {g.name}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <Link href="/settings#explorar" className="block text-center text-xs font-semibold text-white/60 underline-offset-4 hover:text-white hover:underline">
                  Personalizar este botón
                </Link>
              </div>

              {/* Acciones siempre a la vista */}
              <div className="flex shrink-0 gap-2 border-t border-white/10 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={onClear}
                  disabled={!genre && !color}
                  className="h-12 shrink-0 rounded-full bg-white/[0.07] px-5 text-sm font-semibold hover:bg-white/15 disabled:opacity-40"
                >
                  Quitar filtros
                </button>
                <button type="button" onClick={() => setOpen(false)} className="h-12 min-w-0 flex-1 truncate rounded-full bg-white px-5 text-sm font-semibold text-black active:scale-[.98]">
                  Ver portadas
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
