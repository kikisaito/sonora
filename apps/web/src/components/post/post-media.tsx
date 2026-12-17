"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { GifRef, PostMediaItem } from "@/lib/types";
import { cover, coverSrcSet, isCover } from "@/lib/cover";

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
  priority = false,
}: {
  post: {
    imageUrl: string | null;
    videoUrl: string | null;
    gif: GifRef | null;
    media?: PostMediaItem[];
    song: { title: string; coverUrl: string | null };
  };
  className: string;
  imageAlt: string;
  /** Es la imagen principal de la pantalla (LCP): se pide ya y con prioridad. */
  priority?: boolean;
}) {
  const media = post.media ?? [];
  if (media.length > 1) return <MediaCarousel items={media} title={post.song.title} poster={post.song.coverUrl} />;
  if (media.length === 1) return <Slide item={media[0]!} title={post.song.title} poster={post.song.coverUrl} className={className} alt={imageAlt} />;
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
  if (post.imageUrl) {
    // Las portadas son cuadradas: con medidas reservan su hueco (sin saltos) y
    // con srcset el navegador elige el tamaño (250, 500 o 1000 px)
    const square = isCover(post.imageUrl);
    return (
      <img
        src={square ? cover(post.imageUrl, 1000) : post.imageUrl}
        srcSet={coverSrcSet(post.imageUrl)}
        sizes={square ? "(max-width: 640px) 100vw, 450px" : undefined}
        width={square ? 1000 : undefined}
        height={square ? 1000 : undefined}
        alt={imageAlt}
        className={className}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
      />
    );
  }
  return null;
}

/** Un elemento del carrusel: foto, vídeo (sin sonido, solo a la vista) o GIF con su marca. */
function Slide({ item, title, poster, className, alt }: { item: PostMediaItem; title: string; poster: string | null; className: string; alt: string }) {
  if (item.kind === "video") return <ClipVideo src={item.url} poster={poster} className={className} />;
  if (item.kind === "gif")
    return (
      <span className="relative block h-full">
        <img src={item.url} alt={`GIF de la publicación de ${title}`} className={className} loading="lazy" />
        <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">GIPHY</span>
      </span>
    );
  return <img src={item.url} alt={alt} width={item.width ?? undefined} height={item.height ?? undefined} className={className} loading="lazy" />;
}

/**
 * Carrusel de hasta 10 fotos, vídeos o GIF: se desliza con el dedo (scroll con
 * imán), con flechas al pasar el ratón, puntos y contador. Las flechas no
 * abren la publicación (la tarjeta es un enlace).
 */
function MediaCarousel({ items, title, poster }: { items: PostMediaItem[]; title: string; poster: string | null }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);
  const go = (e: React.MouseEvent, to: number) => {
    e.preventDefault();
    e.stopPropagation();
    const el = track.current;
    if (!el) return;
    const i = Math.max(0, Math.min(items.length - 1, to));
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };
  const arrow = "absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition-opacity group-hover/carrusel:grid disabled:opacity-0";
  return (
    <div className="group/carrusel relative" role="region" aria-roledescription="carrusel" aria-label={`${items.length} fotos y vídeos de la publicación`}>
      <div ref={track} className="flex aspect-[4/5] snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((it, i) => (
          <div key={i} className="h-full w-full shrink-0 snap-center snap-always" aria-roledescription="diapositiva" aria-label={`${i + 1} de ${items.length}`}>
            <Slide item={it} title={title} poster={poster} className="h-full w-full bg-muted object-cover" alt={`Foto ${i + 1} de la publicación de ${title}`} />
          </div>
        ))}
      </div>
      <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold tabular-nums text-white backdrop-blur">
        {index + 1}/{items.length}
      </span>
      <button type="button" aria-label="Anterior" onClick={(e) => go(e, index - 1)} disabled={index === 0} className={`${arrow} left-2`}>
        <ChevronLeftIcon className="size-5" />
      </button>
      <button type="button" aria-label="Siguiente" onClick={(e) => go(e, index + 1)} disabled={index === items.length - 1} className={`${arrow} right-2`}>
        <ChevronRightIcon className="size-5" />
      </button>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1.5" aria-hidden>
        {items.map((_, i) => (
          <span key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-4 bg-white" : "w-1.5 bg-white/55"}`} />
        ))}
      </div>
    </div>
  );
}

