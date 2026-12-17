"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, FilmIcon, ImageIcon, Loader2Icon, SmileIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { GifView, PostMediaItem, UploadedPostMedia } from "@/lib/types";
import { GifPicker } from "@/components/gif/gif-picker";

/** Límites del carrusel (los mismos que exige la base de datos). */
export const MAX_ITEMS = 10;
export const MAX_PHOTOS = 8; // fotos y GIF
export const MAX_VIDEOS = 2;
const IMAGE_MAX = 10 * 1024 * 1024;
const VIDEO_MAX = 20 * 1024 * 1024;

export type MediaDraft = {
  key: string;
  kind: "image" | "video" | "gif";
  /** Vista previa local (blob:) o URL del GIF. */
  preview: string;
  name: string;
  status: "uploading" | "ready" | "error";
  /** id de la subida (fotos y vídeos) o del GIF. */
  id?: string;
  gifId?: string;
  width?: number | null;
  height?: number | null;
};

let seq = 0;
const newKey = () => `m${++seq}`;

/** Lo que se envía al publicar, en orden. */
export function mediaPayload(items: MediaDraft[]) {
  return items.filter((i) => i.status === "ready").map((i) => (i.kind === "gif" ? { type: "gif" as const, gifId: i.gifId! } : { type: "upload" as const, id: i.id! }));
}

/** Para la vista previa de la tarjeta. */
export function mediaPreview(items: MediaDraft[]): PostMediaItem[] {
  return items.filter((i) => i.status !== "error").map((i) => ({ kind: i.kind, url: i.preview, width: i.width ?? null, height: i.height ?? null }));
}

/**
 * Fotos, vídeos y GIF de una publicación: de 1 a 10 (como máximo 8 fotos o GIF
 * y 2 vídeos). Cada archivo se sube en cuanto se elige; se pueden quitar y
 * reordenar. Si no se elige nada, se usa la portada del álbum.
 */
export function MediaPicker({ items, onChange, gifsEnabled }: { items: MediaDraft[]; onChange: (next: MediaDraft[] | ((prev: MediaDraft[]) => MediaDraft[])) => void; gifsEnabled: boolean }) {
  const [gifOpen, setGifOpen] = useState(false);
  const photos = items.filter((i) => i.kind !== "video").length;
  const videos = items.filter((i) => i.kind === "video").length;
  const total = items.length;
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const previews = useRef(new Set<string>());
  // Liberar las vistas previas locales al salir
  useEffect(() => {
    const set = previews.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  function upload(d: MediaDraft, file: File) {
    const form = new FormData();
    form.set("file", file);
    api<UploadedPostMedia>("/api/posts/media", { method: "POST", form })
      .then((r) => onChange((prev) => prev.map((x) => (x.key === d.key ? { ...x, status: "ready", id: r.id, width: r.width, height: r.height } : x))))
      .catch((e) => {
        toast.error(`${d.name}: ${errorMessage(e)}`);
        onChange((prev) => prev.filter((x) => x.key !== d.key));
      });
  }

  function addFiles(files: FileList | null, kind: "image" | "video") {
    if (!files?.length) return;
    const room = Math.min(MAX_ITEMS - total, kind === "image" ? MAX_PHOTOS - photos : MAX_VIDEOS - videos);
    const list = [...files];
    if (list.length > room) toast.error(kind === "image" ? `Puedes añadir ${room} foto${room === 1 ? "" : "s"} más (máximo ${MAX_PHOTOS} fotos o GIF)` : `Puedes añadir ${room} vídeo${room === 1 ? "" : "s"} más (máximo ${MAX_VIDEOS})`);
    const added: MediaDraft[] = [];
    for (const f of list.slice(0, Math.max(0, room))) {
      if (f.size > (kind === "image" ? IMAGE_MAX : VIDEO_MAX)) {
        toast.error(`${f.name}: ${kind === "image" ? "la foto debe pesar menos de 10 MB" : "el vídeo debe pesar menos de 20 MB"}`);
        continue;
      }
      const preview = URL.createObjectURL(f);
      previews.current.add(preview);
      const d: MediaDraft = { key: newKey(), kind, preview, name: f.name, status: "uploading" };
      added.push(d);
      upload(d, f);
    }
    if (added.length) onChange((prev) => [...prev, ...added]);
  }

  function addGif(g: GifView) {
    setGifOpen(false);
    if (photos >= MAX_PHOTOS || total >= MAX_ITEMS) return void toast.error(`Máximo ${MAX_PHOTOS} fotos o GIF por publicación`);
    if (items.some((i) => i.gifId === g.id)) return void toast.error("Ese GIF ya está en la publicación");
    onChange((prev) => [...prev, { key: newKey(), kind: "gif", preview: g.url, name: g.title || "GIF", status: "ready", gifId: g.id, width: g.width, height: g.height }]);
  }

  const move = (i: number, dir: -1 | 1) =>
    onChange((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const copy = [...prev];
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      return copy;
    });

  const btn = "flex items-center gap-3 rounded-xl border border-dashed p-3 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45";
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold">Fotos, vídeos o GIF (opcional)</legend>
      <p className="text-xs text-white/65">
        Hasta {MAX_ITEMS}: como máximo {MAX_PHOTOS} fotos o GIF y {MAX_VIDEOS} vídeos de 60 s. Si no eliges nada, se usa la portada del álbum.
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button type="button" className={btn} disabled={photos >= MAX_PHOTOS || total >= MAX_ITEMS} onClick={() => photoInput.current?.click()}>
          <ImageIcon className="size-6 shrink-0 text-muted-foreground" /> Fotos <span className="ml-auto text-xs tabular-nums text-white/55">{photos}/{MAX_PHOTOS}</span>
        </button>
        <button type="button" className={btn} disabled={videos >= MAX_VIDEOS || total >= MAX_ITEMS} onClick={() => videoInput.current?.click()}>
          <FilmIcon className="size-6 shrink-0 text-muted-foreground" /> Vídeos <span className="ml-auto text-xs tabular-nums text-white/55">{videos}/{MAX_VIDEOS}</span>
        </button>
        {gifsEnabled && (
          <button type="button" className={btn} disabled={photos >= MAX_PHOTOS || total >= MAX_ITEMS} onClick={() => setGifOpen(true)}>
            <SmileIcon className="size-6 shrink-0 text-muted-foreground" /> GIF de GIPHY
          </button>
        )}
      </div>
      <input
        ref={photoInput}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        hidden
        onChange={(e) => {
          addFiles(e.target.files, "image");
          e.target.value = "";
        }}
      />
      <input
        ref={videoInput}
        type="file"
        multiple
        accept="video/mp4,video/webm,video/quicktime"
        hidden
        onChange={(e) => {
          addFiles(e.target.files, "video");
          e.target.value = "";
        }}
      />

      {items.length > 0 && (
        <>
          <ol className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label="Orden del carrusel">
            {items.map((it, i) => (
              <li key={it.key} className="group/m relative aspect-square overflow-hidden rounded-xl bg-white/[0.06] ring-1 ring-white/10">
                {it.kind === "video" ? (
                  <video src={`${it.preview}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
                ) : (
                  <img src={it.preview} alt="" className="size-full object-cover" />
                )}
                <span className="absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/65 text-xs font-semibold tabular-nums text-white">{i + 1}</span>
                {it.kind !== "image" && (
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">{it.kind === "video" ? "Vídeo" : "GIF"}</span>
                )}
                {it.status === "uploading" && (
                  <span className="absolute inset-0 grid place-items-center bg-black/55" aria-label="Subiendo">
                    <Loader2Icon className="size-6 animate-spin text-white" />
                  </span>
                )}
                <button type="button" aria-label={`Quitar el elemento ${i + 1}`} onClick={() => onChange((prev) => prev.filter((x) => x.key !== it.key))} className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/65 text-white hover:bg-black/80">
                  <XIcon className="size-4" />
                </button>
                <span className="absolute bottom-1.5 right-1.5 flex gap-1">
                  <button type="button" aria-label={`Mover el elemento ${i + 1} antes`} disabled={i === 0} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded-full bg-black/65 text-white hover:bg-black/80 disabled:opacity-30">
                    <ChevronLeftIcon className="size-4" />
                  </button>
                  <button type="button" aria-label={`Mover el elemento ${i + 1} después`} disabled={i === items.length - 1} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded-full bg-black/65 text-white hover:bg-black/80 disabled:opacity-30">
                    <ChevronRightIcon className="size-4" />
                  </button>
                </span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-white/55">
            {total} de {MAX_ITEMS}. El primero es la portada en el muro; ordénalos con las flechas.
          </p>
        </>
      )}
      <GifPicker open={gifOpen} onOpenChange={setGifOpen} onPick={addGif} />
    </fieldset>
  );
}
