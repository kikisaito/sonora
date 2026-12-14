"use client";

import { useEffect, useRef } from "react";
import type { GifRef } from "@/lib/types";

/** Reproduce el vídeo solo mientras se ve en pantalla (el muro no carga todos a la vez). */
function useAutoplayWhenVisible() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void v.play().catch(() => undefined);
        else v.pause();
      },
      { threshold: 0.4 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return ref;
}

function ClipVideo({
  src,
  poster,
  className,
}: {
  src: string;
  poster: string | null;
  className: string;
}) {
  const ref = useAutoplayWhenVisible();
  // Sin sonido: lo que suena es la canción
  return (
    <video
      ref={ref}
      src={src}
      poster={poster ?? undefined}
      muted
      loop
      playsInline
      preload="metadata"
      aria-label="Vídeo de la publicación"
      className={className}
    />
  );
}

/**
 * Lo que acompaña a la canción en una publicación: vídeo corto, GIF de GIPHY
 * o foto (la del post o, si no hay, la portada del álbum).
 */
export function PostMedia({
  post,
  className,
  imageAlt,
}: {
  post: {
    imageUrl: string | null;
    videoUrl: string | null;
    gif: GifRef | null;
    song: { title: string; coverUrl: string | null };
  };
  className: string;
  imageAlt: string;
}) {
  if (post.videoUrl)
    return (
      <ClipVideo
        src={post.videoUrl}
        poster={post.song.coverUrl}
        className={className}
      />
    );
  if (post.gif) {
    return (
      <span className="relative block">
        <img
          src={post.gif.url}
          alt={`GIF de la publicación de ${post.song.title}`}
          width={post.gif.width}
          height={post.gif.height}
          className={className}
          loading="lazy"
        />
        <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">
          GIPHY
        </span>
      </span>
    );
  }
  if (post.imageUrl)
    return (
      <img
        src={post.imageUrl}
        alt={imageAlt}
        className={className}
        loading="lazy"
      />
    );
  return null;
}
