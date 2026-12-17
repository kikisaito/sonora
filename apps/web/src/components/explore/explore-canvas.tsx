"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MinusIcon, PlusIcon, LocateFixedIcon } from "lucide-react";
import type { PostView } from "@/lib/types";
import { cover, isCover } from "@/lib/cover";

/**
 * Lienzo infinito para explorar (referencia: apps de inspiración visual).
 * - Se arrastra en cualquier dirección, con inercia; rueda = moverse,
 *   Ctrl/pellizco = zoom. Flechas del teclado para moverse.
 * - Las fichas forman columnas de alturas al azar; el orden de los posts se
 *   baraja por columna con una semilla nueva en cada visita, así que no hay
 *   diagonales ni patrones. Dentro de una visita, cada posición del mundo
 *   muestra siempre el mismo post (al volver a pasar por ahí no cambia).
 * - Solo se dibujan las fichas visibles (virtualización).
 * - onSettle(post) se llama cuando el lienzo se queda quieto, con el post más
 *   cercano al centro: es lo que usa el «modo sonido».
 */

const TILE_W = 232;
const GAP = 14;
const PITCH = TILE_W + GAP;
/** Fichas por ciclo de alturas de una columna (largo: el ciclo no se nota). */
const CYCLE = 31;
const MIN_RATIO = 0.74;
const MAX_RATIO = 1.36;
const MIN_ZOOM = 0.42;
const MAX_ZOOM = 2.2;

interface Camera {
  x: number; // desplazamiento en píxeles de pantalla
  y: number;
  z: number; // zoom
}

/** Cámara inicial: en pantallas pequeñas, más alejada (caben 2–3 columnas). */
function home(w: number, h: number): Camera {
  const z = w < 640 ? 0.62 : 1;
  return { x: w / 2 - PITCH * 2.5 * z, y: h / 2 - 300 * z, z };
}

interface Tile {
  key: string;
  x: number;
  y: number;
  h: number;
  post: PostView;
}

/** Entero pseudoaleatorio estable a partir de dos enteros. */
function mix(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Alturas de un ciclo de la columna c (al azar según la semilla) y su altura total. */
function columnCycle(
  c: number,
  seed: number,
): { heights: number[]; prefix: number[]; total: number; offset: number } {
  const heights: number[] = [];
  const prefix: number[] = [];
  let acc = 0;
  for (let k = 0; k < CYCLE; k++) {
    const r = mix(mix(c, seed), k) / 0xffffffff;
    const h = Math.round(TILE_W * (MIN_RATIO + r * (MAX_RATIO - MIN_RATIO)));
    prefix.push(acc);
    heights.push(h);
    acc += h + GAP;
  }
  return { heights, prefix, total: acc, offset: -(mix(c, seed ^ 3) % 260) };
}

/** Orden barajado (Fisher-Yates con semilla) de 0..n-1. */
function shuffled(n: number, seed: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = mix(seed, i) % (i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Post de la fila `row` de la columna `c`: cada columna recorre los posts en
 * bloques de n, cada bloque barajado por separado. Así un post no se repite en
 * su columna hasta pasar por todos, y al unir dos bloques se evita que el mismo
 * quede pegado.
 */
function postIndex(
  c: number,
  row: number,
  n: number,
  seed: number,
  cache: Map<string, number[]>,
): number {
  if (n === 1) return 0;
  const block = Math.floor(row / n);
  const perm = (b: number) => {
    const k = `${c}:${b}`;
    let p = cache.get(k);
    if (!p) {
      p = shuffled(n, mix(mix(c, b), seed));
      cache.set(k, p);
    }
    return p;
  };
  const cur = perm(block);
  const pos = row - block * n;
  // Si el primero del bloque coincide con el último del anterior, se cambian los dos primeros
  if (cur[0] === perm(block - 1)[n - 1]) {
    if (pos === 0) return cur[1]!;
    if (pos === 1) return cur[0]!;
  }
  return cur[pos]!;
}

export function ExploreCanvas({
  posts,
  activeId,
  onOpen,
  onSettle,
}: {
  posts: PostView[];
  activeId: string | null;
  onOpen: (post: PostView) => void;
  onSettle?: (post: PostView) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  // Semilla nueva en cada visita: el reparto cambia cada vez que entras a Explorar
  const [seed] = useState(
    () => crypto.getRandomValues(new Uint32Array(1))[0]! >>> 1,
  );
  const [size, setSize] = useState({ w: 1200, h: 800 });
  const [cam, setCam] = useState<Camera>({ x: 0, y: 0, z: 1 });
  const camRef = useRef(cam);
  useEffect(() => {
    camRef.current = cam;
  }, [cam]);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    moved: number;
    t: number;
    vx: number;
    vy: number;
  } | null>(null);
  const pinch = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDist = useRef<number | null>(null);
  const inertia = useRef<number | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hint, setHint] = useState(true);
  /** Ficha que quedó en el centro al pararse (la que suena en modo sonido). */
  const [settledKey, setSettledKey] = useState<string | null>(null);

  // Tamaño del lienzo y cámara inicial centrada
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setCam(home(r.width, r.height));
    return () => ro.disconnect();
  }, []);

  const tiles = useMemo<Tile[]>(() => {
    if (!posts.length) return [];
    const perms = new Map<string, number[]>();
    const { x, y, z, w, h } = { ...cam, ...size };
    const left = -x / z - PITCH;
    const right = (w - x) / z + PITCH;
    const top = -y / z - 400;
    const bottom = (h - y) / z + 400;
    const out: Tile[] = [];
    for (let c = Math.floor(left / PITCH); c <= Math.ceil(right / PITCH); c++) {
      const col = columnCycle(c, seed);
      const startCycle = Math.floor((top - col.offset) / col.total);
      for (let cy = startCycle; ; cy++) {
        const base = col.offset + cy * col.total;
        if (base > bottom) break;
        for (let k = 0; k < CYCLE; k++) {
          const ty = base + col.prefix[k]!;
          const th = col.heights[k]!;
          if (ty + th < top || ty > bottom) continue;
          const row = cy * CYCLE + k;
          const idx = postIndex(c, row, posts.length, seed, perms);
          out.push({
            key: `${c}:${cy}:${k}`,
            x: c * PITCH,
            y: ty,
            h: th,
            post: posts[idx]!,
          });
        }
      }
    }
    return out;
  }, [cam, size, posts, seed]);

  /** Ficha más cercana al centro de la pantalla. */
  const centerTile = useCallback((): Tile | null => {
    const { x, y, z } = camRef.current;
    const cx = (size.w / 2 - x) / z;
    const cy = (size.h / 2 - y) / z;
    let best: Tile | null = null;
    let bestD = Infinity;
    for (const t of tiles) {
      const d = Math.hypot(t.x + TILE_W / 2 - cx, t.y + t.h / 2 - cy);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }, [tiles, size]);

  // «Quieto» = 450 ms sin movimiento
  useEffect(() => {
    if (!onSettle) return;
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const t = centerTile();
      if (t) {
        setSettledKey(t.key);
        onSettle(t.post);
      }
    }, 450);
    return () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    };
  }, [cam, onSettle, centerTile]);

  const stopInertia = () => {
    if (inertia.current) cancelAnimationFrame(inertia.current);
    inertia.current = null;
  };

  const zoomAt = useCallback((factor: number, px: number, py: number) => {
    setCam((c) => {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.z * factor));
      const k = z / c.z;
      return { z, x: px - (px - c.x) * k, y: py - (py - c.y) * k };
    });
  }, []);

  function onPointerDown(e: React.PointerEvent) {
    stopInertia();
    pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current.size === 1) {
      drag.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: 0,
        t: performance.now(),
        vx: 0,
        vy: 0,
      };
    } else {
      drag.current = null;
      pinchDist.current = null;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pinch.current.has(e.pointerId))
      pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current.size === 2) {
      const [a, b] = [...pinch.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinchDist.current) {
        const rect = host.current!.getBoundingClientRect();
        zoomAt(
          d / pinchDist.current,
          (a!.x + b!.x) / 2 - rect.left,
          (a!.y + b!.y) / 2 - rect.top,
        );
      }
      pinchDist.current = d;
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const now = performance.now();
    const dt = Math.max(1, now - d.t);
    d.vx = dx / dt;
    d.vy = dy / dt;
    d.x = e.clientX;
    d.y = e.clientY;
    d.t = now;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.moved > 4 && hint) setHint(false);
    setCam((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
  }

  function onPointerUp(e: React.PointerEvent) {
    pinch.current.delete(e.pointerId);
    if (pinch.current.size < 2) pinchDist.current = null;
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.moved < 6) {
      // Fue un toque: abrir la ficha bajo el dedo
      const id = (
        document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      )?.closest<HTMLElement>("[data-tile]")?.dataset.tile;
      const t = tiles.find((x) => x.key === id);
      if (t) onOpen(t.post);
      return;
    }
    // Inercia
    let vx = d.vx * 16;
    let vy = d.vy * 16;
    const step = () => {
      vx *= 0.93;
      vy *= 0.93;
      if (Math.abs(vx) < 0.3 && Math.abs(vy) < 0.3) return stopInertia();
      setCam((c) => ({ ...c, x: c.x + vx, y: c.y + vy }));
      inertia.current = requestAnimationFrame(step);
    };
    inertia.current = requestAnimationFrame(step);
  }

  // Rueda: moverse; con Ctrl (o pellizco de trackpad) hacer zoom. Listener no pasivo.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopInertia();
      setHint(false);
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        zoomAt(
          Math.exp(-e.deltaY * 0.0025),
          e.clientX - rect.left,
          e.clientY - rect.top,
        );
      } else {
        setCam((c) => ({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  function onKeyDown(e: React.KeyboardEvent) {
    const step = 120;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      setCam((c) => ({ ...c, x: c.x + m[0], y: c.y + m[1] }));
    } else if (e.key === "+" || e.key === "=")
      zoomAt(1.2, size.w / 2, size.h / 2);
    else if (e.key === "-") zoomAt(1 / 1.2, size.w / 2, size.h / 2);
  }

  return (
    <div
      ref={host}
      role="application"
      aria-label="Lienzo para explorar música. Arrastra o usa las flechas para moverte."
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="relative h-full w-full cursor-grab touch-none select-none overflow-hidden outline-none active:cursor-grabbing"
    >
      <div
        className="absolute left-0 top-0 origin-top-left will-change-transform"
        style={{
          transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.z})`,
        }}
      >
        {tiles.map((t, i) => {
          const active = t.post.id === activeId && t.key === settledKey;
          return (
            <div
              key={t.key}
              data-tile={t.key}
              className={`group absolute overflow-hidden rounded-[22px] bg-white/[0.04] ring-1 transition-[box-shadow] ${active ? "ring-2 ring-white shadow-[0_0_60px_-10px_rgb(255_255_255/0.45)]" : "ring-white/10"}`}
              style={{ left: t.x, top: t.y, width: TILE_W, height: t.h }}
            >
              {t.post.imageUrl ? (
                <img
                  src={cover(t.post.imageUrl, 500)}
                  // El navegador elige según el tamaño real en pantalla (zoom incluido)
                  srcSet={isCover(t.post.imageUrl) ? [160, 320, 500].map((w) => `${cover(t.post.imageUrl, w)} ${w}w`).join(", ") : undefined}
                  sizes={`${Math.round(TILE_W * cam.z)}px`}
                  alt=""
                  draggable={false}
                  // Las primeras fichas son lo que se ve al abrir: sin esperar
                  loading={i < 8 ? "eager" : "lazy"}
                  fetchPriority={i < 4 ? "high" : undefined}
                  className="pointer-events-none h-full w-full object-cover"
                />
              ) : (
                <div className="aurora h-full w-full" />
              )}
              <div className="pointer-events-none absolute inset-x-2 bottom-2 rounded-xl px-3 py-2 opacity-0 transition-opacity group-hover:opacity-100 glass-strong">
                <div className="truncate text-sm font-semibold">
                  {t.post.song.title}
                </div>
                <div className="truncate text-xs text-white/65">
                  {t.post.song.artists.map((a) => a.name).join(", ")}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {hint && posts.length > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded-full px-5 py-2.5 text-sm text-white/85 glass-strong">
          Arrastra para moverte. Toca una portada para verla.
        </div>
      )}

      <div className="absolute right-4 top-4 flex flex-col gap-1 rounded-2xl p-1 glass-strong">
        <button
          type="button"
          aria-label="Acercar"
          onClick={() => zoomAt(1.25, size.w / 2, size.h / 2)}
          className="grid size-9 place-items-center rounded-xl hover:bg-white/10"
        >
          <PlusIcon className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Alejar"
          onClick={() => zoomAt(1 / 1.25, size.w / 2, size.h / 2)}
          className="grid size-9 place-items-center rounded-xl hover:bg-white/10"
        >
          <MinusIcon className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Volver al centro"
          onClick={() => setCam(home(size.w, size.h))}
          className="grid size-9 place-items-center rounded-xl hover:bg-white/10"
        >
          <LocateFixedIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}
