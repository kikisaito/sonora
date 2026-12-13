"use client";

import Link from "next/link";
import { DiscIcon, Music2Icon, UserRoundIcon } from "lucide-react";
import type { SpaceTile as Tile } from "@/lib/types";

/** Datos visibles de una ficha, sea cual sea su tipo. */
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

/**
 * Ficha del Space. Encabezado: ocupa toda la fila, sin caja. Nota: texto.
 * Música: con tema «cover» la imagen llena la ficha; en los demás temas
 * la portada va en miniatura sobre vidrio, blanco o negro.
 */
export function SpaceTileView({ tile, interactive = true }: { tile: Tile; interactive?: boolean }) {
  if (tile.kind === "header") {
    return <h3 className="font-display col-span-full px-1 pt-4 text-3xl leading-none sm:text-4xl">{tile.text}</h3>;
  }
  const c = content(tile);
  const wide = tile.size === "wide" ? "col-span-2" : "";
  const shell = `relative flex flex-col overflow-hidden rounded-[22px] ${tile.size === "wide" ? "aspect-[2/1]" : "aspect-square"} ${THEME[tile.theme]}`;

  if (tile.kind === "note") {
    return (
      <div className={`${wide} ${shell} justify-end p-5`}>
        <p className="text-lg leading-snug [overflow-wrap:anywhere]">{tile.text}</p>
      </div>
    );
  }

  const body =
    tile.theme === "cover" ? (
      <>
        {c.image ? <img src={c.image} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <span className="aurora absolute inset-0" />}
        <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
        <span className="relative mt-auto p-4">
          <span className="block truncate text-lg font-bold leading-tight">{c.title}</span>
          <span className="block truncate text-sm text-white/75">{c.sub}</span>
        </span>
      </>
    ) : (
      <span className="flex h-full flex-col p-4">
        <span className="flex items-start justify-between">
          {c.image ? (
            <img src={c.image} alt="" className={`size-20 object-cover shadow-lg ${tile.kind === "artist" ? "rounded-full" : "rounded-xl"}`} />
          ) : (
            <span className="aurora size-20 rounded-xl" />
          )}
          <c.Icon className="size-4 opacity-60" />
        </span>
        <span className="mt-auto">
          <span className="block truncate text-lg font-bold leading-tight">{c.title}</span>
          <span className={`block truncate text-sm ${tile.theme === "light" ? "text-black/60" : "text-white/65"}`}>{c.sub}</span>
        </span>
      </span>
    );

  return interactive && c.href ? (
    <Link href={c.href} className={`${wide} ${shell} transition-transform active:scale-[0.98]`}>
      {body}
    </Link>
  ) : (
    <div className={`${wide} ${shell}`}>{body}</div>
  );
}
