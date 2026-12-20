"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ExternalLinkIcon, PlusIcon, XIcon } from "lucide-react";
import type { DiscoverTrack } from "@/lib/types";
import { cover } from "@/lib/cover";

/**
 * Ficha de una canción de los éxitos del proveedor (rellenan Explorar cuando
 * hay pocas publicaciones). Todavía no es de nadie en Sonora: se puede abrir
 * completa en el proveedor (atribución, docs/PROVEEDORES.md) o publicarla.
 */
export function CatalogSheet({ track, onClose }: { track: DiscoverTrack; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const artists = track.artistNames.join(", ");
  const publishHref = `/publish?q=${encodeURIComponent(`${track.title} ${track.artistNames[0] ?? ""}`.trim())}`;
  return (
    <div role="dialog" aria-modal="true" aria-label={`${track.title}, de ${artists}`} className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6">
      <button type="button" aria-label="Cerrar" onClick={onClose} className="absolute inset-0 cursor-default bg-black/70">
        {track.coverUrl && <img src={cover(track.coverUrl, 250)} alt="" className="h-full w-full scale-125 object-cover opacity-60 blur-3xl" />}
      </button>
      <div className="step-in relative grid w-full max-w-3xl grid-cols-1 overflow-hidden rounded-[28px] glass-strong md:grid-cols-[1fr_1fr]">
        {track.coverUrl ? (
          <img src={cover(track.coverUrl, 1000)} alt={`Portada de ${track.title}`} className="aspect-square h-full max-h-[48vh] w-full object-cover md:max-h-none" />
        ) : (
          <div className="aurora aspect-square" />
        )}
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="cota">Éxito ahora en Deezer</p>
              <h2 className="mt-1 font-display text-3xl leading-[1.02]">{track.title}</h2>
              <p className="mt-1 text-white/70">{artists}</p>
              {track.albumTitle && <p className="mt-0.5 text-sm text-white/55">{track.albumTitle}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
              <XIcon className="size-4" />
            </button>
          </div>
          <p className="text-sm leading-relaxed text-white/70">Nadie la ha compartido en Sonora todavía. Puedes escucharla completa en Deezer o ser la primera persona en publicarla.</p>
          <div className="mt-auto flex flex-wrap gap-2">
            <Link href={publishHref} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-black active:scale-95">
              <PlusIcon className="size-4" /> Publicar esta canción
            </Link>
            {track.providerUrl && (
              <a href={track.providerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-full bg-white/10 px-5 font-semibold hover:bg-white/15">
                Completa en Deezer <ExternalLinkIcon className="size-4" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
