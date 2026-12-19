"use client";

import { fadeImg } from "@/lib/fade-img";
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
          ref={fadeImg}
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
        // La principal de la pantalla no se funde: retrasaría su pintado (LCP)
        ref={priority ? undefined : fadeImg}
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
        <img ref={fadeImg} src={item.url} alt={`GIF de la publicación de ${title}`} className={className} loading="lazy" />
        <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">GIPHY</span>
      </span>
    );
  return <img ref={fadeImg} src={item.url} alt={alt} width={item.width ?? undefined} height={item.height ?? undefined} className={className} loading="lazy" />;
}

/**
 * Carrusel de hasta 10 fotos, vídeos o GIF. Se pasa de todas las formas:
 * deslizando con el dedo (scroll con imán), ARRASTRANDO con el ratón, con la
 * rueda o el panel táctil, con las flechas (siempre visibles con ratón) y con
 * el teclado (← →). La tarjeta es un enlace: ni las flechas ni soltar tras
 * arrastrar abren la publicación, y las fotos no se pueden arrastrar fuera.
 */
function MediaCarousel({ items, title, poster }: { items: PostMediaItem[]; title: string; poster: string | null }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  /** Destino de un desplazamiento suave en curso (dos pulsaciones rápidas avanzan dos). */
  const pending = useRef<number | null>(null);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const w = Math.max(1, el.clientWidth);
      setIndex(Math.round(el.scrollLeft / w));
      if (pending.current !== null && Math.abs(el.scrollLeft - pending.current * w) < 2) pending.current = null;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);
  const goTo = (to: number) => {
    const el = track.current;
    if (!el) return;
    const i = Math.max(0, Math.min(items.length - 1, to));
    pending.current = i;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };
  const current = () => pending.current ?? index;
  const go = (e: React.MouseEvent, step: number) => {
    e.preventDefault();
    e.stopPropagation();
    goTo(current() + step);
  };

  // Arrastrar con el ratón (el dedo ya lo hace el navegador con el scroll nativo)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = track.current;
    if (!el) return;
    drag.current = { id: e.pointerId, x: e.clientX, left: el.scrollLeft, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = track.current;
    if (!d || !el || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 6) return;
    if (!d.moved) {
      d.moved = true;
      el.setPointerCapture(e.pointerId);
      // Sin imán mientras se arrastra (si no, el navegador lo devuelve a su sitio)
      el.style.scrollSnapType = "none";
      el.style.scrollBehavior = "auto";
    }
    el.scrollLeft = d.left - dx;
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = track.current;
    drag.current = null;
    if (!d || !el || !d.moved) return;
    // El clic que sigue al soltar no abre la publicación; si no llega, no se
    // queda pendiente (se tragaría el siguiente clic de verdad, p. ej. una flecha)
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 0);
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const dx = e.clientX - d.x;
    const from = Math.round(d.left / Math.max(1, el.clientWidth));
    // Basta con arrastrar un 15 % para pasar a la siguiente
    const to = Math.abs(dx) > el.clientWidth * 0.15 ? from + (dx < 0 ? 1 : -1) : from;
    el.style.scrollSnapType = "";
    el.style.scrollBehavior = "";
    goTo(to);
  };

  const arrow =
    "absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/15 backdrop-blur transition-opacity hover:bg-black/75 group-hover/carrusel:grid disabled:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:grid";
  return (
    <div
      className="group/carrusel relative"
      role="region"
      aria-roledescription="carrusel"
      aria-label={`${items.length} fotos y vídeos de la publicación`}
      onClickCapture={(e) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        ref={track}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          goTo(current() + (e.key === "ArrowRight" ? 1 : -1));
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDragStart={(e) => e.preventDefault()}
        className="flex aspect-[4/5] cursor-grab select-none snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-white active:cursor-grabbing [&::-webkit-scrollbar]:hidden [&_img]:[-webkit-user-drag:none]"
      >
        {items.map((it, i) => (
          <div key={i} className="h-full w-full shrink-0 snap-center snap-always" aria-roledescription="diapositiva" aria-label={`${i + 1} de ${items.length}`}>
            <Slide item={it} title={title} poster={poster} className="pointer-events-none h-full w-full bg-muted object-cover" alt={`Foto ${i + 1} de la publicación de ${title}`} />
          </div>
        ))}
      </div>
      <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold tabular-nums text-white backdrop-blur">
        {index + 1}/{items.length}
      </span>
      <button type="button" aria-label="Anterior" onClick={(e) => go(e, -1)} disabled={index === 0} className={`${arrow} left-2`}>
        <ChevronLeftIcon className="size-5" />
      </button>
      <button type="button" aria-label="Siguiente" onClick={(e) => go(e, 1)} disabled={index === items.length - 1} className={`${arrow} right-2`}>
        <ChevronRightIcon className="size-5" />
      </button>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1.5" aria-hidden>
        {items.map((_, i) => (
          <span key={i} className={`h-1.5 rounded-full transition-[width,background-color] duration-(--dur-base) ease-(--ease-out) ${i === index ? "w-4 bg-white" : "w-1.5 bg-white/55"}`} />
        ))}
      </div>
    </div>
  );
}
