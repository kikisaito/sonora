"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2Icon, PauseIcon, PlayIcon } from "lucide-react";
import type { PostView } from "@/lib/types";
import { usePlayerMode } from "@/lib/hooks";
import { usePlayer } from "@/stores/player";
import { Button } from "@/components/ui/button";
import { PostLyrics } from "./lyrics";

const fmt = (s: number) =>
  Number.isFinite(s)
    ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
    : "0:00";

/** Posición del audio compartido mientras suena este post (el mismo que usa la barra de abajo). */
function useProgress(active: boolean): {
  time: number;
  duration: number;
  seek: (t: number) => void;
} {
  const audio = usePlayer((s) => s.audio);
  const [state, setState] = useState({ time: 0, duration: 0 });
  useEffect(() => {
    if (!audio || !active) return;
    const update = () =>
      setState({ time: audio.currentTime, duration: audio.duration || 0 });
    update();
    audio.addEventListener("timeupdate", update);
    audio.addEventListener("loadedmetadata", update);
    return () => {
      audio.removeEventListener("timeupdate", update);
      audio.removeEventListener("loadedmetadata", update);
    };
  }, [audio, active]);
  return {
    time: active ? state.time : 0,
    duration: active ? state.duration : 0,
    seek: (t) => {
      if (active) usePlayer.getState().seek(t);
    },
  };
}

/**
 * Ficha de la canción en la página de un post: portada, título, artistas,
 * álbum y géneros, con su propio botón y progreso. Controla el mismo
 * reproductor que la barra de abajo.
 */
export function SongPanel({ post }: { post: PostView }) {
  const mode = usePlayerMode();
  const { current, playing, loading, play } = usePlayer();
  const active = current?.id === post.id;
  const { time, duration, seek } = useProgress(active);
  const { song, source } = post;
  const providerName = source?.provider === "itunes" ? "Apple Music" : "Deezer";

  return (
    <section
      aria-labelledby="cancion-titulo"
      className="glass rounded-[28px] p-4"
    >
      <h2 id="cancion-titulo" className="sr-only">
        Canción
      </h2>
      <div className="flex gap-4">
        {song.coverUrl ? (
          <img
            src={song.coverUrl}
            alt={`Portada de ${song.albumTitle ?? song.title}`}
            className="size-24 shrink-0 rounded-2xl object-cover sm:size-28"
          />
        ) : (
          <span className="aurora size-24 shrink-0 rounded-2xl sm:size-28" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <Link
            href={`/song/${song.id}`}
            className="block font-display text-2xl leading-tight hover:underline"
          >
            {song.title}
          </Link>
          <p className="text-sm">
            {song.artists.map((a, i) => (
              <span key={a.id}>
                {i > 0 && ", "}
                <Link
                  href={`/artist/${a.id}`}
                  className="font-semibold hover:underline"
                >
                  {a.name}
                </Link>
              </span>
            ))}
          </p>
          {song.albumTitle && (
            <p className="truncate text-sm text-white/65">
              Álbum: {song.albumTitle}
            </p>
          )}
          {song.genres.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 pt-1" aria-label="Géneros">
              {song.genres.map((g) => (
                <li
                  key={g.id}
                  className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs"
                >
                  {g.name}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {mode === "preview" && (
        <div className="mt-4 flex items-center gap-3">
          <Button
            size="icon"
            className="size-11 shrink-0 rounded-full"
            onClick={() => void play(post, [post])}
            aria-label={
              active && playing ? "Pausar" : `Reproducir ${song.title}`
            }
          >
            {active && loading ? (
              <Loader2Icon className="animate-spin" />
            ) : active && playing ? (
              <PauseIcon className="fill-current" />
            ) : (
              <PlayIcon className="ml-0.5 fill-current" />
            )}
          </Button>
          <span className="w-9 text-right font-mono text-[11px] tabular-nums text-white/65">
            {fmt(active ? time : post.previewStartSec)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 30}
            step={0.1}
            value={active ? time : post.previewStartSec}
            disabled={!active}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Posición en la vista previa"
            className="h-1 flex-1 cursor-pointer accent-white disabled:cursor-default disabled:opacity-50"
          />
          <span className="w-9 font-mono text-[11px] tabular-nums text-white/65">
            {fmt(duration || 30)}
          </span>
        </div>
      )}

      <p className="mt-3 text-xs text-white/65">
        {source ? (
          <>
            {mode === "embed"
              ? `Reproductor de ${providerName}`
              : `Vista previa de 30 s de ${providerName}`}
            {source.url && (
              <>
                {". "}
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Escúchala completa en {providerName}
                </a>
              </>
            )}
          </>
        ) : (
          "Audio no disponible"
        )}
        {post.previewStartSec > 0 &&
          ` La publicación empieza en 0:${String(post.previewStartSec).padStart(2, "0")}.`}
      </p>
      {post.hasLyrics && <PostLyrics postId={post.id} timeMs={active && mode === "preview" ? time * 1000 : null} />}
    </section>
  );
}
