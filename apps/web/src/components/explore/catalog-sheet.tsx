"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ExternalLinkIcon, Loader2Icon, PauseIcon, PlayIcon, PlusIcon } from "lucide-react";
import type { DiscoverPreview, DiscoverTrack } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { toast } from "sonner";
import { cover } from "@/lib/cover";
import { usePlayerMode } from "@/lib/hooks";
import { usePlayer } from "@/stores/player";
import { EmbedPlayer } from "@/components/post/embed-player";
import { SheetFrame } from "./sheet-frame";

/**
 * Ficha de una canción de los éxitos del proveedor (rellenan Explorar cuando
 * hay pocas publicaciones). Todavía no es de nadie en Sonora: se puede
 * escuchar (la vista previa, o el reproductor oficial en modo embed), abrir
 * completa en el proveedor (atribución, docs/PROVEEDORES.md) o publicarla.
 */
export function CatalogSheet({ track, onClose }: { track: DiscoverTrack; onClose: () => void }) {
  const mode = usePlayerMode();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const artists = track.artistNames.join(", ");
  const publishHref = `/publish?q=${encodeURIComponent(`${track.title} ${track.artistNames[0] ?? ""}`.trim())}`;
  // La lista de éxitos llega sin vista previa (sus URLs caducan): se pide al pulsar
  const canPreview = mode === "preview";

  /** URL de la vista previa: se pide al abrir la ficha, para que el toque suene al instante (iOS no deja sonar tras esperar). */
  const preview = useRef<Promise<string | null> | null>(null);
  const loadPreview = () =>
    (preview.current ??= track.previewUrl
      ? Promise.resolve(track.previewUrl)
      : api<DiscoverPreview>(`/api/catalog/discover/${encodeURIComponent(track.providerTrackId)}/preview`).then(
          (r) => r.previewUrl,
          (e: unknown) => {
            preview.current = null; // se puede volver a intentar
            throw e;
          },
        ));

  useEffect(() => {
    const a = audio.current;
    if (canPreview && a) {
      loadPreview().then(
        (url) => {
          if (url && !a.src) a.src = url;
        },
        () => undefined,
      );
    }
    // Al cerrar la ficha deja de sonar
    return () => a?.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, []);

  async function toggle() {
    const a = audio.current;
    if (!a || loading) return;
    if (playing) {
      a.pause();
      return;
    }
    // Una sola cosa suena a la vez: se pausa el reproductor de la app
    usePlayer.getState().audio?.pause();
    if (!a.src) {
      setLoading(true);
      try {
        const url = await loadPreview();
        if (!url) {
          toast.error("Esta canción no tiene vista previa. Puedes escucharla completa en Deezer.");
          return;
        }
        a.src = url;
      } catch (e) {
        toast.error(errorMessage(e));
        return;
      } finally {
        setLoading(false);
      }
    }
    void a.play().catch(() => setPlaying(false));
  }

  return (
    <SheetFrame
      label={`${track.title}, de ${artists}`}
      backdrop={track.coverUrl}
      onClose={onClose}
      media={
        <>
          {track.coverUrl ? (
            <img src={cover(track.coverUrl, 1000)} alt={`Portada de ${track.title}`} className="aspect-square h-full max-h-[46vh] w-full object-cover md:max-h-[86vh]" />
          ) : (
            <div className="aurora aspect-square max-h-[46vh] w-full md:max-h-none" />
          )}
          {canPreview && (
            <button
              type="button"
              onClick={() => void toggle()}
              aria-label={playing ? "Pausar" : "Escuchar"}
              aria-busy={loading}
              className="absolute bottom-3 right-3 z-10 grid size-14 place-items-center rounded-full bg-white text-black md:hidden shadow-[0_10px_30px_rgba(0,0,0,.45)] active:scale-95"
            >
              {loading ? <Loader2Icon className="size-6 animate-spin" /> : playing ? <PauseIcon className="size-6 fill-current" /> : <PlayIcon className="ml-0.5 size-6 fill-current" />}
            </button>
          )}
        </>
      }
      actions={
        <>
          {canPreview && (
            <button type="button" onClick={() => void toggle()} className="inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 font-semibold text-black active:scale-95 md:flex-none">
              {loading ? <Loader2Icon className="size-4 animate-spin" /> : playing ? <PauseIcon className="size-4 fill-current" /> : <PlayIcon className="size-4 fill-current" />}
              {playing ? "Pausar" : "Escuchar"}
            </button>
          )}
          <Link
            href={publishHref}
            className={`inline-flex h-12 min-w-0 items-center justify-center gap-2 rounded-full px-5 font-semibold active:scale-95 ${canPreview ? "bg-white/10 hover:bg-white/15" : "flex-1 bg-white text-black md:flex-none"}`}
          >
            <PlusIcon className="size-4 shrink-0" /> Publicar
          </Link>
        </>
      }
    >
      <audio ref={audio} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      <div className="min-w-0 pr-10 md:pr-0">
        <p className="cota">Éxito ahora en Deezer</p>
        <h2 className="mt-1 font-display text-3xl leading-[1.02]">{track.title}</h2>
        <p className="mt-1 text-white/70">{artists}</p>
        {track.albumTitle && <p className="mt-0.5 text-sm text-white/55">{track.albumTitle}</p>}
      </div>
      {mode === "embed" && track.embedUrl && <EmbedPlayer url={track.embedUrl} title={track.title} compact />}
      <p className="text-sm leading-relaxed text-white/70">Nadie la ha compartido en Sonora todavía. Escucha la vista previa, ábrela completa en Deezer o sé la primera persona en publicarla.</p>
      <p className="text-xs text-white/55">
        {mode === "embed" ? "Reproductor de Deezer." : "Vista previa de Deezer."}{" "}
        {track.providerUrl && (
          <a href={track.providerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-white">
            Escúchala completa <ExternalLinkIcon className="size-3" />
          </a>
        )}
      </p>
    </SheetFrame>
  );
}
