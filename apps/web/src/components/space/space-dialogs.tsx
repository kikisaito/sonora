"use client";

/**
 * Diálogos del editor del Space (agregar, ajustar y editar el texto de una
 * ficha). Van aparte para que quien solo VE un Space no los descargue: el
 * editor los carga al abrirlos.
 */

import { FontPicker } from "@/components/post/post-style";
import { useState } from "react";
import {
  ChevronLeftIcon,
  DiscIcon,
  FilmIcon,
  Heading1Icon,
  ImageIcon,
  Loader2Icon,
  MinusIcon,
  Music2Icon,
  PlusIcon,
  StickyNoteIcon,
  UploadIcon,
  UserRoundIcon,
  SmileIcon,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { GifView, SpaceMedia, SpaceTile, SpaceTileInput, TileKind, TileTheme, TrackSearchResult } from "@/lib/types";
import { useGifsEnabled } from "@/lib/hooks";
import { GifPicker } from "@/components/gif/gif-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ColorRow } from "@/components/post/post-style";
import { SpaceHeader, SpaceTileView } from "./space-tile";
import { TrackPicker } from "./track-picker";

import { key, PILL, TEXT_LIMIT, type Draft, type Look } from "./space-draft";

const KINDS: { kind: TileKind; label: string; title: string; hint: string; Icon: typeof Music2Icon }[] = [
  { kind: "song", label: "Canción", title: "Agregar canción", hint: "Una canción que te define", Icon: Music2Icon },
  { kind: "album", label: "Álbum", title: "Agregar álbum", hint: "Un disco que escuchas entero", Icon: DiscIcon },
  { kind: "artist", label: "Artista", title: "Agregar artista", hint: "Alguien que no puede faltar", Icon: UserRoundIcon },
  { kind: "photo", label: "Foto o GIF", title: "Agregar foto o GIF", hint: "Un concierto, tu tocadiscos, un meme", Icon: ImageIcon },
  { kind: "video", label: "Vídeo", title: "Agregar vídeo", hint: "Hasta 60 s, en bucle y sin sonido", Icon: FilmIcon },
  { kind: "note", label: "Nota", title: "Agregar nota", hint: "Un texto corto, a tu manera", Icon: StickyNoteIcon },
  { kind: "header", label: "Encabezado", title: "Agregar encabezado", hint: "Un título para ordenar tu Space", Icon: Heading1Icon },
];

const THEMES: { theme: TileTheme; label: string }[] = [
  { theme: "cover", label: "Portada" },
  { theme: "glass", label: "Vidrio" },
  { theme: "light", label: "Blanco" },
  { theme: "dark", label: "Negro" },
];

const IMAGE_MAX = 10 * 1024 * 1024;
const VIDEO_MAX = 20 * 1024 * 1024;

function themesFor(kind: TileKind) {
  if (kind === "note") return THEMES.filter((t) => t.theme !== "cover");
  return THEMES;
}
const hasTheme = (kind: TileKind) => kind !== "photo" && kind !== "video" && kind !== "header";

/** Ancho, alto, tema y color de una ficha (al agregarla y al editarla). */
function LookControls({ kind, look, onChange }: { kind: TileKind; look: Look; onChange: (l: Look) => void }) {
  const set = (patch: Partial<Look>) => onChange({ ...look, ...patch });
  const fontPicker = (kind === "note" || kind === "header") && <FontPicker value={look.font} onChange={(font) => set({ font })} sample={kind === "header" ? "Título" : "Nota"} />;
  if (kind === "header") return <div className="space-y-4">{fontPicker}</div>;
  return (
    <div className="space-y-4">
      {fontPicker}
      <div className="grid grid-cols-2 gap-3">
        <Stepper label="Ancho" value={look.cols} onChange={(cols) => set({ cols })} />
        <Stepper label="Alto" value={look.rows} onChange={(rows) => set({ rows })} />
      </div>
      {hasTheme(kind) && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tema">
          {themesFor(kind).map((t) => (
            <button key={t.theme} type="button" aria-pressed={look.theme === t.theme} onClick={() => set({ theme: t.theme })} className={`${PILL} ${look.theme === t.theme ? "bg-white text-black" : "bg-white/10 hover:bg-white/15"}`}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <p className="text-sm font-medium">Color</p>
        <ColorRow value={look.color} onChange={(color) => set({ color })} allowNone />
      </div>
    </div>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between rounded-2xl bg-white/[0.07] p-1.5 pl-4 ring-1 ring-white/10">
      <span className="text-sm font-medium">
        {label} <span className="tabular-nums text-white/65">{value}</span>
      </span>
      <span className="flex gap-1">
        <button type="button" aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= 1} onClick={() => onChange(value - 1)} className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/15 disabled:opacity-30">
          <MinusIcon className="size-4" />
        </button>
        <button type="button" aria-label={`Más ${label.toLowerCase()}`} disabled={value >= 4} onClick={() => onChange(value + 1)} className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/15 disabled:opacity-30">
          <PlusIcon className="size-4" />
        </button>
      </span>
    </div>
  );
}

/** Vista previa a escala: la ficha dentro de una rejilla de 4 columnas como la del perfil. */
function Preview({ tile }: { tile: SpaceTile }) {
  if (tile.kind === "header") return <SpaceHeader text={tile.text} font={tile.font} />;
  return (
    <div className="[container-type:inline-size]">
      <div className="grid grid-cols-4 gap-2 [grid-auto-rows:calc((100cqw-1.5rem)/4)]">
        <div style={{ gridColumn: `span ${tile.cols}`, gridRow: `span ${tile.rows}` }}>
          <SpaceTileView tile={tile} interactive={false} />
        </div>
      </div>
    </div>
  );
}

/** Panel para agregar una ficha: tipo → contenido → aspecto. */
export function AddTile({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (d: Draft) => void }) {
  const [kind, setKind] = useState<TileKind | null>(null);
  const [picked, setPicked] = useState<TrackSearchResult | null>(null);
  const [media, setMedia] = useState<SpaceMedia | null>(null);
  // Una ficha de foto también puede ser un GIF de GIPHY
  const [gif, setGif] = useState<GifView | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const gifsEnabled = useGifsEnabled();
  const [uploading, setUploading] = useState(false);
  const [text, setText] = useState("");
  const [look, setLook] = useState<Look>({ cols: 1, rows: 1, theme: "cover", color: null, font: "sonora" });

  function reset() {
    setKind(null);
    setPicked(null);
    setMedia(null);
    setGif(null);
    setText("");
    setLook({ cols: 1, rows: 1, theme: "cover", color: null, font: "sonora" });
  }
  function choose(k: TileKind) {
    setKind(k);
    // Por defecto: fotos y vídeos en 2×2, encabezados a todo lo ancho, notas en vidrio
    setLook({ cols: k === "photo" || k === "video" ? 2 : 1, rows: k === "photo" || k === "video" ? 2 : 1, theme: k === "note" ? "glass" : "cover", color: null, font: "sonora" });
  }

  async function upload(file: File) {
    const max = kind === "video" ? VIDEO_MAX : IMAGE_MAX;
    if (file.size > max) {
      toast.error(kind === "video" ? "El vídeo debe pesar menos de 20 MB" : "La imagen debe pesar menos de 10 MB");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const m = await api<SpaceMedia>("/api/me/space/media", { method: "POST", form });
      if ((kind === "video") !== (m.kind === "video")) {
        toast.error(kind === "video" ? "Eso es una imagen: usa «Foto o GIF»" : "Eso es un vídeo: usa «Vídeo»");
        return;
      }
      setMedia(m);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  const music = kind === "song" || kind === "album" || kind === "artist";
  const isMedia = kind === "photo" || kind === "video";
  const hasMedia = !!media || (kind === "photo" && !!gif);
  const ready = music ? !!picked : isMedia ? hasMedia : text.trim().length > 0;

  function draft(): Draft | null {
    if (!kind || !ready) return null;
    const track = picked ? { provider: picked.provider, providerTrackId: picked.providerTrackId } : undefined;
    const view: SpaceTile = {
      id: key(),
      kind,
      ...look,
      text: music ? null : text.trim() || null,
      media: isMedia ? media : null,
      gif: kind === "photo" && gif ? { id: gif.id, url: gif.url, width: gif.width, height: gif.height } : null,
      song: picked && kind !== "artist" ? { id: "", title: picked.title, albumTitle: picked.albumTitle, coverUrl: picked.coverUrl, artists: picked.artistNames } : null,
      artist: picked && kind === "artist" ? { id: "", name: picked.artistNames[0] ?? picked.title, imageUrl: picked.coverUrl } : null,
    };
    const input: SpaceTileInput =
      kind === "artist" || kind === "song" || kind === "album"
        ? { kind, track, ...look }
        : kind === "photo" && gif
          ? { kind: "photo", gifId: gif.id, text: text.trim() || null, ...look }
          : kind === "photo" || kind === "video"
            ? { kind, mediaId: media!.id, text: text.trim() || null, ...look }
          : { kind, text: text.trim(), ...look };
    return { key: view.id, view, input };
  }
  const preview = draft();

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          reset();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] gap-5 overflow-y-auto p-6 sm:max-w-lg">
        <div className="flex items-center gap-2">
          {kind && (
            <button type="button" aria-label="Volver" onClick={() => (picked || media || gif ? (setPicked(null), setMedia(null), setGif(null)) : reset())} className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/15">
              <ChevronLeftIcon className="size-4" />
            </button>
          )}
          <DialogTitle className="font-display text-2xl">{kind ? KINDS.find((k) => k.kind === kind)!.title : "Agregar a tu Space"}</DialogTitle>
        </div>

        {!kind && (
          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {KINDS.map((k) => (
              <li key={k.kind}>
                <button type="button" onClick={() => choose(k.kind)} className="flex h-full w-full items-center gap-3 rounded-2xl bg-white/[0.04] p-3 text-left hover:bg-white/10">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-black">
                    <k.Icon className="size-5" />
                  </span>
                  <span>
                    <span className="block font-semibold">{k.label}</span>
                    <span className="block text-sm text-white/65">{k.hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {music && !picked && <TrackPicker onPick={setPicked} placeholder={kind === "artist" ? "Busca una canción de ese artista" : undefined} />}

        {kind === "photo" && !hasMedia && gifsEnabled && (
          <>
            <Button type="button" variant="secondary" className="w-full rounded-full" onClick={() => setGifOpen(true)}>
              <SmileIcon /> Buscar un GIF en GIPHY
            </Button>
            <GifPicker open={gifOpen} onOpenChange={setGifOpen} onPick={setGif} />
          </>
        )}

        {isMedia && !hasMedia && (
          <label className={`grid cursor-pointer place-items-center gap-2 rounded-[22px] border border-dashed border-white/25 px-6 py-12 text-center hover:bg-white/[0.07] ${uploading ? "pointer-events-none opacity-70" : ""}`}>
            {uploading ? <Loader2Icon className="size-7 animate-spin" /> : <UploadIcon className="size-7" />}
            <span className="font-semibold">{uploading ? "Subiendo…" : kind === "video" ? "Elige un vídeo" : "Elige una foto o un GIF"}</span>
            <span className="text-sm text-white/55">{kind === "video" ? "MP4, MOV o WebM · hasta 60 s y 20 MB" : "JPG, PNG, WebP o GIF · hasta 10 MB"}</span>
            <input
              type="file"
              hidden
              accept={kind === "video" ? "video/mp4,video/quicktime,video/webm" : "image/jpeg,image/png,image/webp,image/gif,image/avif"}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </label>
        )}

        {kind && !music && (!isMedia || hasMedia) && (
          <textarea
            autoFocus={!isMedia}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={kind === "header" ? 40 : isMedia ? 80 : 140}
            rows={kind === "header" || isMedia ? 1 : 3}
            placeholder={kind === "header" ? "Por ejemplo: Para correr" : isMedia ? "Pie (opcional)" : "Escribe algo sobre tu música"}
            className="w-full resize-none rounded-2xl bg-white/[0.07] p-4 text-lg outline-none placeholder:text-white/55 focus-visible:ring-2 focus-visible:ring-white/50"
          />
        )}

        {preview && (
          <>
            <Preview tile={preview.view} />
            <LookControls kind={kind!} look={look} onChange={setLook} />
            <button
              type="button"
              onClick={() => {
                onAdd(preview);
                onClose();
                reset();
              }}
              className="h-12 rounded-full bg-white font-semibold text-black active:scale-[0.98]"
            >
              Agregar a Space
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Ajustar una ficha ya puesta (en modo edición). */
export function AdjustTile({ draft, onClose, onChange }: { draft: Draft | null; onClose: () => void; onChange: (d: Draft) => void }) {
  if (!draft) return null;
  const v = draft.view;
  const setLook = (l: Look) => onChange({ ...draft, view: { ...v, ...l }, input: { ...draft.input, ...l } as SpaceTileInput });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] gap-5 overflow-y-auto p-6 sm:max-w-lg">
        <DialogTitle className="font-display text-2xl">Ajustar ficha</DialogTitle>
        <Preview tile={v} />
        <LookControls kind={v.kind} look={{ cols: v.cols, rows: v.rows, theme: v.theme, color: v.color, font: v.font }} onChange={setLook} />
        <button type="button" onClick={onClose} className="h-12 rounded-full bg-white font-semibold text-black">
          Listo
        </button>
      </DialogContent>
    </Dialog>
  );
}

/** Fichas que llevan texto: nota y encabezado (obligatorio) y pie de foto o vídeo (opcional). */

/** Editar solo el texto de una ficha ya puesta, sin rehacerla. */
export function EditText({ draft, onClose, onSave }: { draft: Draft | null; onClose: () => void; onSave: (text: string) => void }) {
  const [text, setText] = useState(draft?.view.text ?? "");
  if (!draft) return null;
  const kind = draft.view.kind;
  const max = TEXT_LIMIT[kind] ?? 140;
  const required = kind === "header" || kind === "note";
  const title = kind === "header" ? "Editar encabezado" : kind === "note" ? "Editar nota" : "Editar pie";
  const empty = required && !text.trim();
  const submit = () => {
    if (empty) return;
    onSave(text.trim());
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-4 p-6 sm:max-w-md">
        <DialogTitle className="font-display text-2xl">{title}</DialogTitle>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-3"
        >
          {kind === "note" ? (
            <Textarea autoFocus aria-label="Texto" value={text} maxLength={max} rows={4} onChange={(e) => setText(e.target.value)} />
          ) : (
            <Input autoFocus aria-label="Texto" value={text} maxLength={max} placeholder={required ? "" : "Pie (opcional)"} onChange={(e) => setText(e.target.value)} />
          )}
          <div className="flex items-center justify-between text-xs text-white/55">
            <span>{empty ? "Escribe algo" : required ? "" : "Déjalo vacío para quitar el pie"}</span>
            <span className="tabular-nums">
              {text.length}/{max}
            </span>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className={`${PILL} bg-white/10 hover:bg-white/15`}>
              Cancelar
            </button>
            <button type="submit" disabled={empty} className={`${PILL} bg-white text-black disabled:opacity-50`}>
              Listo
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Curva suave (sale rápido y frena despacio) para todo el movimiento del editor. */
