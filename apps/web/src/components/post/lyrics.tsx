"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, Loader2Icon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { LyricsView } from "@/lib/types";

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Elegir con qué línea de la letra empieza el fragmento (opcional). Devuelve
 * el tiempo de esa línea en la canción completa, o null = sin letra.
 */
export function LyricsPicker({
  source,
  value,
  onChange,
}: {
  source: { songId: string } | { provider: string; trackId: string };
  value: number | null;
  onChange: (lineT: number | null) => void;
}) {
  const qs = "songId" in source ? `songId=${encodeURIComponent(source.songId)}` : `provider=${encodeURIComponent(source.provider)}&trackId=${encodeURIComponent(source.trackId)}`;
  const enabled = value !== null;
  const q = useQuery({
    queryKey: ["lyrics-picker", qs],
    queryFn: () => api<{ lyrics: LyricsView | null }>(`/api/lyrics?${qs}`).then((r) => r.lyrics),
    enabled,
    staleTime: 10 * 60_000,
  });
  const lines = q.data?.lines ?? [];
  const chosen = useRef<HTMLButtonElement>(null);
  // Al abrir con una línea ya elegida, se ve en la lista
  useEffect(() => {
    chosen.current?.scrollIntoView({ block: "center" });
  }, [q.data]);

  return (
    <fieldset className="space-y-2 rounded-[22px] bg-white/[0.04] p-4">
      <label className="flex cursor-pointer items-center gap-3">
        <input type="checkbox" checked={enabled} onChange={(e) => onChange(e.target.checked ? -1 : null)} className="size-4 accent-white" />
        <span className="text-sm font-semibold">Añadir la letra (opcional)</span>
      </label>
      {enabled && (
        <>
          <p className="text-xs text-white/65">
            Escucha el fragmento y toca la línea que suena justo cuando empieza tu publicación. Así la letra avanza al ritmo de la música.
          </p>
          {q.isPending && (
            <p className="flex items-center gap-2 text-sm text-white/65">
              <Loader2Icon className="size-4 animate-spin" /> Buscando la letra…
            </p>
          )}
          {q.isError && <p className="text-sm text-white/65">{errorMessage(q.error)}</p>}
          {q.isSuccess && !lines.length && <p className="text-sm text-white/65">No encontramos la letra sincronizada de esta canción. Se publicará sin letra.</p>}
          {lines.length > 0 && (
            <ul className="max-h-60 space-y-0.5 overflow-y-auto rounded-2xl bg-black/20 p-1.5" aria-label="Líneas de la letra">
              {lines.map((l, i) =>
                l.text ? (
                  <li key={`${l.t}-${i}`}>
                    <button
                      type="button"
                      ref={value === l.t ? chosen : undefined}
                      onClick={() => onChange(l.t)}
                      aria-pressed={value === l.t}
                      className={`flex w-full items-baseline gap-3 rounded-xl px-3 py-1.5 text-left text-sm ${value === l.t ? "bg-white text-black" : "hover:bg-white/10"}`}
                    >
                      <span className={`w-9 shrink-0 font-mono text-[11px] tabular-nums ${value === l.t ? "text-black/60" : "text-white/55"}`}>{fmt(l.t)}</span>
                      <span>{l.text}</span>
                    </button>
                  </li>
                ) : null,
              )}
            </ul>
          )}
          {q.data && (
            <p className="text-[11px] text-white/55">
              Letra de{" "}
              <a href={q.data.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                LRCLIB
              </a>
              . Solo se muestra la parte de tu fragmento.
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

/** Offset que se guarda en la publicación a partir de la línea elegida. */
export function lyricsOffset(lineT: number | null, startSec: number): number | null {
  return lineT === null || lineT < 0 ? null : lineT - startSec * 1000;
}

// Preferencia «letra abierta o cerrada», guardada en este dispositivo
const PREF = "sonora:letra-abierta";
const prefEvent = "sonora:letra";
function subscribe(cb: () => void) {
  window.addEventListener(prefEvent, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(prefEvent, cb);
    window.removeEventListener("storage", cb);
  };
}
function useLyricsOpen(): [boolean, (o: boolean) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(PREF) ?? "1";
      } catch {
        return "1";
      }
    },
    () => "1",
  );
  const set = (o: boolean) => {
    try {
      window.localStorage.setItem(PREF, o ? "1" : "0");
      window.dispatchEvent(new Event(prefEvent));
    } catch {
      // nada
    }
  };
  return [raw !== "0", set];
}

/**
 * Letra del fragmento de una publicación, al ritmo de la música: se resalta la
 * línea que suena. Se puede plegar y desplegar (se recuerda en el dispositivo).
 * `timeMs` = posición en la vista previa, o null si no está sonando este post.
 */
export function PostLyrics({ postId, timeMs }: { postId: string; timeMs: number | null }) {
  const [open, setOpen] = useLyricsOpen();
  const q = useQuery({
    queryKey: ["post-lyrics", postId],
    queryFn: () => api<{ lyrics: LyricsView | null }>(`/api/posts/${postId}/lyrics`).then((r) => r.lyrics),
    enabled: open,
    staleTime: 10 * 60_000,
  });
  const lines = useMemo(() => q.data?.lines.filter((l) => l.text) ?? [], [q.data]);
  let active = -1;
  if (timeMs !== null) for (let i = 0; i < lines.length && lines[i]!.t <= timeMs; i++) active = i;
  const box = useRef<HTMLOListElement>(null);
  // La línea que suena queda a la vista (dentro de la caja, sin mover la página)
  useEffect(() => {
    const el = box.current?.children[active] as HTMLElement | undefined;
    if (el && box.current) box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
  }, [active]);

  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={`letra-${postId}`}
        className="flex w-full items-center justify-between rounded-full px-1 py-1 text-sm font-semibold"
      >
        Letra
        <ChevronDownIcon className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div id={`letra-${postId}`}>
          {q.isPending && <p className="px-1 py-2 text-sm text-white/65">Cargando la letra…</p>}
          {q.isSuccess && !lines.length && <p className="px-1 py-2 text-sm text-white/65">No hay letra para este fragmento.</p>}
          {lines.length > 0 && (
            <ol ref={box} aria-live="off" className="relative mt-1 max-h-48 space-y-1.5 overflow-y-auto px-1 py-2">
              {lines.map((l, i) => (
                <li
                  key={`${l.t}-${i}`}
                  aria-current={i === active ? "true" : undefined}
                  className={`font-display text-lg leading-snug transition-colors duration-300 ${i === active ? "text-white" : i < active ? "text-white/35" : "text-white/55"}`}
                >
                  {l.text}
                </li>
              ))}
            </ol>
          )}
          {q.data && (
            <p className="px-1 text-[11px] text-white/55">
              Letra de{" "}
              <a href={q.data.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                LRCLIB
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
