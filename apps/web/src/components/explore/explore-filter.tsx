"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckIcon, XIcon } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { EXPLORE_COLORS, inkOn, saveButtonPrefs, useButtonPrefs, type ExploreButtonPrefs } from "@/lib/explore-button";

const SIZE = 44;
const MARGIN = 12;

/**
 * El botón en sí (también lo usa la vista previa de Ajustes): un círculo de
 * 44 px con el logo de Sonora o la chapa elegida, en vidrio o en tu color.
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
      {dot !== undefined && dot !== null && (
        <span aria-hidden className="absolute -right-0.5 -top-0.5 size-3.5 rounded-full ring-2 ring-black" style={{ background: dot }} />
      )}
    </span>
  );
}

/**
 * Filtros de Explorar en un botón flotante pequeño (en lugar de la barra de
 * géneros). Se arrastra a donde estorbe menos (se recuerda) y al tocarlo abre
 * el panel de género y color. Su aspecto se cambia en Ajustes.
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

  // Cerrar con Escape o tocando fuera
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
    };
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
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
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

  const active = [genres.find((g) => g.slug === genre)?.name, color?.name].filter(Boolean).join(" y ");
  const custom = !!color && !EXPLORE_COLORS.some((c) => c.slug === color.key);
  const dot = color ? color.hex : genre ? "#ffffff" : null;

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={active ? `Filtros de Explorar: ${active}` : "Filtros de Explorar"}
        title="Filtrar por género o color (arrástralo para moverlo)"
        onClick={() => {
          if (drag.current?.moved) return;
          setOpen((o) => !o);
        }}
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
          opacity: open || live ? 1 : prefs.opacity,
          visibility: box ? undefined : "hidden",
        }}
        data-dragging={live ? "" : undefined}
      >
        <ExploreButtonFace prefs={prefs} dot={dot} />
      </button>

      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Filtros de Explorar"
          className="step-in absolute inset-x-3 top-3 z-40 mx-auto max-h-[calc(100%-7rem)] max-w-md space-y-4 overflow-y-auto rounded-[28px] bg-black/80 p-4 backdrop-blur-2xl glass-strong"
        >
          <div className="flex items-center gap-2">
            <h2 className="font-display text-2xl">Filtros</h2>
            {(genre || color) && (
              <button
                type="button"
                onClick={onClear}
                className="ml-auto rounded-full px-3 py-1.5 text-sm font-semibold text-white/70 hover:bg-white/10 hover:text-white"
              >
                Quitar filtros
              </button>
            )}
            <button
              type="button"
              aria-label="Cerrar"
              data-autofocus
              onClick={() => setOpen(false)}
              className={`grid size-9 place-items-center rounded-full bg-white/[0.07] hover:bg-white/15 ${genre || color ? "" : "ml-auto"}`}
            >
              <XIcon className="size-4" />
            </button>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-white/65">Color de la portada</h3>
            <div role="group" aria-label="Color de la portada" className="flex flex-wrap items-center gap-2">
              {EXPLORE_COLORS.map((c) => {
                const on = color?.key === c.slug;
                return (
                  <button
                    key={c.slug}
                    type="button"
                    aria-pressed={on}
                    aria-label={c.name}
                    title={c.name}
                    onClick={() => onColor(on ? null : c.slug)}
                    className={`grid size-8 place-items-center rounded-full transition-transform duration-(--dur-fast) hover:scale-110 ${on ? "ring-2 ring-white ring-offset-2 ring-offset-black" : "ring-1 ring-white/25"}`}
                    style={{ background: c.hex, color: inkOn(c.hex) }}
                  >
                    {on && <CheckIcon className="size-4" />}
                  </button>
                );
              })}
              <label
                title="Otro color"
                className={`relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full ${custom ? "ring-2 ring-white ring-offset-2 ring-offset-black" : "ring-1 ring-white/25"}`}
                style={{ background: custom && color ? color.hex : "conic-gradient(#e5383b, #ffd60a, #2dc653, #3a86ff, #8338ec, #e5383b)" }}
              >
                <span className="sr-only">Otro color</span>
                <input
                  type="color"
                  value={color?.hex ?? "#3a86ff"}
                  onChange={(e) => onColor(e.target.value.slice(1).toLowerCase())}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            </div>
            <p className="mt-2 text-xs text-white/55">Muestra las portadas de ese color o de uno parecido.</p>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-white/65">Género</h3>
            <div role="group" aria-label="Género" className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
              {[{ slug: null as string | null, name: "Todos" }, ...genres].map((g) => {
                const on = (genre ?? null) === g.slug;
                return (
                  <button
                    key={g.slug ?? "todo"}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onGenre(g.slug)}
                    className={`h-8 shrink-0 rounded-full px-3.5 text-sm font-semibold transition-colors duration-(--dur-base) ${on ? "bg-white text-black" : "bg-white/[0.07] text-white/75 hover:bg-white/15 hover:text-white"}`}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>

          <Link href="/settings#explorar" className="block text-center text-xs font-semibold text-white/60 underline-offset-4 hover:text-white hover:underline">
            Personalizar este botón
          </Link>
        </div>
      )}
    </>
  );
}
