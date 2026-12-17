import type { SpaceTile, SpaceTileInput, TileKind } from "@/lib/types";

/** Ficha en edición: lo que se ve y lo que se enviará a la API. */
export interface Draft {
  key: string;
  view: SpaceTile;
  input: SpaceTileInput;
}
export type Look = Pick<SpaceTile, "cols" | "rows" | "theme" | "color" | "font">;

let seq = 0;
export const key = () => `n${++seq}`;

/** Convierte una ficha guardada en borrador (las referencias van por id). */
export function toDraft(t: SpaceTile): Draft {
  const look = { cols: t.cols, rows: t.rows, theme: t.theme, color: t.color, font: t.font };
  const input: SpaceTileInput =
    t.kind === "artist"
      ? { kind: "artist", artistId: t.artist!.id, ...look }
      : t.kind === "song" || t.kind === "album"
        ? { kind: t.kind, songId: t.song!.id, ...look }
        : t.kind === "photo" && t.gif
          ? { kind: "photo", gifId: t.gif.id, text: t.text, ...look }
          : t.kind === "photo" || t.kind === "video"
            ? { kind: t.kind, mediaId: t.media!.id, text: t.text, ...look }
          : { kind: t.kind, text: t.text ?? "", ...look };
  return { key: t.id, view: t, input };
}

/** Máximo de caracteres del texto editable de cada tipo de ficha (los mismos que el servidor). */
export const TEXT_LIMIT: Partial<Record<TileKind, number>> = { header: 40, note: 140, photo: 80, video: 80 };

/** Píldora de los botones del editor. */
export const PILL = "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors";
