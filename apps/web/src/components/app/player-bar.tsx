"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2Icon, PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon, Volume2Icon } from "lucide-react";
import { usePlayer } from "@/stores/player";
import { Button } from "@/components/ui/button";
import { cover } from "@/lib/cover";

const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

const BARS = 72;

/**
 * La onda de los 30 s (lámina de identidad, fig. 4): barras deterministas a
 * partir del id del post (no es el audio real: es su firma visual). Lo ya
 * escuchado en hueso, el cabezal en el color de acento.
 */
export function Wave({ seed, progress, children }: { seed: string; progress: number; children: React.ReactNode }) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const bars = Array.from({ length: BARS }, (_, k) => {
    const t = k / (BARS - 1);
    const env = Math.sin(Math.PI * t) ** 0.5;
    const n = Math.abs(Math.sin(k * 0.37 + (h % 97)) * Math.cos(k * 0.091 + (h % 13)));
    return Math.max(0.12, env * (0.35 + 0.65 * n));
  });
  const p = Math.min(Math.max(progress, 0), 1);
  return (
    <div className="relative flex h-8 flex-1 items-center gap-[2px]">
      {bars.map((a, k) => (
        <span key={k} className={`w-full rounded-full ${k / BARS <= p ? "bg-white" : "bg-white/20"}`} style={{ height: `${a * 100}%` }} />
      ))}
      <span aria-hidden className="pointer-events-none absolute -bottom-0.5 -top-0.5 w-[2px] rounded-full bg-primary" style={{ left: `${p * 100}%` }} />
      {children}
    </div>
  );
}

/** Reproductor flotante abajo: sigue sonando al navegar (vive en el layout). */
export function PlayerBar() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const { current, playing, loading, error, toggle, next, prev, setAudio, setPlaying, addListened } = usePlayer();
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const lastTick = useRef<number | null>(null);

  useEffect(() => {
    setAudio(audioRef.current);
    return () => setAudio(null);
  }, [setAudio]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.code === "Space" && current && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(tag)) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, toggle]);

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => {
          setPlaying(true);
          lastTick.current = performance.now();
        }}
        onPause={() => {
          setPlaying(false);
          lastTick.current = null;
        }}
        onEnded={() => next()}
        onTimeUpdate={(e) => {
          setTime(e.currentTarget.currentTime);
          // Tiempo realmente escuchado (no saltos de la barra) para contar la reproducción
          const now = performance.now();
          if (lastTick.current !== null) addListened(Math.min(now - lastTick.current, 1000));
          lastTick.current = now;
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
      />
      {current && (
        <div className="player-in fixed inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 sm:inset-x-4 md:bottom-4" role="region" aria-label="Reproductor">
          <div className="glass-strong relative mx-auto flex max-w-5xl items-center gap-3 overflow-hidden rounded-[22px] px-3 py-2.5 sm:gap-5 sm:px-4">
            {current.imageUrl && <img aria-hidden src={cover(current.imageUrl, 250)} alt="" className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-150 object-cover opacity-35 blur-2xl" />}
            <Link href={`/p/${current.shortId}`} className="flex min-w-0 flex-1 items-center gap-3 sm:w-64 sm:flex-none">
              {current.imageUrl ? (
                <img src={cover(current.imageUrl, 250)} alt="" className={`size-11 rounded-full object-cover ring-2 ring-white/15 ${playing ? "animate-[spin_12s_linear_infinite]" : ""}`} />
              ) : (
                <span className="aurora size-11 rounded-full bg-white/10" />
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{current.song.title}</div>
                <div className="truncate text-xs text-muted-foreground">{error ?? current.song.artists.map((a) => a.name).join(", ")}</div>
              </div>
            </Link>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={prev} aria-label="Anterior" className="hidden rounded-full sm:inline-flex">
                <SkipBackIcon className="fill-current" />
              </Button>
              <Button size="icon" className="size-11 rounded-full" onClick={toggle} aria-label={playing ? "Pausar" : "Reproducir"} disabled={!!error}>
                {loading ? <Loader2Icon className="animate-spin" /> : playing ? <PauseIcon className="fill-current" /> : <PlayIcon className="ml-0.5 fill-current" />}
              </Button>
              <Button variant="ghost" size="icon" onClick={next} aria-label="Siguiente" className="rounded-full">
                <SkipForwardIcon className="fill-current" />
              </Button>
            </div>
            <div className="hidden min-w-0 flex-1 items-center gap-3 font-mono text-[11px] text-muted-foreground sm:flex">
              <span className="w-9 text-right tabular-nums">{fmt(time)}</span>
              <Wave seed={current.id} progress={duration ? time / duration : 0}>
                <input
                  type="range"
                  min={0}
                  max={duration || 30}
                  step={0.1}
                  value={time}
                  aria-label="Posición"
                  onChange={(e) => {
                    if (audioRef.current) audioRef.current.currentTime = Number(e.target.value);
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </Wave>
              <span className="w-9 tabular-nums">{fmt(duration)}</span>
            </div>
            <label className="hidden w-28 items-center gap-2 text-muted-foreground lg:flex">
              <Volume2Icon className="size-4 shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.8}
                aria-label="Volumen"
                onChange={(e) => {
                  if (audioRef.current) audioRef.current.volume = Number(e.target.value);
                }}
                className="w-full accent-[var(--brand)]"
              />
            </label>
          </div>
        </div>
      )}
    </>
  );
}
