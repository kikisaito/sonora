"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon, SlidersHorizontalIcon, Trash2Icon, PencilIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { ProfileSpace, SpaceTileInput } from "@/lib/types";
import { SpaceGrid, SpaceHeader, SpaceTileView, spanClass } from "./space-tile";
import { lazyPart } from "@/lib/lazy-part";
import { PILL, TEXT_LIMIT, toDraft, type Draft } from "./space-draft";

const AddTile = lazyPart(() => import("./space-dialogs").then((m) => m.AddTile));
const AdjustTile = lazyPart(() => import("./space-dialogs").then((m) => m.AdjustTile));
const EditText = lazyPart(() => import("./space-dialogs").then((m) => m.EditText));

const GLIDE = { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } as const;

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Ondas de agua donde cae la ficha (del color que eligió la persona; si no, blancas). */
function ripple(x: number, y: number, color: string | null) {
  if (reduceMotion()) return;
  for (const [delay, size] of [[0, 260], [140, 380]] as const) {
    const r = document.createElement("span");
    r.className = "space-ripple";
    r.setAttribute("aria-hidden", "true");
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    r.style.width = r.style.height = `${size}px`;
    r.style.animationDelay = `${delay}ms`;
    r.style.setProperty("--ripple", color ?? "#ffffff");
    r.style.opacity = "0";
    document.body.appendChild(r);
    r.addEventListener("animationend", () => r.remove(), { once: true });
    window.setTimeout(() => r.remove(), 1500);
  }
}

/** Al caer, la gota se asienta con un temblor de gelatina. */
function wobble(el: HTMLElement) {
  if (reduceMotion()) return;
  el.style.transform = "";
  el.animate(
    [
      { transform: "scale(1.07, 0.93)" },
      { transform: "scale(0.96, 1.05)" },
      { transform: "scale(1.02, 0.98)" },
      { transform: "scale(0.995, 1.005)" },
      { transform: "scale(1, 1)" },
    ],
    { duration: 620, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

/** La ficha soltada aterriza en su hueco con suavidad. */
function land(el: HTMLElement) {
  const from = el.style.translate || "0px 0px";
  el.style.translate = "";
  el.animate([{ translate: from }, { translate: "0px 0px" }], GLIDE);
}

/** Space de un perfil: se ve como mosaico; su dueño puede agregar y editar. */
export function SpaceEditor({ username, space, isMe }: { username: string; space: ProfileSpace; isMe: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [adjusting, setAdjusting] = useState<number | null>(null);
  const [editingText, setEditingText] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saving, setSaving] = useState(false);
  const tiles = editing ? drafts : space.tiles.map(toDraft);

  async function save(next: Draft[]) {
    setSaving(true);
    try {
      const saved = await api<ProfileSpace>("/api/me/space", { method: "PUT", body: { tiles: next.map((d) => d.input) } });
      qc.setQueryData(["space", username], saved);
      setEditing(false);
      toast.success("Space guardado");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function startEditing() {
    setDrafts(space.tiles.map(toDraft));
    setLiftedKey(null);
    setEditing(true);
  }

  // ── Mover y cambiar de tamaño arrastrando (solo al editar) ──
  const els = useRef(new Map<string, HTMLDivElement>());
  const drag = useRef<{ key: string; dx: number; dy: number; x: number; y: number; over: string | null } | null>(null);
  const resize = useRef<{ key: string; x: number; y: number; cols: number; rows: number; stepX: number; stepY: number } | null>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [resizeKey, setResizeKey] = useState<string | null>(null);

  // ── Mantener presionada una ficha (dueño): entra al modo edición y la ficha
  // queda «en la mano» para arrastrarla en el mismo gesto (móvil y web) ──
  const HOLD_MS = 450;
  const hold = useRef<{ timer: number; index: number; pointerId: number; x: number; y: number } | null>(null);
  const handoff = useRef<{ index: number; pointerId: number; x: number; y: number } | null>(null);
  const swallowClick = useRef(false);
  const [holding, setHolding] = useState<number | null>(null);
  // Ficha que se cogió manteniendo presionado: hasta soltarla conserva el mismo
  // contenido que en la vista normal (el toque sigue dirigido a ese elemento y,
  // si se reemplazara, el navegador desplazaría la página en vez de arrastrar)
  const [heldKey, setHeldKey] = useState<string | null>(null);
  // Ficha «levantada» tras mantener presionado en el móvil cuando el navegador
  // no deja seguir el mismo gesto: queda resaltada hasta el siguiente toque
  const [liftedKey, setLiftedKey] = useState<string | null>(null);

  function cancelHold() {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
    setHolding(null);
  }
  function onHoldStart(e: React.PointerEvent, index: number) {
    if (!isMe || editing || (e.pointerType === "mouse" && e.button !== 0)) return;
    const { pointerId, clientX: x, clientY: y } = e;
    cancelHold();
    setHolding(index);
    const timer = window.setTimeout(() => {
      const h = hold.current;
      hold.current = null;
      setHolding(null);
      if (!h) return;
      swallowClick.current = true;
      navigator.vibrate?.(15);
      handoff.current = { index, pointerId, x: h.x, y: h.y };
      startEditing();
    }, HOLD_MS);
    hold.current = { timer, index, pointerId, x, y };
  }
  function onHoldMove(e: React.PointerEvent) {
    const h = hold.current;
    if (!h) return;
    // Si el dedo se mueve antes de tiempo, es que quiere desplazarse por la página
    if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 8) cancelHold();
  }
  /** Ya en modo edición: la ficha presionada pasa a seguir al mismo dedo o ratón. */
  function pickUpHeld(current: Draft[]) {
    const h = handoff.current;
    if (!h) return;
    handoff.current = null;
    const d = current[h.index];
    const el = d && els.current.get(d.key);
    if (!d || !el) return;
    try {
      el.setPointerCapture(h.pointerId);
    } catch {
      return; // ya soltó: se queda en modo edición sin arrastrar
    }
    const r = el.getBoundingClientRect();
    drag.current = { key: d.key, dx: h.x - r.left, dy: h.y - r.top, x: h.x, y: h.y, over: null };
    setDragKey(d.key);
    setHeldKey(d.key);
  }

  /** Foto de dónde está cada ficha antes de reordenar (para animar el cambio). */
  function snapshot() {
    const m = new Map<string, DOMRect>();
    els.current.forEach((el, k) => k !== drag.current?.key && m.set(k, el.getBoundingClientRect()));
    before.current = m;
  }
  /** La ficha arrastrada sigue al puntero, esté donde esté su hueco en la rejilla. */
  function follow() {
    const d = drag.current;
    const el = d && els.current.get(d.key);
    if (!d || !el) return;
    const [tx = 0, ty = 0] = (el.style.translate || "0px 0px").split(" ").map((v) => parseFloat(v) || 0);
    // La deformación de gota (transform) no debe contar al medir dónde está
    const liquid = el.style.transform;
    el.style.transform = "none";
    const r = el.getBoundingClientRect();
    el.style.transform = liquid;
    el.style.translate = `${d.x - d.dx - (r.left - tx)}px ${d.y - d.dy - (r.top - ty)}px`;
  }
  /**
   * Gota: se estira en la dirección del movimiento según la velocidad y, al
   * frenar, vuelve con un pequeño rebote (la transición de `transform`).
   */
  const motion = useRef({ x: 0, y: 0, t: 0, timer: 0 });
  function stretch(el: HTMLElement, x: number, y: number) {
    if (reduceMotion()) return;
    const m = motion.current;
    const now = performance.now();
    const dt = Math.max(8, now - (m.t || now - 16));
    const vx = (x - m.x) / dt;
    const vy = (y - m.y) / dt;
    m.x = x;
    m.y = y;
    m.t = now;
    const k = (v: number) => Math.min(Math.abs(v) * 0.05, 0.12);
    const sx = 1 + k(vx) - k(vy) * 0.5;
    const sy = 1 + k(vy) - k(vx) * 0.5;
    el.style.transform = `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    window.clearTimeout(m.timer);
    m.timer = window.setTimeout(() => (el.style.transform = "scale(1, 1)"), 90);
  }
  // Tras cada cambio de orden: la arrastrada sigue al puntero y las demás se deslizan a su sitio
  useLayoutEffect(() => {
    pickUpHeld(drafts);
    follow();
    const prev = before.current;
    if (!prev) return;
    before.current = null;
    els.current.forEach((el, k) => {
      const p = prev.get(k);
      if (!p) return;
      // Si iba a medio deslizarse, se parte de donde se veía (p) y no hay saltos
      el.getAnimations().forEach((a) => a.cancel());
      const r = el.getBoundingClientRect();
      const dx = p.left - r.left;
      const dy = p.top - r.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }], GLIDE);
    });
  }, [drafts]);

  // Mientras hay una ficha en la mano, el dedo no desplaza la página. El
  // escuchador (no pasivo) tiene que existir ANTES de tocar la pantalla: Chrome
  // decide al empezar el toque si el gesto se puede frenar. Va en `document`
  // porque al entrar en modo edición la ficha tocada se reemplaza y sus eventos
  // ya no suben por el Space. Solo en tu propio perfil.
  useEffect(() => {
    if (!isMe) return;
    const stop = (e: TouchEvent) => {
      if (drag.current || handoff.current) e.preventDefault();
    };
    // El menú del navegador al mantener el dedo quieto cancelaría el arrastre
    const noMenu = (e: Event) => {
      if (drag.current || handoff.current || hold.current) e.preventDefault();
    };
    // Mantener presionada una imagen o un enlace inicia el arrastre NATIVO del
    // navegador (y cancela el nuestro): en las fichas del Space no se permite
    const noNativeDrag = (e: DragEvent) => {
      if ((e.target as Element | null)?.closest?.('section[aria-label="Space"]')) e.preventDefault();
    };
    document.addEventListener("touchmove", stop, { passive: false });
    document.addEventListener("contextmenu", noMenu, true);
    document.addEventListener("dragstart", noNativeDrag, true);
    return () => {
      document.removeEventListener("touchmove", stop);
      document.removeEventListener("contextmenu", noMenu, true);
      document.removeEventListener("dragstart", noNativeDrag, true);
    };
  }, [isMe]);

  function reorder(fromKey: string, toKey: string) {
    snapshot();
    setDrafts((ds) => {
      const from = ds.findIndex((d) => d.key === fromKey);
      const to = ds.findIndex((d) => d.key === toKey);
      if (from < 0 || to < 0 || from === to) return ds;
      const copy = [...ds];
      const [it] = copy.splice(from, 1);
      copy.splice(to, 0, it!);
      return copy;
    });
  }
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= drafts.length) return;
    reorder(drafts[i]!.key, drafts[j]!.key);
  }
  function setSize(key: string, cols: number, rows: number) {
    const max = typeof window !== "undefined" && window.innerWidth < 640 ? 2 : 4;
    const c = Math.min(max, Math.max(1, cols));
    const r = Math.min(4, Math.max(1, rows));
    snapshot();
    setDrafts((ds) =>
      ds.map((d) => (d.key === key && (d.view.cols !== c || d.view.rows !== r) ? { ...d, view: { ...d.view, cols: c, rows: r }, input: { ...d.input, cols: c, rows: r } as SpaceTileInput } : d)),
    );
  }

  function onDragStart(e: React.PointerEvent<HTMLDivElement>, key: string) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, [data-resize]")) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.getAnimations().forEach((a) => a.cancel());
    el.setPointerCapture(e.pointerId);
    drag.current = { key, dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, over: null };
    setDragKey(key);
    setLiftedKey(null);
  }
  const frame = useRef(0);
  function onDragMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    d.x = e.clientX;
    d.y = e.clientY;
    // Un solo cálculo por fotograma, aunque el ratón mande más eventos
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      dragFrame();
    });
  }
  function dragFrame() {
    const d = drag.current;
    if (!d) return;
    follow();
    const moving = els.current.get(d.key);
    if (moving) stretch(moving, d.x, d.y);
    // ¿Sobre qué ficha está? Solo cuenta su parte central (evita que tiemble entre dos)
    let target: string | null = null;
    els.current.forEach((el, k) => {
      if (k === d.key || target) return;
      const r = el.getBoundingClientRect();
      const ix = r.width * 0.2;
      const iy = r.height * 0.2;
      if (d.x > r.left + ix && d.x < r.right - ix && d.y > r.top + iy && d.y < r.bottom - iy) target = k;
    });
    if (target && target !== d.over) reorder(d.key, target);
    d.over = target;
  }
  function onDragEnd() {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
    const d = drag.current;
    const el = d && els.current.get(d.key);
    if (el) land(el);
    if (d && el && dragKey === d.key) {
      window.clearTimeout(motion.current.timer);
      motion.current.t = 0;
      wobble(el);
      ripple(d.x, d.y, drafts.find((x) => x.key === d.key)?.view.color ?? null);
    }
    drag.current = null;
    setDragKey(null);
    setHeldKey(null);
    window.setTimeout(() => (swallowClick.current = false), 50);
  }

  /**
   * El navegador canceló el gesto (en el móvil, un toque que empezó en la vista
   * normal no se puede convertir en arrastre). Se queda en modo edición con la
   * ficha levantada: con el siguiente toque se arrastra al instante.
   */
  function onDragCancel(e: React.PointerEvent<HTMLDivElement>) {
    const held = heldKey;
    onDragEnd();
    if (held && e.pointerType === "touch") {
      setLiftedKey(held);
      toast("Ya puedes moverla: arrástrala a su sitio", { duration: 3000 });
      // Si el dedo llegó a desplazar la página, la ficha levantada vuelve a la vista
      requestAnimationFrame(() => els.current.get(held)?.scrollIntoView({ block: "center", behavior: "smooth" }));
    }
  }

  /**
   * Al reordenar, React mueve el nodo de la ficha y el navegador le quita la
   * captura del puntero: con el dedo, el «soltar» llegaba a otro elemento y la
   * ficha se quedaba en modo arrastre. Mientras se arrastra, la ventana también
   * escucha el movimiento y el final del gesto (las funciones van por un ref
   * para usar siempre las del último render).
   */
  const dragHandlers = useRef({ move: onDragMove, end: onDragEnd });
  useLayoutEffect(() => {
    dragHandlers.current = { move: onDragMove, end: onDragEnd };
  });
  useEffect(() => {
    if (!dragKey) return;
    const move = (e: PointerEvent) => dragHandlers.current.move(e as unknown as React.PointerEvent<HTMLDivElement>);
    const end = () => {
      if (drag.current) dragHandlers.current.end();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [dragKey]);

  function onResizeStart(e: React.PointerEvent<HTMLSpanElement>, d: Draft) {
    e.stopPropagation();
    const el = els.current.get(d.key);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const GAP = 12;
    e.currentTarget.setPointerCapture(e.pointerId);
    resize.current = { key: d.key, x: e.clientX, y: e.clientY, cols: d.view.cols, rows: d.view.rows, stepX: (r.width + GAP) / d.view.cols, stepY: (r.height + GAP) / d.view.rows };
    setResizeKey(d.key);
  }
  function onResizeMove(e: React.PointerEvent<HTMLSpanElement>) {
    const z = resize.current;
    if (!z) return;
    setSize(z.key, z.cols + Math.round((e.clientX - z.x) / z.stepX), z.rows + Math.round((e.clientY - z.y) / z.stepY));
  }
  function onResizeEnd() {
    resize.current = null;
    setResizeKey(null);
  }
  /** Teclado: flechas mueven; Mayús + flechas cambian el tamaño. */
  function onTileKey(e: React.KeyboardEvent<HTMLDivElement>, i: number, d: Draft) {
    if (e.target !== e.currentTarget) return;
    const k = e.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(k)) return;
    e.preventDefault();
    if (e.shiftKey && d.view.kind !== "header") {
      setSize(d.key, d.view.cols + (k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0), d.view.rows + (k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0));
    } else {
      move(i, k === "ArrowLeft" || k === "ArrowUp" ? -1 : 1);
      requestAnimationFrame(() => els.current.get(d.key)?.focus());
    }
  }

  return (
    <section
      aria-label="Space"
      onClickCapture={(e) => {
        // Tras mantener presionado, soltar no debe abrir la canción ni pulsar un botón
        if (swallowClick.current) {
          e.preventDefault();
          e.stopPropagation();
          swallowClick.current = false;
        }
      }}
    >
      {isMe && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {!editing ? (
            <>
              <button type="button" onClick={() => setAdding(true)} className={`${PILL} glass hover:bg-white/15`}>
                <PlusIcon className="size-4" /> Agregar
              </button>
              {space.tiles.length > 0 && (
                <>
                  <button type="button" onClick={startEditing} className={`${PILL} glass hover:bg-white/15`}>
                    <SlidersHorizontalIcon className="size-4" /> Editar
                  </button>
                  <span className="text-sm text-white/55">o mantén presionada una ficha para moverla</span>
                </>
              )}
            </>
          ) : (
            <>
              <button type="button" disabled={saving} onClick={() => void save(drafts)} className={`${PILL} bg-white text-black`}>
                {saving ? "Guardando…" : "Guardar cambios"}
              </button>
              <button type="button" onClick={() => setEditing(false)} className={`${PILL} bg-white/10 hover:bg-white/15`}>
                Cancelar
              </button>
              <span className="text-sm text-white/55">Arrastra las fichas para moverlas, estira la esquina para cambiar su tamaño y usa el lápiz para cambiar su texto.</span>
            </>
          )}
        </div>
      )}

      {tiles.length === 0 ? (
        <div className="aurora grid place-items-center rounded-[28px] px-6 py-16 text-center ring-1 ring-white/10">
          <p className="max-w-sm text-white/70">
            {isMe ? "Tu Space está vacío. Agrega canciones, discos, fotos, vídeos y notas para que quien te visite sepa cómo suenas." : "Todavía no ha armado su Space."}
          </p>
        </div>
      ) : (
        <SpaceGrid
          items={tiles}
          tileOf={(d) => d.view}
          render={(d, i) => {
            if (!editing) {
              const holdProps = isMe
                ? {
                    onPointerDown: (e: React.PointerEvent) => onHoldStart(e, i),
                    onPointerMove: onHoldMove,
                    onPointerUp: cancelHold,
                    onPointerCancel: cancelHold,
                    onPointerLeave: cancelHold,
                    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
                  }
                : {};
              const pressed = holding === i ? "scale-[0.97] transition-transform duration-300" : "transition-transform duration-200";
              return d.view.kind === "header" ? (
                <div key={d.key} {...holdProps} className={`${isMe ? "select-none [-webkit-touch-callout:none] [&_a]:[-webkit-user-drag:none] [&_img]:[-webkit-user-drag:none]" : ""} ${pressed}`}>
                  <SpaceHeader text={d.view.text} font={d.view.font} />
                </div>
              ) : (
                <div key={d.key} {...holdProps} className={`${spanClass(d.view)} ${isMe ? "select-none [-webkit-touch-callout:none] [&_a]:[-webkit-user-drag:none] [&_img]:[-webkit-user-drag:none]" : ""} ${pressed}`}>
                  <SpaceTileView tile={d.view} />
                </div>
              );
            }
            const dragging = dragKey === d.key;
            const resizing = resizeKey === d.key;
            return (
              <div
                key={d.key}
                ref={(el) => {
                  if (el) els.current.set(d.key, el);
                  else els.current.delete(d.key);
                }}
                tabIndex={0}
                role="group"
                aria-roledescription="ficha movible"
                aria-label={`${d.view.kind === "header" ? "Encabezado" : "Ficha"} ${i + 1} de ${tiles.length}. Arrástrala para moverla${d.view.kind === "header" ? "" : " y estira la esquina para cambiar su tamaño"}. Con el teclado: flechas para mover${d.view.kind === "header" ? "" : ", Mayús + flechas para el tamaño"}.`}
                onPointerDown={(e) => onDragStart(e, d.key)}
                onPointerMove={onDragMove}
                onPointerUp={onDragEnd}
                onPointerCancel={onDragCancel}
                onKeyDown={(e) => onTileKey(e, i, d)}
                style={{ transition: "scale 300ms cubic-bezier(0.22,1,0.36,1), box-shadow 300ms cubic-bezier(0.22,1,0.36,1), transform 420ms cubic-bezier(0.34,1.56,0.64,1)" }}
                className={`relative touch-none select-none rounded-[22px] outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${d.view.kind === "header" ? "" : spanClass(d.view)} ${
                  dragging
                    ? "space-drop z-30 cursor-grabbing scale-[1.04] shadow-[0_34px_80px_-24px_rgb(0_0_0/0.95)]"
                    : liftedKey === d.key
                      ? "z-20 cursor-grab scale-[1.04] shadow-[0_34px_80px_-24px_rgb(0_0_0/0.95)] ring-2 ring-white"
                      : "cursor-grab"
                }`}
              >
                {heldKey === d.key ? (
                  // El mismo contenido que en la vista normal: React conserva los nodos
                  d.view.kind === "header" ? <SpaceHeader text={d.view.text} font={d.view.font} /> : <SpaceTileView tile={d.view} />
                ) : (
                  <div className={`pointer-events-none h-full ${dragging ? "opacity-95" : "opacity-90"}`}>
                    {d.view.kind === "header" ? <SpaceHeader text={d.view.text} font={d.view.font} /> : <SpaceTileView tile={d.view} interactive={false} />}
                  </div>
                )}
                {/* Brillo de superficie de agua mientras se arrastra (siempre ocupa su sitio: no se remontan los hermanos) */}
                {dragging ? <span aria-hidden className="space-drop-sheen pointer-events-none absolute inset-0 z-10" /> : null}
                <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1 rounded-full p-1 glass-strong">
                  {TEXT_LIMIT[d.view.kind] !== undefined && (
                    <button type="button" aria-label={d.view.kind === "header" ? "Editar el encabezado" : "Editar el texto"} onClick={() => setEditingText(i)} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                      <PencilIcon className="size-4" />
                    </button>
                  )}
                  {d.view.kind !== "header" && (
                    <button type="button" aria-label="Ajustar tamaño y color" onClick={() => setAdjusting(i)} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                      <SlidersHorizontalIcon className="size-4" />
                    </button>
                  )}
                  <button type="button" aria-label="Quitar" onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-full text-red-300 hover:bg-white/15">
                    <Trash2Icon className="size-4" />
                  </button>
                </div>
                {d.view.kind !== "header" && (
                  <span
                    data-resize
                    aria-hidden
                    title="Arrastra para cambiar el tamaño"
                    onPointerDown={(e) => onResizeStart(e, d)}
                    onPointerMove={onResizeMove}
                    onPointerUp={onResizeEnd}
                    onPointerCancel={onResizeEnd}
                    className="absolute bottom-1.5 right-1.5 z-10 grid size-9 cursor-nwse-resize touch-none place-items-center rounded-full bg-black/45 backdrop-blur-sm"
                  >
                    <span className="block size-3.5 rounded-br-[5px] border-b-2 border-r-2 border-white" />
                  </span>
                )}
                {resizing && (
                  <span className="pointer-events-none absolute bottom-12 right-2 rounded-full bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-black">
                    {d.view.cols} × {d.view.rows}
                  </span>
                )}
              </div>
            );
          }}
        />
      )}

      {isMe && adding && <AddTile open={adding} onClose={() => setAdding(false)} onAdd={(d) => void save([...space.tiles.map(toDraft), d])} />}
      {editingText !== null && <EditText
        key={editingText ?? -1}
        draft={editingText === null ? null : (drafts[editingText] ?? null)}
        onClose={() => setEditingText(null)}
        onSave={(text) => {
          setDrafts((ds) =>
            ds.map((x, j) => {
              if (j !== editingText) return x;
              const value = text || null;
              return { ...x, view: { ...x.view, text: value }, input: { ...x.input, text: x.view.kind === "header" || x.view.kind === "note" ? text : value } as SpaceTileInput };
            }),
          );
          setEditingText(null);
        }}
      />}
      {adjusting !== null && <AdjustTile
        draft={adjusting === null ? null : (drafts[adjusting] ?? null)}
        onClose={() => setAdjusting(null)}
        onChange={(d) => setDrafts((ds) => ds.map((x, j) => (j === adjusting ? d : x)))}
      />}
    </section>
  );
}
