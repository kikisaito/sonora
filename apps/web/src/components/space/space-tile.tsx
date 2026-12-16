"use client";

import { fontClass } from "@/lib/fonts";
import type { FontId } from "@/lib/types";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DiscIcon, Music2Icon, UserRoundIcon } from "lucide-react";
import type { SpaceTile as Tile } from "@/lib/types";
import { prefersDarkText, safeHex } from "@/lib/colors";

/** Datos visibles de una ficha de música o texto. */
function content(t: Tile) {
  if (t.kind === "artist" && t.artist) return { image: t.artist.imageUrl, title: t.artist.name, sub: "Artista", href: `/artist/${t.artist.id}`, Icon: UserRoundIcon };
  if (t.kind === "album" && t.song) return { image: t.song.coverUrl, title: t.song.albumTitle ?? t.song.title, sub: t.song.artists.join(", "), href: `/song/${t.song.id}`, Icon: DiscIcon };
  if (t.song) return { image: t.song.coverUrl, title: t.song.title, sub: t.song.artists.join(", "), href: `/song/${t.song.id}`, Icon: Music2Icon };
  return { image: null, title: t.text ?? "", sub: "", href: null, Icon: Music2Icon };
}

const THEME = {
  cover: "text-white",
  glass: "glass text-white",
  light: "bg-white text-black",
  dark: "bg-black text-white ring-1 ring-white/10",
} as const;

/** Ancho: en el móvil la rejilla tiene 2 columnas, así que 3 y 4 se quedan en 2. */
const COL_SPAN = { 1: "col-span-1", 2: "col-span-2", 3: "col-span-2 sm:col-span-3", 4: "col-span-2 sm:col-span-4" } as const;
const ROW_SPAN = { 1: "row-span-1", 2: "row-span-2", 3: "row-span-3", 4: "row-span-4" } as const;
const clamp = (n: number) => Math.min(4, Math.max(1, Math.round(n))) as 1 | 2 | 3 | 4;

export function spanClass(t: Pick<Tile, "cols" | "rows">): string {
  return `${COL_SPAN[clamp(t.cols)]} ${ROW_SPAN[clamp(t.rows)]}`;
}

/**
 * Fondo de color elegido: en fichas de texto o con tema vidrio/blanco/negro
 * se pinta el fondo (y el texto se adapta); en portadas, fotos y vídeos se
 * usa como velo de color en la parte baja.
 */
function colorLook(t: Tile): { style?: CSSProperties; textClass?: string; veil?: string } {
  const c = safeHex(t.color);
  if (!c) return {};
  const onMedia = t.kind === "photo" || t.kind === "video" || (t.theme === "cover" && t.kind !== "note");
  if (onMedia) return { veil: `linear-gradient(to top, ${c}e6 0%, ${c}66 40%, transparent 75%)` };
  return { style: { background: `linear-gradient(160deg, ${c}, color-mix(in oklab, ${c} 72%, black))` }, textClass: prefersDarkText(c) ? "text-black" : "text-white" };
}

/** Vídeo en bucle y sin sonido; con "reducir movimiento" no arranca solo. */
function LoopVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setReduced(mq.matches);
      if (mq.matches) ref.current?.pause();
      else void ref.current?.play().catch(() => undefined);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return <video ref={ref} src={src} muted loop playsInline autoPlay={!reduced} controls={reduced} preload="metadata" className="absolute inset-0 h-full w-full object-cover" />;
}

/**
 * Ficha del Space. Ocupa `cols` × `rows` celdas de la rejilla. Música: con
 * tema «cover» la imagen llena la ficha; en los demás temas la portada va en
 * miniatura. Foto/GIF/vídeo: llenan la ficha, con pie opcional.
 */
export function SpaceTileView({ tile, interactive = true, className = "" }: { tile: Tile; interactive?: boolean; className?: string }) {
  const color = colorLook(tile);
  // Al ver el Space (no al editarlo), la ficha se eleva al pasar el cursor y se
  // ilumina con un degradado del color que eligió la persona (blanco si no eligió)
  const glow = { ...color.style, "--glow": safeHex(tile.color) ?? "#ffffff" } as CSSProperties;
  const shell = `relative flex h-full min-h-0 flex-col overflow-hidden rounded-[22px] ${interactive ? "card-lift space-glow" : ""} ${THEME[tile.theme]} ${color.textClass ?? ""} ${className}`;
  const veil = color.veil && <span className="pointer-events-none absolute inset-0" style={{ background: color.veil }} />;

  if (tile.kind === "photo" || tile.kind === "video") {
    const m = tile.media;
    return (
      <figure className={`${shell} bg-white/[0.04] text-white`} style={glow}>
        {tile.gif ? (
          <>
            <img src={tile.gif.url} alt={tile.text ?? "GIF"} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">GIPHY</span>
          </>
        ) : m?.url ? (
          m.kind === "video" ? <LoopVideo src={m.url} /> : <img src={m.url} alt={tile.text ?? ""} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="aurora absolute inset-0" />
        )}
        {veil}
        {tile.text && (
          <figcaption className="relative mt-auto bg-gradient-to-t from-black/70 to-transparent p-4 pt-10 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">
            {tile.text}
          </figcaption>
        )}
      </figure>
    );
  }

  if (tile.kind === "note") {
    return (
      <div className={`${shell} justify-end p-5`} style={glow}>
        <p className={`leading-snug [overflow-wrap:anywhere] ${tile.cols > 1 && tile.rows > 1 ? "font-display text-3xl" : "text-lg"} ${fontClass(tile.font)}`}>{tile.text}</p>
      </div>
    );
  }

  const c = content(tile);
  const big = tile.cols > 1 && tile.rows > 1;
  const body =
    tile.theme === "cover" ? (
      <>
        {c.image ? <img src={c.image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" /> : <span className="aurora absolute inset-0" />}
        <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
        {veil}
        <span className="relative mt-auto p-4">
          <span className={`block truncate font-bold leading-tight ${big ? "font-display text-3xl" : "text-lg"}`}>{c.title}</span>
          <span className="block truncate text-sm text-white/70">{c.sub}</span>
        </span>
      </>
    ) : (
      <span className="flex h-full flex-col p-4">
        <span className="flex items-start justify-between">
          {c.image ? (
            <img src={c.image} alt="" className={`object-cover shadow-lg ${big ? "size-32" : "size-16 sm:size-20"} ${tile.kind === "artist" ? "rounded-full" : "rounded-xl"}`} />
          ) : (
            <span className="aurora size-16 rounded-xl" />
          )}
          <c.Icon className="size-4 opacity-60" />
        </span>
        <span className="mt-auto min-w-0">
          <span className={`block truncate font-bold leading-tight ${big ? "font-display text-3xl" : "text-lg"}`}>{c.title}</span>
          <span className="block truncate text-sm opacity-65">{c.sub}</span>
        </span>
      </span>
    );

  return interactive && c.href ? (
    <Link href={c.href} className={`${shell} transition-transform active:scale-[0.98]`} style={glow}>
      {body}
    </Link>
  ) : (
    <div className={shell} style={glow}>
      {body}
    </div>
  );
}

/**
 * Rejilla del Space: 2 columnas en el móvil y 4 desde sm. Las filas miden lo
 * mismo que las columnas (celdas cuadradas, con container query), así una
 * ficha de 2×1 es el doble de ancha que alta. Los encabezados parten la
 * rejilla en secciones.
 */
export function SpaceGrid<T>({ items, tileOf, render }: { items: T[]; tileOf: (item: T) => Tile; render: (item: T, index: number) => ReactNode }) {
  const sections: { header: { item: T; index: number } | null; cells: { item: T; index: number }[] }[] = [{ header: null, cells: [] }];
  items.forEach((item, index) => {
    if (tileOf(item).kind === "header") sections.push({ header: { item, index }, cells: [] });
    else sections[sections.length - 1]!.cells.push({ item, index });
  });
  return (
    <div className="space-y-4 [container-type:inline-size]">
      {sections.map((s, i) =>
        !s.header && !s.cells.length ? null : (
          <Fragment key={i}>
            {s.header && render(s.header.item, s.header.index)}
            {s.cells.length > 0 && (
              <div className="grid grid-flow-row-dense grid-cols-2 gap-3 [grid-auto-rows:calc((100cqw-0.75rem)/2)] sm:grid-cols-4 sm:[grid-auto-rows:calc((100cqw-2.25rem)/4)]">
                {s.cells.map((c) => render(c.item, c.index))}
              </div>
            )}
          </Fragment>
        ),
      )}
    </div>
  );
}

export function SpaceHeader({ text, font }: { text: string | null; font?: FontId }) {
  return <h3 className={`font-display px-1 pt-4 text-3xl leading-none sm:text-4xl ${fontClass(font)}`}>{text}</h3>;
}
