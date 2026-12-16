"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, Loader2Icon, PauseIcon, PlayIcon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useLyricsEnabled } from "@/lib/hooks";
import type { LyricsView } from "@/lib/types";

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Cuánto tardamos en reaccionar al tocar «ahora»: se descuenta al sincronizar. */
const REACTION_MS = 220;
const CLIP_MS = 30_000;

/**
 * Sincronizar la letra con el fragmento de 30 s (opcional).
 *
 * Deezer e iTunes solo dan un fragmento fijo de cada canción; lo que se ajusta
 * es DÓNDE cae ese fragmento dentro de la canción completa. El valor es el
 * milisegundo de la canción que suena en el segundo 0 del fragmento (null =
 * sin letra). Con el fragmento sonando, la letra avanza en vivo: se toca la
 * línea justo cuando empieza a cantarse y se afina con ±.
 */
/** Con las letras apagadas en el servidor (LYRICS_ENABLED=false) no se ofrece nada. */
export function LyricsPicker(props: Parameters<typeof LyricsPickerInner>[0]) {
  return useLyricsEnabled() ? <LyricsPickerInner {...props} /> : null;
}

function LyricsPickerInner({
  source,
  value,
  onChange,
  loadPreview,
}: {
  source: { songId: string } | { provider: string; trackId: string };
  value: number | null;
  onChange: (offsetMs: number | null) => void;
  /** URL del fragmento (null en el modo embed: entonces se elige la línea sin escuchar). */
  loadPreview?: () => Promise<string | null>;
}) {
  const qs = "songId" in source ? `songId=${encodeURIComponent(source.songId)}` : `provider=${encodeURIComponent(source.provider)}&trackId=${encodeURIComponent(source.trackId)}`;
  const enabled = value !== null;
  const q = useQuery({
    queryKey: ["lyrics-picker", qs],
    queryFn: () => api<{ lyrics: LyricsView | null }>(`/api/lyrics?${qs}`).then((r) => r.lyrics),
    enabled,
    staleTime: 10 * 60_000,
  });
  const lines = useMemo(() => q.data?.lines ?? [], [q.data]);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [clipMs, setClipMs] = useState(0);
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLUListElement>(null);
  const offset = value !== null && value >= 0 ? value : null;
  const songMs = offset === null ? null : offset + clipMs;
  const current = songMs === null ? -1 : lines.findLastIndex((l) => l.t <= songMs);
  const songEnd = lines.length ? lines[lines.length - 1]!.t + 10_000 : 0;

  // Tiempo del fragmento a 60 fps mientras suena (timeupdate va a saltos)
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (audio.current) setClipMs(audio.current.currentTime * 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  useEffect(() => () => audio.current?.pause(), []);
  // La línea que suena, siempre a la vista
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-i="${current}"]`);
    if (el && box.current) box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
  }, [current]);

  async function toggle() {
    if (playing) {
      audio.current?.pause();
      return;
    }
    if (!audio.current) {
      if (!loadPreview) return;
      setLoading(true);
      const url = await loadPreview().catch(() => null);
      setLoading(false);
      if (!url) return;
      const a = new Audio(url);
      a.onplay = () => setPlaying(true);
      a.onpause = () => setPlaying(false);
      a.onended = () => {
        setPlaying(false);
        setClipMs(0);
      };
      audio.current = a;
    }
    const a = audio.current;
    if (a.ended || a.currentTime * 1000 >= CLIP_MS - 200) a.currentTime = 0;
    void a.play().catch(() => setPlaying(false));
  }

  /** Tocar una línea: si suena el fragmento, esa línea empieza AHORA; si no, al inicio del fragmento. */
  function pick(lineT: number) {
    const now = playing && audio.current ? audio.current.currentTime * 1000 - REACTION_MS : 0;
    onChange(Math.max(0, Math.round(lineT - Math.max(0, now))));
  }
  const nudge = (ms: number) => offset !== null && onChange(Math.max(0, Math.min(songEnd, offset + ms)));

  return (
    <fieldset className="space-y-3 rounded-[22px] bg-white/[0.04] p-4">
      <label className="flex cursor-pointer items-center gap-3">
        <input type="checkbox" checked={enabled} onChange={(e) => onChange(e.target.checked ? -1 : null)} className="size-4 accent-white" />
        <span className="text-sm font-semibold">Añadir la letra (opcional)</span>
      </label>
      {enabled && (
        <>
          <p className="text-xs text-white/65">
            {loadPreview
              ? "Dale a escuchar y toca cada línea justo cuando empieza a cantarse. Después afina con la barra hasta que la letra vaya al ritmo de la música."
              : "Toca la línea que suena al empezar el fragmento."}
          </p>
          {q.isPending && (
            <p className="flex items-center gap-2 text-sm text-white/65">
              <Loader2Icon className="size-4 animate-spin" /> Buscando la letra…
            </p>
          )}
          {q.isError && <p className="text-sm text-white/65">{errorMessage(q.error)}</p>}
          {q.isSuccess && !lines.length && <p className="text-sm text-white/65">No encontramos la letra sincronizada de esta canción. Se publicará sin letra.</p>}
          {lines.length > 0 && (
            <>
              {loadPreview && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={toggle}
                    aria-label={playing ? "Pausar el fragmento" : "Escuchar el fragmento"}
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-black"
                  >
                    {loading ? <Loader2Icon className="size-4 animate-spin" /> : playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}
                  </button>
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
                    <div className="h-full bg-white" style={{ width: `${Math.min(100, (clipMs / CLIP_MS) * 100)}%` }} />
                  </div>
                  <span className="w-9 font-mono text-[11px] tabular-nums text-white/65">{fmt(clipMs)}</span>
                </div>
              )}
              <ul ref={box} className="relative max-h-60 space-y-0.5 overflow-y-auto rounded-2xl bg-black/20 p-1.5" aria-label="Líneas de la letra">
                {lines.map((l, i) => {
                  const inClip = offset !== null && l.t >= offset - 1 && l.t <= offset + CLIP_MS;
                  const on = i === current;
                  return l.text ? (
                    <li key={`${l.t}-${i}`} data-i={i}>
                      <button
                        type="button"
                        onClick={() => pick(l.t)}
                        className={`flex w-full items-baseline gap-3 rounded-xl px-3 py-1.5 text-left text-sm ${on ? "bg-white text-black" : inClip ? "bg-white/[0.07] hover:bg-white/10" : "text-white/55 hover:bg-white/10"}`}
                      >
                        <span className={`w-9 shrink-0 font-mono text-[11px] tabular-nums ${on ? "text-black/60" : "text-white/55"}`}>{fmt(l.t)}</span>
                        <span>{l.text}</span>
                      </button>
                    </li>
                  ) : null;
                })}
              </ul>
              {offset !== null && (
                <div className="space-y-1.5">
                  <label htmlFor="ubicacion-letra" className="flex items-center justify-between text-xs text-white/65">
                    <span>El fragmento empieza en el {fmt(offset)} de la canción</span>
                    <span className="flex gap-1">
                      <button type="button" onClick={() => nudge(-250)} className="rounded-full bg-white/[0.07] px-2.5 py-1 text-white hover:bg-white/10" aria-label="La letra va adelantada: retrasar un cuarto de segundo">
                        −0,25 s
                      </button>
                      <button type="button" onClick={() => nudge(250)} className="rounded-full bg-white/[0.07] px-2.5 py-1 text-white hover:bg-white/10" aria-label="La letra va atrasada: adelantar un cuarto de segundo">
                        +0,25 s
                      </button>
                    </span>
                  </label>
                  <input
                    id="ubicacion-letra"
                    type="range"
                    min={0}
                    max={Math.max(songEnd, offset)}
                    step={50}
                    value={offset}
                    onChange={(e) => onChange(Number(e.target.value))}
                    className="w-full accent-white"
                  />
                </div>
              )}
            </>
          )}
          {q.data && (
            <p className="text-[11px] text-white/55">
              Letra de{" "}
              <a href={q.data.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                LRCLIB
              </a>
              . En tu publicación solo se muestra la parte de tu fragmento.
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

/** Offset que se guarda: el del sincronizador, o null si no hay letra elegida. */
export function lyricsOffset(offsetMs: number | null): number | null {
  return offsetMs === null || offsetMs < 0 ? null : offsetMs;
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
export function PostLyrics(props: Parameters<typeof PostLyricsInner>[0]) {
  return useLyricsEnabled() ? <PostLyricsInner {...props} /> : null;
}

function PostLyricsInner({ postId, timeMs }: { postId: string; timeMs: number | null }) {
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
