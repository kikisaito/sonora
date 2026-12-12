"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2Icon, PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon, Volume2Icon } from "lucide-react";
import { usePlayer } from "@/stores/player";
import { Button } from "@/components/ui/button";

const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

/** Reproductor fijo abajo: sigue sonando al navegar (vive en el layout). */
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
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur" role="region" aria-label="Reproductor">
          <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5">
            <Link href={`/p/${current.id}`} className="flex min-w-0 flex-1 items-center gap-3 sm:w-72 sm:flex-none">
              {current.imageUrl && <img src={current.imageUrl} alt="" className="size-12 rounded-lg object-cover" />}
              <div className="min-w-0">
                <div className="truncate font-medium">{current.song.title}</div>
                <div className="truncate text-sm text-muted-foreground">{error ?? current.song.artists.map((a) => a.name).join(", ")}</div>
              </div>
            </Link>
            <div className="flex flex-col items-center gap-1 sm:flex-1">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="icon" onClick={prev} aria-label="Anterior">
                  <SkipBackIcon />
                </Button>
                <Button size="icon" className="rounded-full" onClick={toggle} aria-label={playing ? "Pausar" : "Reproducir"} disabled={!!error}>
                  {loading ? <Loader2Icon className="animate-spin" /> : playing ? <PauseIcon /> : <PlayIcon />}
                </Button>
                <Button variant="ghost" size="icon" onClick={next} aria-label="Siguiente">
                  <SkipForwardIcon />
                </Button>
              </div>
              <div className="hidden w-full max-w-md items-center gap-2 text-xs text-muted-foreground sm:flex">
                <span>{fmt(time)}</span>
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
                  className="flex-1 accent-[var(--brand)]"
                />
                <span>{fmt(duration)}</span>
              </div>
            </div>
            <label className="hidden w-32 items-center gap-2 text-muted-foreground md:flex">
              <Volume2Icon className="size-4" />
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
