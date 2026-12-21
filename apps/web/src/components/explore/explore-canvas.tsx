"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MinusIcon, PlusIcon, LocateFixedIcon } from "lucide-react";
import type { DiscoverTrack, PostView } from "@/lib/types";
import { cover, isCover } from "@/lib/cover";

/**
 * Lienzo infinito para explorar (referencia: apps de inspiración visual).
 * - Se arrastra en cualquier dirección, con inercia (independiente de los fps);
 *   rueda = moverse, Ctrl/pellizco = zoom. Teclado: flechas para moverse, + y -
 *   para el zoom, Inicio para volver al centro y Enter para abrir la ficha del
 *   centro (que se marca al usar el teclado).
 * - Las fichas forman columnas de alturas al azar; el orden se baraja por
 *   columna con una semilla por visita. Cada posición del mundo muestra siempre
 *   lo mismo. Una ficha evita repetir la portada de sus vecinas (arriba, abajo y
 *   a la izquierda): con pocas publicaciones el lienzo ya no parece un eco.
 * - Solo se dibujan las fichas visibles, más un margen extra hacia donde te
 *   mueves (se cargan antes de llegar y no aparecen huecos).
 * - Mientras se mueve, sin sombras ni transiciones (data-moving): más fluido en
 *   móviles lentos.
 * - Al pasar el cursor (o al mantener pulsado en el móvil) se ve título y
 *   artista; la ficha que suena lleva una onda.
 * - La cámara y la semilla se guardan en la sesión (`storageKey`): al volver a
 *   Explorar estás en el mismo sitio, con el mismo zoom y el mismo reparto.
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
/** Columnas que se deciden juntas para no repetir portadas (ver `pick`). */
const BAND = 16;
/** Filas de una columna que se deciden de arriba abajo juntas. */
const ROW_BAND = 12;
/** Mantener pulsado (sin moverse) en el móvil: se ve la información de la ficha. */
const PEEK_MS = 420;

/** Lo que puede ir en una ficha: una publicación o un éxito del proveedor. */
export type ExploreItem = { kind: "post"; post: PostView } | { kind: "track"; track: DiscoverTrack };

function itemImage(it: ExploreItem): string | null {
  return it.kind === "post" ? it.post.imageUrl : it.track.coverUrl;
}
function itemKey(it: ExploreItem): string {
  return it.kind === "post" ? it.post.id : `t:${it.track.provider}:${it.track.providerTrackId}`;
}
/** Dos fichas «se ven igual» si tienen la misma portada (o son lo mismo). */
function lookKey(it: ExploreItem): string {
  return itemImage(it) ?? itemKey(it);
}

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
  item: ExploreItem;
}

/** Entero pseudoaleatorio estable a partir de dos enteros. */
function mix(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

interface Column {
  heights: number[];
  prefix: number[];
  total: number;
  offset: number;
}

/** Alturas de un ciclo de la columna c (al azar según la semilla) y su altura total. */
function columnCycle(c: number, seed: number): Column {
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
 * Elemento «crudo» de la fila `row` de la columna `c`: cada columna recorre la
 * lista en bloques de n, cada bloque barajado por separado (no se repite en su
 * columna hasta pasar por todos).
 */
function rawIndex(c: number, row: number, n: number, seed: number, cache: Map<string, number[]>): number {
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

/** Filas de la columna c que tocan el tramo vertical [y0, y1] del mundo. */
function rowsIn(col: Column, y0: number, y1: number): { row: number; y: number; h: number }[] {
  const out: { row: number; y: number; h: number }[] = [];
  for (let cy = Math.floor((y0 - col.offset) / col.total); ; cy++) {
    const base = col.offset + cy * col.total;
    if (base > y1) break;
    for (let k = 0; k < CYCLE; k++) {
      const ty = base + col.prefix[k]!;
      const th = col.heights[k]!;
      if (ty + th < y0 || ty > y1) continue;
      out.push({ row: cy * CYCLE + k, y: ty, h: th });
    }
  }
  return out;
}

/** Lo ya decidido por posición, por lista y semilla (no se recalcula al arrastrar). */
const PICKS = new WeakMap<ExploreItem[], Map<number, Map<string, number>>>();
function pickCache(items: ExploreItem[], seed: number): Map<string, number> {
  let bySeed = PICKS.get(items);
  if (!bySeed) PICKS.set(items, (bySeed = new Map()));
  let m = bySeed.get(seed);
  if (!m) bySeed.set(seed, (m = new Map()));
  // Un tope por si alguien recorre kilómetros de lienzo
  if (m.size > 50_000) m.clear();
  return m;
}

export function ExploreCanvas({
  items,
  activeKey,
  playing,
  storageKey,
  onOpen,
  onSettle,
}: {
  items: ExploreItem[];
  /** La ficha que suena (modo sonido). */
  activeKey: string | null;
  playing: boolean;
  /** Dónde se guarda la cámara en la sesión (cambia con el filtro de género). */
  storageKey: string;
  onOpen: (item: ExploreItem) => void;
  onSettle?: (item: ExploreItem) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const saved = useMemo(() => readSaved(storageKey), [storageKey]);
  // Semilla por visita (o la guardada: al volver, el mismo reparto)
  const [seed] = useState(() => saved?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]! >>> 1);
  const [size, setSize] = useState({ w: 1200, h: 800 });
  const [cam, setCam] = useState<Camera>(() => saved?.cam ?? { x: 0, y: 0, z: 1 });
  const camRef = useRef(cam);
  useEffect(() => {
    camRef.current = cam;
  }, [cam]);
  const drag = useRef<{ id: number; x: number; y: number; moved: number; t: number; vx: number; vy: number; touch: boolean } | null>(null);
  const pinch = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDist = useRef<number | null>(null);
  const inertia = useRef<number | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hint, setHint] = useState(!saved);
  const [moving, setMoving] = useState(false);
  /** Dirección del último movimiento (para cargar antes hacia allí). */
  const [dir, setDir] = useState({ x: 0, y: 0 });
  /** Ficha mantenida pulsada en el móvil (muestra su información). */
  const [peek, setPeek] = useState<string | null>(null);
  /** Ficha del centro marcada al moverse con el teclado (Enter la abre). */
  const [kbdKey, setKbdKey] = useState<string | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);

  /**
   * Las fichas no se pintan hasta conocer el tamaño real: el primer render
   * suponía 1200×800 y zoom 1, así que el móvil pedía las portadas de 500 px y,
   * al ajustar el zoom (0,62), otra vez las de 320 px (el doble de imágenes).
   * useLayoutEffect: el segundo render ocurre antes de pintar, sin parpadeo.
   */
  const [measured, setMeasured] = useState(false);

  // Tamaño del lienzo; la cámara inicial se centra (salvo que se restaure la guardada)
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setSize({ w: r.width, h: r.height });
    if (!saved) setCam(home(r.width, r.height));
    setMeasured(true);
    return () => ro.disconnect();
  }, [saved]);

  // Guardar cámara y semilla en la sesión (al moverse, con calma, y al salir)
  useEffect(() => {
    const t = setTimeout(() => writeSaved(storageKey, { cam, seed }), 250);
    return () => clearTimeout(t);
  }, [cam, seed, storageKey]);

  const tiles = useMemo<Tile[]>(() => {
    const n = items.length;
    if (!n) return [];
    const perms = new Map<string, number[]>();
    const cols = new Map<number, Column>();
    const col = (c: number) => {
      let v = cols.get(c);
      if (!v) cols.set(c, (v = columnCycle(c, seed)));
      return v;
    };
    const { x, y, z, w, h } = { ...cam, ...size };
    // Margen: media pantalla siempre y una pantalla más hacia donde te mueves
    const mx = w / z;
    const my = h / z;
    const left = -x / z - PITCH - (dir.x > 0 ? mx : mx * 0.15);
    const right = (w - x) / z + PITCH + (dir.x < 0 ? mx : mx * 0.15);
    const top = -y / z - 300 - (dir.y > 0 ? my : my * 0.2);
    const bottom = (h - y) / z + 300 + (dir.y < 0 ? my : my * 0.2);
    /**
     * Elemento de una posición, evitando repetir la portada de las vecinas:
     * ±2 filas en su columna y las dos columnas de la izquierda. Las columnas se
     * deciden de izquierda a derecha en franjas de BAND columnas, mirando el valor
     * FINAL de las de la izquierda (exacto dentro de la franja). Depende solo de
     * la posición en el mundo, así que es estable al moverse, y se guarda entre
     * pintados (no se recalcula al arrastrar).
     */
    const cache = pickCache(items, seed);
    const pick = (c: number, row: number, y: number, h: number): number => {
      const mk = `${c}:${row}`;
      const hit = cache.get(mk);
      if (hit !== undefined) return hit;
      let idx = rawIndex(c, row, n, seed, perms);
      if (n > 3) {
        const near = new Set<string>();
        // En su columna: las de arriba ya decididas (de arriba abajo, en tramos de
        // ROW_BAND filas) y las de abajo «crudas» (cuando les toque, mirarán esta)
        const cc = col(c);
        for (const dr of [-2, -1]) {
          const rr = row + dr;
          if (Math.floor(rr / ROW_BAND) !== Math.floor(row / ROW_BAND)) {
            near.add(lookKey(items[rawIndex(c, rr, n, seed, perms)]!));
            continue;
          }
          const cy = Math.floor(rr / CYCLE);
          const k = rr - cy * CYCLE;
          near.add(lookKey(items[pick(c, rr, cc.offset + cy * cc.total + cc.prefix[k]!, cc.heights[k]!)]!));
        }
        for (const dr of [1, 2]) near.add(lookKey(items[rawIndex(c, row + dr, n, seed, perms)]!));
        const band = Math.floor(c / BAND) * BAND;
        for (const dc of [1, 2]) {
          const lc = c - dc;
          for (const l of rowsIn(col(lc), y - 260, y + h + 260))
            near.add(lookKey(items[lc >= band ? pick(lc, l.row, l.y, l.h) : rawIndex(lc, l.row, n, seed, perms)]!));
        }
        for (let k = 0; k < Math.min(n, 12) && near.has(lookKey(items[idx]!)); k++) idx = (idx + 1 + (mix(c, row) % 3)) % n;
      }
      cache.set(mk, idx);
      return idx;
    };
    const out: Tile[] = [];
    for (let c = Math.floor(left / PITCH); c <= Math.ceil(right / PITCH); c++) {
      for (const r of rowsIn(col(c), top, bottom)) {
        out.push({ key: `${c}:${r.row}`, x: c * PITCH, y: r.y, h: r.h, item: items[pick(c, r.row, r.y, r.h)]! });
      }
    }
    return out;
  }, [cam, size, items, seed, dir]);

  /** Ficha más cercana al centro de la pantalla (si `onlyPosts`, solo publicaciones: las que pueden sonar). */
  const centerTile = useCallback((onlyPosts = false): Tile | null => {
    const { x, y, z } = camRef.current;
    const cx = (size.w / 2 - x) / z;
    const cy = (size.h / 2 - y) / z;
    let best: Tile | null = null;
    let bestD = Infinity;
    for (const t of tiles) {
      if (onlyPosts && t.item.kind !== "post") continue;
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
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      setMoving(false);
      if (!onSettle) return;
      // Modo sonido: suena la publicación más cercana (los éxitos del proveedor no suenan en el lienzo)
      const t = centerTile(true);
      if (t) {
        setSettledKey(t.key);
        onSettle(t.item);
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

  const move = useCallback((dx: number, dy: number) => {
    setMoving(true);
    if (Math.abs(dx) + Math.abs(dy) > 2) setDir({ x: Math.sign(Math.round(dx)), y: Math.sign(Math.round(dy)) });
    setCam((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
  }, []);

  const zoomAt = useCallback((factor: number, px: number, py: number) => {
    setCam((c) => {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.z * factor));
      const k = z / c.z;
      return { z, x: px - (px - c.x) * k, y: py - (py - c.y) * k };
    });
  }, []);

  const tileUnder = (cx: number, cy: number) =>
    (document.elementFromPoint(cx, cy) as HTMLElement | null)?.closest<HTMLElement>("[data-tile]")?.dataset.tile ?? null;

  function onPointerDown(e: React.PointerEvent) {
    stopInertia();
    setKbdKey(null);
    pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current.size === 1) {
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now(), vx: 0, vy: 0, touch: e.pointerType !== "mouse" };
      // Mantener pulsado sin moverse (móvil): ver título y artista
      if (e.pointerType !== "mouse") {
        const key = tileUnder(e.clientX, e.clientY);
        peekTimer.current = setTimeout(() => key && setPeek(key), PEEK_MS);
      }
    } else {
      drag.current = null;
      pinchDist.current = null;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pinch.current.has(e.pointerId)) pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current.size === 2) {
      const [a, b] = [...pinch.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinchDist.current) {
        const rect = host.current!.getBoundingClientRect();
        setMoving(true);
        zoomAt(d / pinchDist.current, (a!.x + b!.x) / 2 - rect.left, (a!.y + b!.y) / 2 - rect.top);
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
    // Velocidad suavizada: un evento suelto no decide la inercia
    d.vx = d.vx * 0.6 + (dx / dt) * 0.4;
    d.vy = d.vy * 0.6 + (dy / dt) * 0.4;
    d.x = e.clientX;
    d.y = e.clientY;
    d.t = now;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.moved > 6 && peekTimer.current) {
      clearTimeout(peekTimer.current);
      peekTimer.current = null;
      setPeek(null);
    }
    if (d.moved > 4 && hint) setHint(false);
    move(dx, dy);
  }

  function onPointerUp(e: React.PointerEvent) {
    pinch.current.delete(e.pointerId);
    if (pinch.current.size < 2) pinchDist.current = null;
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = null;
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (peek) {
      // Fue «mantener pulsado»: solo mirar, no abrir
      setPeek(null);
      return;
    }
    if (d.moved < 6) {
      // Fue un toque: abrir la ficha bajo el dedo
      const id = tileUnder(e.clientX, e.clientY);
      const t = tiles.find((x) => x.key === id);
      if (t) onOpen(t.item);
      return;
    }
    // Si el dedo se paró antes de soltar, no hay inercia
    if (performance.now() - d.t > 90) return;
    // Inercia que frena igual a 60 o a 120 fps
    let vx = Math.max(-4, Math.min(4, d.vx));
    let vy = Math.max(-4, Math.min(4, d.vy));
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(48, now - last);
      last = now;
      const decay = Math.pow(0.94, dt / 16.67);
      vx *= decay;
      vy *= decay;
      if (Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) return stopInertia();
      move(vx * dt, vy * dt);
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
        setMoving(true);
        zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        move(-e.deltaX, -e.deltaY);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, move]);

  function onKeyDown(e: React.KeyboardEvent) {
    const step = 160;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      setHint(false);
      move(m[0], m[1]);
      // Tras moverse, se marca la ficha del centro (Enter la abre)
      requestAnimationFrame(() => setKbdKey(centerTile()?.key ?? null));
    } else if (e.key === "Enter" || e.key === " ") {
      const t = tiles.find((x) => x.key === kbdKey) ?? centerTile();
      if (t) {
        e.preventDefault();
        onOpen(t.item);
      }
    } else if (e.key === "+" || e.key === "=") zoomAt(1.2, size.w / 2, size.h / 2);
    else if (e.key === "-") zoomAt(1 / 1.2, size.w / 2, size.h / 2);
    else if (e.key === "Home") {
      e.preventDefault();
      setCam(home(size.w, size.h));
    }
  }

  const kbdTile = kbdKey ? tiles.find((t) => t.key === kbdKey) : null;

  return (
    <div
      ref={host}
      role="application"
      aria-label="Lienzo para explorar música. Flechas para moverte, Enter para abrir la ficha del centro, más y menos para el zoom. Para recorrerlo con lector de pantalla, usa la vista de lista."
      aria-describedby={kbdTile ? "explorar-centro" : undefined}
      tabIndex={0}
      data-moving={moving || undefined}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(e) => peek && e.preventDefault()}
      className="explore-canvas relative h-full w-full cursor-grab touch-none select-none overflow-hidden outline-none active:cursor-grabbing"
    >
      {kbdTile && (
        <p id="explorar-centro" className="sr-only" aria-live="polite">
          En el centro: {kbdTile.item.kind === "post" ? kbdTile.item.post.song.title : kbdTile.item.track.title}. Pulsa Enter para abrir.
        </p>
      )}
      <div className="absolute left-0 top-0 origin-top-left will-change-transform" style={{ transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.z})` }}>
        {measured && tiles.map((t, i) => {
          const it = t.item;
          const img = itemImage(it);
          const title = it.kind === "post" ? it.post.song.title : it.track.title;
          const artists = it.kind === "post" ? it.post.song.artists.map((a) => a.name).join(", ") : it.track.artistNames.join(", ");
          const sounding = it.kind === "post" && itemKey(it) === activeKey && t.key === settledKey;
          const focused = t.key === kbdKey;
          const peeking = t.key === peek;
          return (
            <div
              key={t.key}
              data-tile={t.key}
              data-peek={peeking || undefined}
              className={`explore-tile group absolute overflow-hidden rounded-[22px] bg-white/[0.04] ring-1 ${sounding || focused ? "ring-2 ring-white shadow-[0_0_60px_-10px_rgb(255_255_255/0.45)]" : "ring-white/10"}`}
              style={{ left: t.x, top: t.y, width: TILE_W, height: t.h }}
            >
              {img ? (
                <img
                  src={cover(img, 500)}
                  // Según el tamaño real en pantalla (zoom y densidad incluidos):
                  // alejado se piden portadas pequeñas, acercado las grandes
                  srcSet={isCover(img) ? [160, 320, 500, 1000].map((w) => `${cover(img, w)} ${w}w`).join(", ") : undefined}
                  sizes={`${Math.round(TILE_W * cam.z)}px`}
                  alt=""
                  draggable={false}
                  // Las primeras fichas son lo que se ve al abrir: sin esperar
                  loading={i < 8 ? "eager" : "lazy"}
                  decoding="async"
                  fetchPriority={i < 4 ? "high" : undefined}
                  className="pointer-events-none h-full w-full object-cover"
                />
              ) : (
                <div className="aurora h-full w-full" />
              )}
              {it.kind === "track" && (
                <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-sm">Éxito en Deezer</span>
              )}
              {sounding && playing && (
                <span aria-hidden className="explore-wave pointer-events-none absolute right-2 top-2 flex h-7 items-end gap-[3px] rounded-full bg-black/55 px-2.5 py-1.5 backdrop-blur-sm">
                  {[0, 1, 2, 3].map((k) => (
                    <span key={k} className="w-[3px] rounded-full bg-white" style={{ animationDelay: `${k * 120}ms` }} />
                  ))}
                </span>
              )}
              <div className="explore-info pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-3 pt-10">
                <div className="truncate text-sm font-semibold">{title}</div>
                <div className="truncate text-xs text-white/70">{artists}</div>
              </div>
            </div>
          );
        })}
      </div>

      {hint && items.length > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 rounded-full px-5 py-2.5 text-sm text-white/85 glass-strong">
          Arrastra para moverte. Toca una portada para verla.
        </div>
      )}

      <div className="absolute right-4 top-20 flex flex-col gap-1 rounded-2xl p-1 glass-strong">
        <button type="button" aria-label="Acercar" onClick={() => zoomAt(1.25, size.w / 2, size.h / 2)} className="grid size-9 place-items-center rounded-xl hover:bg-white/10">
          <PlusIcon className="size-4" />
        </button>
        <button type="button" aria-label="Alejar" onClick={() => zoomAt(1 / 1.25, size.w / 2, size.h / 2)} className="grid size-9 place-items-center rounded-xl hover:bg-white/10">
          <MinusIcon className="size-4" />
        </button>
        <button type="button" aria-label="Volver al centro" onClick={() => setCam(home(size.w, size.h))} className="grid size-9 place-items-center rounded-xl hover:bg-white/10">
          <LocateFixedIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}

// ───────────── Cámara guardada en la sesión ─────────────

interface Saved {
  cam: Camera;
  seed: number;
}

function readSaved(key: string): Saved | null {
  if (typeof window === "undefined") return null;
  try {
    const v = JSON.parse(window.sessionStorage.getItem(key) ?? "null") as Saved | null;
    const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n);
    // Un valor manipulado o viejo no rompe el lienzo: se descarta
    if (!v || !ok(v.seed) || !ok(v.cam?.x) || !ok(v.cam?.y) || !ok(v.cam?.z)) return null;
    return { seed: v.seed >>> 0, cam: { x: v.cam.x, y: v.cam.y, z: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.cam.z)) } };
  } catch {
    return null;
  }
}

function writeSaved(key: string, s: Saved) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(s));
  } catch {
    // sin almacenamiento: no se recuerda, sin más
  }
}
