"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2Icon, PauseIcon, PlayIcon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { ProfileStatus, StatusPlayable } from "@/lib/types";
import { usePlayer } from "@/stores/player";
import { Wave } from "@/components/app/player-bar";
import { EmbedPlayer } from "@/components/post/embed-player";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cover } from "@/lib/cover";

const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

/**
 * La canción del estado de alguien, en un modal pequeño: solo la portada y la
 * línea de reproducción. Empieza a sonar al abrir y se calla al cerrar.
 */
export function StatusSongDialog({ username, song, open, onOpenChange }: { username: string; song: NonNullable<ProfileStatus["song"]>; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({
    queryKey: ["status-song", username, song.id],
    queryFn: () => api<{ playable: StatusPlayable | null }>(`/api/users/${encodeURIComponent(username)}/status-song`).then((r) => r.playable),
    enabled: open,
    staleTime: 60_000,
  });
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(30);
  const url = q.data?.url ?? null;
  const provider = q.data?.provider === "itunes" ? "Apple Music" : "Deezer";

  // Al abrir: que no suenen dos cosas a la vez y arranca sola
  useEffect(() => {
    if (!open || !url || !audio.current) return;
    const player = usePlayer.getState();
    if (player.playing) player.toggle();
    void audio.current.play().catch(() => setPlaying(false));
  }, [open, url]);

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xs gap-4 p-4 sm:max-w-sm">
        <DialogTitle className="sr-only">{song.title}</DialogTitle>
        <DialogDescription className="sr-only">
          {song.title} de {song.artists.join(", ")}
        </DialogDescription>
        <div className="relative aspect-square overflow-hidden rounded-[22px] bg-white/5">
          {song.coverUrl ? <img src={cover(song.coverUrl, 500)} alt="" className="h-full w-full object-cover" /> : <span className="aurora absolute inset-0" />}
        </div>

        {q.isPending && (
          <p className="flex items-center justify-center gap-2 py-3 text-sm text-white/65">
            <Loader2Icon className="size-4 animate-spin" /> Preparando la canción…
          </p>
        )}
        {q.isError && <p className="py-3 text-center text-sm text-white/65">{errorMessage(q.error)}</p>}
        {q.isSuccess && !q.data && <p className="py-3 text-center text-sm text-white/65">Esta canción no se puede escuchar ahora.</p>}

        {url && (
          <div className="flex items-center gap-3">
            <audio
              ref={audio}
              src={url}
              preload="auto"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 30)}
            />
            <button type="button" onClick={toggle} aria-label={playing ? "Pausar" : "Reproducir"} className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-black">
              {playing ? <PauseIcon className="size-5 fill-current" /> : <PlayIcon className="ml-0.5 size-5 fill-current" />}
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-[11px] text-white/65">
              <span className="w-8 text-right tabular-nums">{fmt(time)}</span>
              <Wave seed={song.id} progress={duration ? time / duration : 0}>
                <input
                  type="range"
                  min={0}
                  max={duration}
                  step={0.1}
                  value={time}
                  aria-label="Posición"
                  onChange={(e) => {
                    if (audio.current) audio.current.currentTime = Number(e.target.value);
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </Wave>
              <span className="w-8 tabular-nums">{fmt(duration)}</span>
            </div>
          </div>
        )}
        {q.data?.embedUrl && <EmbedPlayer url={q.data.embedUrl} title={song.title} compact />}

        {q.data && (
          <p className="text-center text-[11px] text-white/55">
            Vista previa de {provider}
            {q.data.providerUrl && (
              <>
                {", "}
                <a href={q.data.providerUrl} target="_blank" rel="noopener noreferrer" className="underline">
                  escúchala completa en {provider}
                </a>
              </>
            )}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
