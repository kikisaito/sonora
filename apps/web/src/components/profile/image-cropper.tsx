"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2Icon, MinusIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const MAX_ZOOM = 4;

export type CropShape = "circle" | "banner";

/** Tamaño del recorte que se sube (el servidor lo vuelve a reducir: foto 400×400, portada 1600×600). */
const OUTPUT: Record<CropShape, { w: number; h: number }> = {
  circle: { w: 800, h: 800 },
  banner: { w: 1600, h: 600 },
};

type View = { zoom: number; x: number; y: number };

/**
 * Elegir qué parte de una foto se muestra antes de subirla: se arrastra para
 * centrarla y se acerca con la barra, la rueda del ratón, los botones o
 * pellizcando en el móvil. Con el teclado: flechas para mover, + y − para el
 * zoom. Devuelve solo el recorte (sin datos EXIF ni ubicación).
 */
export function ImageCropper({
  file,
  shape,
  onCancel,
  onDone,
}: {
  file: File | null;
  shape: CropShape;
  onCancel: () => void;
  onDone: (cropped: File) => Promise<void> | void;
}) {
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [stage, setStage] = useState({ w: 320, h: 320 });
  // null = centrada (se calcula al pintar con el tamaño actual del área)
  const [view, setViewRaw] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const ratio = OUTPUT[shape].w / OUTPUT[shape].h;
  const preview = useRef<HTMLCanvasElement>(null);

  // Cargar la imagen (respetando la orientación de la cámara)
  useEffect(() => {
    if (!file) return;
    let alive = true;
    createImageBitmap(file, { imageOrientation: "from-image" })
      .then((bmp) => {
        if (alive) {
          setImg(bmp);
          setViewRaw(null);
        }
        else bmp.close();
      })
      .catch(() => {
        toast.error("No se pudo abrir esa imagen. Prueba con JPG, PNG o WebP.");
        onCancel();
      });
    return () => {
      alive = false;
    };
  }, [file, onCancel]);
  useEffect(() => () => img?.close(), [img]);
  // La imagen se dibuja una sola vez; moverla o acercarla solo cambia la transformación
  useEffect(() => {
    const c = preview.current;
    if (!c || !img) return;
    c.width = img.width;
    c.height = img.height;
    c.getContext("2d")?.drawImage(img, 0, 0);
  }, [img]);

  // Medir el área de recorte (cuadrada o 8:3) según el ancho disponible
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      setStage({ w, h: Math.round(w / ratio) });
      setViewRaw(null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratio, img]);

  // Escala para que la imagen cubra el área con zoom 1
  const base = img ? Math.max(stage.w / img.width, stage.h / img.height) : 1;

  /** Limita la posición para que la imagen siempre cubra el recorte. */
  function clamp(v: View): View {
    if (!img) return v;
    const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
    const s = base * zoom;
    const dw = img.width * s;
    const dh = img.height * s;
    return { zoom, x: Math.min(0, Math.max(stage.w - dw, v.x)), y: Math.min(0, Math.max(stage.h - dh, v.y)) };
  }

  const centered: View = img ? { zoom: 1, x: (stage.w - img.width * base) / 2, y: (stage.h - img.height * base) / 2 } : { zoom: 1, x: 0, y: 0 };
  const cur = view ?? centered;
  const setView = (fn: View | ((v: View) => View)) => setViewRaw((v) => (typeof fn === "function" ? fn(v ?? centered) : fn));

  /** Zoom manteniendo fijo un punto del área (el centro, el ratón o los dedos). */
  function zoomTo(zoom: number, cx = stage.w / 2, cy = stage.h / 2) {
    setView((v) => {
      const s0 = base * v.zoom;
      const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
      const s1 = base * z;
      const ix = (cx - v.x) / s0;
      const iy = (cy - v.y) / s0;
      return clamp({ zoom: z, x: cx - ix * s1, y: cy - iy * s1 });
    });
  }

  function local(e: { clientX: number; clientY: number }) {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom: cur.zoom };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const mid = local({ clientX: (a!.x + b!.x) / 2, clientY: (a!.y + b!.y) / 2 });
      zoomTo(pinch.current.zoom * (dist / pinch.current.dist), mid.x, mid.y);
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }));
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  // Rueda del ratón: zoom hacia el cursor (no desplaza la página)
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        const z = Math.min(MAX_ZOOM, Math.max(1, v.zoom * Math.exp(-e.deltaY * 0.0015)));
        const s0 = base * v.zoom;
        const s1 = base * z;
        const cx = e.clientX - r.left;
        const cy = e.clientY - r.top;
        return clamp({ zoom: z, x: cx - ((cx - v.x) / s0) * s1, y: cy - ((cy - v.y) / s0) * s1 });
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  function onKey(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key]!;
      setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }));
    } else if (e.key === "+" || e.key === "=") zoomTo(cur.zoom * 1.15);
    else if (e.key === "-") zoomTo(cur.zoom / 1.15);
  }

  async function save() {
    if (!img) return;
    setBusy(true);
    try {
      const s = base * cur.zoom;
      const out = OUTPUT[shape];
      const canvas = document.createElement("canvas");
      canvas.width = out.w;
      canvas.height = out.h;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, -cur.x / s, -cur.y / s, stage.w / s, stage.h / s, 0, 0, out.w, out.h);
      // WebP si el navegador sabe codificarlo; si no, PNG (el servidor lo convierte igual)
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", 0.92));
      if (!blob) throw new Error("toBlob");
      const ext = blob.type === "image/webp" ? "webp" : "png";
      await onDone(new File([blob], `${shape === "circle" ? "foto" : "portada"}.${ext}`, { type: blob.type }));
    } catch {
      toast.error("No se pudo preparar el recorte");
    } finally {
      setBusy(false);
    }
  }

  const s = base * cur.zoom;
  return (
    <Dialog open={!!file} onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="max-w-md gap-5 p-5">
        <DialogTitle className="font-display text-2xl">{shape === "circle" ? "Ajusta tu foto" : "Ajusta tu portada"}</DialogTitle>
        <DialogDescription className="-mt-3 text-sm text-white/65">Arrastra para elegir qué parte se ve y acerca con la barra, la rueda o pellizcando.</DialogDescription>

        <div
          ref={box}
          role="application"
          aria-label="Recorte de la imagen. Flechas para mover, más y menos para acercar."
          tabIndex={0}
          onKeyDown={onKey}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="relative w-full cursor-grab touch-none select-none overflow-hidden rounded-[22px] bg-black outline-none ring-1 ring-white/10 focus-visible:ring-2 focus-visible:ring-white/60 active:cursor-grabbing"
          style={{ height: stage.h }}
        >
          {img ? (
            <canvas
              aria-hidden
              ref={preview}
              className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
              style={{ width: img.width, height: img.height, transform: `translate(${cur.x}px, ${cur.y}px) scale(${s})` }}
            />
          ) : (
            <div className="grid h-full place-items-center text-white/65">
              <Loader2Icon className="size-6 animate-spin" />
            </div>
          )}
          {/* Lo que queda fuera se oscurece: así se ve exactamente lo que se mostrará */}
          <div
            aria-hidden
            className={`pointer-events-none absolute ${shape === "circle" ? "inset-0 rounded-full" : "inset-0 rounded-[22px]"} shadow-[0_0_0_9999px_rgb(0_0_0/0.62)] ring-2 ring-white/80`}
          />
        </div>

        <div className="flex items-center gap-3">
          <button type="button" aria-label="Alejar" onClick={() => zoomTo(cur.zoom / 1.2)} className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/15">
            <MinusIcon className="size-4" />
          </button>
          <input
            type="range"
            aria-label="Zoom"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={cur.zoom}
            onChange={(e) => zoomTo(Number(e.target.value))}
            className="flex-1 accent-white"
          />
          <button type="button" aria-label="Acercar" onClick={() => zoomTo(cur.zoom * 1.2)} className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/15">
            <PlusIcon className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Volver a centrar"
            onClick={() => setViewRaw(null)}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/15"
          >
            <RotateCcwIcon className="size-4" />
          </button>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={!img || busy}>
            {busy && <Loader2Icon className="animate-spin" />} Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
