"use client";

import { FontPicker } from "@/components/post/post-style";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeftIcon, DiscIcon, FilmIcon, Heading1Icon, ImageIcon, Loader2Icon, MinusIcon,
  Music2Icon, PlusIcon, SlidersHorizontalIcon, StickyNoteIcon, Trash2Icon, UploadIcon, UserRoundIcon,
  SmileIcon, PencilIcon,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { GifView, ProfileSpace, SpaceMedia, SpaceTile, SpaceTileInput, TileKind, TileTheme, TrackSearchResult } from "@/lib/types";
import { useGifsEnabled } from "@/lib/hooks";
import { GifPicker } from "@/components/gif/gif-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ColorRow } from "@/components/post/post-style";
import { SpaceGrid, SpaceHeader, SpaceTileView, spanClass } from "./space-tile";
import { TrackPicker } from "./track-picker";

/** Ficha en edición: lo que se ve y lo que se enviará a la API. */
interface Draft {
  key: string;
  view: SpaceTile;
  input: SpaceTileInput;
}
type Look = Pick<SpaceTile, "cols" | "rows" | "theme" | "color" | "font">;

let seq = 0;
const key = () => `n${++seq}`;

/** Convierte una ficha guardada en borrador (las referencias van por id). */
function toDraft(t: SpaceTile): Draft {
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

const PILL = "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors";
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
function AddTile({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (d: Draft) => void }) {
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
function AdjustTile({ draft, onClose, onChange }: { draft: Draft | null; onClose: () => void; onChange: (d: Draft) => void }) {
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
const TEXT_LIMIT: Partial<Record<TileKind, number>> = { header: 40, note: 140, photo: 80, video: 80 };

/** Editar solo el texto de una ficha ya puesta, sin rehacerla. */
function EditText({ draft, onClose, onSave }: { draft: Draft | null; onClose: () => void; onSave: (text: string) => void }) {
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
const GLIDE = { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } as const;

/** La ficha soltada aterriza en su hueco con suavidad. */
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Ondas de agua donde cae la ficha (del color que eligió la persona; si no, blancas). */
function ripple(x: number, y: number, color: string | null) {
  if (reduceMotion()) return;
  for (const [delay, size] of [[0, 260], [140, 380]] as const) {
    const r = document.createElement("span");
    r.className = "space-ripple";
    r.setAttribute("aria-hidden", "true");
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    r.style.width = r.style.height = `${size}px`;
    r.style.animationDelay = `${delay}ms`;
    r.style.setProperty("--ripple", color ?? "#ffffff");
    r.style.opacity = "0";
    document.body.appendChild(r);
    r.addEventListener("animationend", () => r.remove(), { once: true });
    window.setTimeout(() => r.remove(), 1500);
  }
}

/** Al caer, la gota se asienta con un temblor de gelatina. */
function wobble(el: HTMLElement) {
  if (reduceMotion()) return;
  el.style.transform = "";
  el.animate(
    [
      { transform: "scale(1.07, 0.93)" },
      { transform: "scale(0.96, 1.05)" },
      { transform: "scale(1.02, 0.98)" },
      { transform: "scale(0.995, 1.005)" },
      { transform: "scale(1, 1)" },
    ],
    { duration: 620, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

function land(el: HTMLElement) {
  const from = el.style.translate || "0px 0px";
  el.style.translate = "";
  el.animate([{ translate: from }, { translate: "0px 0px" }], GLIDE);
}

/** Space de un perfil: se ve como mosaico; su dueño puede agregar y editar. */
export function SpaceEditor({ username, space, isMe }: { username: string; space: ProfileSpace; isMe: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [adjusting, setAdjusting] = useState<number | null>(null);
  const [editingText, setEditingText] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saving, setSaving] = useState(false);
  const tiles = editing ? drafts : space.tiles.map(toDraft);

  async function save(next: Draft[]) {
    setSaving(true);
    try {
      const saved = await api<ProfileSpace>("/api/me/space", { method: "PUT", body: { tiles: next.map((d) => d.input) } });
      qc.setQueryData(["space", username], saved);
      setEditing(false);
      toast.success("Space guardado");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function startEditing() {
    setDrafts(space.tiles.map(toDraft));
    setLiftedKey(null);
    setEditing(true);
  }

  // ── Mover y cambiar de tamaño arrastrando (solo al editar) ──
  const els = useRef(new Map<string, HTMLDivElement>());
  const drag = useRef<{ key: string; dx: number; dy: number; x: number; y: number; over: string | null } | null>(null);
  const resize = useRef<{ key: string; x: number; y: number; cols: number; rows: number; stepX: number; stepY: number } | null>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [resizeKey, setResizeKey] = useState<string | null>(null);

  // ── Mantener presionada una ficha (dueño): entra al modo edición y la ficha
  // queda «en la mano» para arrastrarla en el mismo gesto (móvil y web) ──
  const HOLD_MS = 450;
  const hold = useRef<{ timer: number; index: number; pointerId: number; x: number; y: number } | null>(null);
  const handoff = useRef<{ index: number; pointerId: number; x: number; y: number } | null>(null);
  const swallowClick = useRef(false);
  const [holding, setHolding] = useState<number | null>(null);
  // Ficha que se cogió manteniendo presionado: hasta soltarla conserva el mismo
  // contenido que en la vista normal (el toque sigue dirigido a ese elemento y,
  // si se reemplazara, el navegador desplazaría la página en vez de arrastrar)
  const [heldKey, setHeldKey] = useState<string | null>(null);
  // Ficha «levantada» tras mantener presionado en el móvil cuando el navegador
  // no deja seguir el mismo gesto: queda resaltada hasta el siguiente toque
  const [liftedKey, setLiftedKey] = useState<string | null>(null);

  function cancelHold() {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
    setHolding(null);
  }
  function onHoldStart(e: React.PointerEvent, index: number) {
    if (!isMe || editing || (e.pointerType === "mouse" && e.button !== 0)) return;
    const { pointerId, clientX: x, clientY: y } = e;
    cancelHold();
    setHolding(index);
    const timer = window.setTimeout(() => {
      const h = hold.current;
      hold.current = null;
      setHolding(null);
      if (!h) return;
      swallowClick.current = true;
      navigator.vibrate?.(15);
      handoff.current = { index, pointerId, x: h.x, y: h.y };
      startEditing();
    }, HOLD_MS);
    hold.current = { timer, index, pointerId, x, y };
  }
  function onHoldMove(e: React.PointerEvent) {
    const h = hold.current;
    if (!h) return;
    // Si el dedo se mueve antes de tiempo, es que quiere desplazarse por la página
    if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 8) cancelHold();
  }
  /** Ya en modo edición: la ficha presionada pasa a seguir al mismo dedo o ratón. */
  function pickUpHeld(current: Draft[]) {
    const h = handoff.current;
    if (!h) return;
    handoff.current = null;
    const d = current[h.index];
    const el = d && els.current.get(d.key);
    if (!d || !el) return;
    try {
      el.setPointerCapture(h.pointerId);
    } catch {
      return; // ya soltó: se queda en modo edición sin arrastrar
    }
    const r = el.getBoundingClientRect();
    drag.current = { key: d.key, dx: h.x - r.left, dy: h.y - r.top, x: h.x, y: h.y, over: null };
    setDragKey(d.key);
    setHeldKey(d.key);
  }

  /** Foto de dónde está cada ficha antes de reordenar (para animar el cambio). */
  function snapshot() {
    const m = new Map<string, DOMRect>();
    els.current.forEach((el, k) => k !== drag.current?.key && m.set(k, el.getBoundingClientRect()));
    before.current = m;
  }
  /** La ficha arrastrada sigue al puntero, esté donde esté su hueco en la rejilla. */
  function follow() {
    const d = drag.current;
    const el = d && els.current.get(d.key);
    if (!d || !el) return;
    const [tx = 0, ty = 0] = (el.style.translate || "0px 0px").split(" ").map((v) => parseFloat(v) || 0);
    // La deformación de gota (transform) no debe contar al medir dónde está
    const liquid = el.style.transform;
    el.style.transform = "none";
    const r = el.getBoundingClientRect();
    el.style.transform = liquid;
    el.style.translate = `${d.x - d.dx - (r.left - tx)}px ${d.y - d.dy - (r.top - ty)}px`;
  }
  /**
   * Gota: se estira en la dirección del movimiento según la velocidad y, al
   * frenar, vuelve con un pequeño rebote (la transición de `transform`).
   */
  const motion = useRef({ x: 0, y: 0, t: 0, timer: 0 });
  function stretch(el: HTMLElement, x: number, y: number) {
    if (reduceMotion()) return;
    const m = motion.current;
    const now = performance.now();
    const dt = Math.max(8, now - (m.t || now - 16));
    const vx = (x - m.x) / dt;
    const vy = (y - m.y) / dt;
    m.x = x;
    m.y = y;
    m.t = now;
    const k = (v: number) => Math.min(Math.abs(v) * 0.05, 0.12);
    const sx = 1 + k(vx) - k(vy) * 0.5;
    const sy = 1 + k(vy) - k(vx) * 0.5;
    el.style.transform = `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    window.clearTimeout(m.timer);
    m.timer = window.setTimeout(() => (el.style.transform = "scale(1, 1)"), 90);
  }
  // Tras cada cambio de orden: la arrastrada sigue al puntero y las demás se deslizan a su sitio
  useLayoutEffect(() => {
    pickUpHeld(drafts);
    follow();
    const prev = before.current;
    if (!prev) return;
    before.current = null;
    els.current.forEach((el, k) => {
      const p = prev.get(k);
      if (!p) return;
      // Si iba a medio deslizarse, se parte de donde se veía (p) y no hay saltos
      el.getAnimations().forEach((a) => a.cancel());
      const r = el.getBoundingClientRect();
      const dx = p.left - r.left;
      const dy = p.top - r.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }], GLIDE);
    });
  }, [drafts]);

  // Mientras hay una ficha en la mano, el dedo no desplaza la página. El
  // escuchador (no pasivo) tiene que existir ANTES de tocar la pantalla: Chrome
  // decide al empezar el toque si el gesto se puede frenar. Va en `document`
  // porque al entrar en modo edición la ficha tocada se reemplaza y sus eventos
  // ya no suben por el Space. Solo en tu propio perfil.
  useEffect(() => {
    if (!isMe) return;
    const stop = (e: TouchEvent) => {
      if (drag.current || handoff.current) e.preventDefault();
    };
    // El menú del navegador al mantener el dedo quieto cancelaría el arrastre
    const noMenu = (e: Event) => {
      if (drag.current || handoff.current || hold.current) e.preventDefault();
    };
    // Mantener presionada una imagen o un enlace inicia el arrastre NATIVO del
    // navegador (y cancela el nuestro): en las fichas del Space no se permite
    const noNativeDrag = (e: DragEvent) => {
      if ((e.target as Element | null)?.closest?.('section[aria-label="Space"]')) e.preventDefault();
    };
    document.addEventListener("touchmove", stop, { passive: false });
    document.addEventListener("contextmenu", noMenu, true);
    document.addEventListener("dragstart", noNativeDrag, true);
    return () => {
      document.removeEventListener("touchmove", stop);
      document.removeEventListener("contextmenu", noMenu, true);
      document.removeEventListener("dragstart", noNativeDrag, true);
    };
  }, [isMe]);

  function reorder(fromKey: string, toKey: string) {
    snapshot();
    setDrafts((ds) => {
      const from = ds.findIndex((d) => d.key === fromKey);
      const to = ds.findIndex((d) => d.key === toKey);
      if (from < 0 || to < 0 || from === to) return ds;
      const copy = [...ds];
      const [it] = copy.splice(from, 1);
      copy.splice(to, 0, it!);
      return copy;
    });
  }
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= drafts.length) return;
    reorder(drafts[i]!.key, drafts[j]!.key);
  }
  function setSize(key: string, cols: number, rows: number) {
    const max = typeof window !== "undefined" && window.innerWidth < 640 ? 2 : 4;
    const c = Math.min(max, Math.max(1, cols));
    const r = Math.min(4, Math.max(1, rows));
    snapshot();
    setDrafts((ds) =>
      ds.map((d) => (d.key === key && (d.view.cols !== c || d.view.rows !== r) ? { ...d, view: { ...d.view, cols: c, rows: r }, input: { ...d.input, cols: c, rows: r } as SpaceTileInput } : d)),
    );
  }

  function onDragStart(e: React.PointerEvent<HTMLDivElement>, key: string) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, [data-resize]")) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.getAnimations().forEach((a) => a.cancel());
    el.setPointerCapture(e.pointerId);
    drag.current = { key, dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, over: null };
    setDragKey(key);
    setLiftedKey(null);
  }
  const frame = useRef(0);
  function onDragMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    d.x = e.clientX;
    d.y = e.clientY;
    // Un solo cálculo por fotograma, aunque el ratón mande más eventos
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      dragFrame();
    });
  }
  function dragFrame() {
    const d = drag.current;
    if (!d) return;
    follow();
    const moving = els.current.get(d.key);
    if (moving) stretch(moving, d.x, d.y);
    // ¿Sobre qué ficha está? Solo cuenta su parte central (evita que tiemble entre dos)
    let target: string | null = null;
    els.current.forEach((el, k) => {
      if (k === d.key || target) return;
      const r = el.getBoundingClientRect();
      const ix = r.width * 0.2;
      const iy = r.height * 0.2;
      if (d.x > r.left + ix && d.x < r.right - ix && d.y > r.top + iy && d.y < r.bottom - iy) target = k;
    });
    if (target && target !== d.over) reorder(d.key, target);
    d.over = target;
  }
  function onDragEnd() {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
    const d = drag.current;
    const el = d && els.current.get(d.key);
    if (el) land(el);
    if (d && el && dragKey === d.key) {
      window.clearTimeout(motion.current.timer);
      motion.current.t = 0;
      wobble(el);
      ripple(d.x, d.y, drafts.find((x) => x.key === d.key)?.view.color ?? null);
    }
    drag.current = null;
    setDragKey(null);
    setHeldKey(null);
    window.setTimeout(() => (swallowClick.current = false), 50);
  }

  /**
   * El navegador canceló el gesto (en el móvil, un toque que empezó en la vista
   * normal no se puede convertir en arrastre). Se queda en modo edición con la
   * ficha levantada: con el siguiente toque se arrastra al instante.
   */
  function onDragCancel(e: React.PointerEvent<HTMLDivElement>) {
    const held = heldKey;
    onDragEnd();
    if (held && e.pointerType === "touch") {
      setLiftedKey(held);
      toast("Ya puedes moverla: arrástrala a su sitio", { duration: 3000 });
      // Si el dedo llegó a desplazar la página, la ficha levantada vuelve a la vista
      requestAnimationFrame(() => els.current.get(held)?.scrollIntoView({ block: "center", behavior: "smooth" }));
    }
  }

  /**
   * Al reordenar, React mueve el nodo de la ficha y el navegador le quita la
   * captura del puntero: con el dedo, el «soltar» llegaba a otro elemento y la
   * ficha se quedaba en modo arrastre. Mientras se arrastra, la ventana también
   * escucha el movimiento y el final del gesto (las funciones van por un ref
   * para usar siempre las del último render).
   */
  const dragHandlers = useRef({ move: onDragMove, end: onDragEnd });
  useLayoutEffect(() => {
    dragHandlers.current = { move: onDragMove, end: onDragEnd };
  });
  useEffect(() => {
    if (!dragKey) return;
    const move = (e: PointerEvent) => dragHandlers.current.move(e as unknown as React.PointerEvent<HTMLDivElement>);
    const end = () => {
      if (drag.current) dragHandlers.current.end();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [dragKey]);

  function onResizeStart(e: React.PointerEvent<HTMLSpanElement>, d: Draft) {
    e.stopPropagation();
    const el = els.current.get(d.key);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const GAP = 12;
    e.currentTarget.setPointerCapture(e.pointerId);
    resize.current = { key: d.key, x: e.clientX, y: e.clientY, cols: d.view.cols, rows: d.view.rows, stepX: (r.width + GAP) / d.view.cols, stepY: (r.height + GAP) / d.view.rows };
    setResizeKey(d.key);
  }
  function onResizeMove(e: React.PointerEvent<HTMLSpanElement>) {
    const z = resize.current;
    if (!z) return;
    setSize(z.key, z.cols + Math.round((e.clientX - z.x) / z.stepX), z.rows + Math.round((e.clientY - z.y) / z.stepY));
  }
  function onResizeEnd() {
    resize.current = null;
    setResizeKey(null);
  }
  /** Teclado: flechas mueven; Mayús + flechas cambian el tamaño. */
  function onTileKey(e: React.KeyboardEvent<HTMLDivElement>, i: number, d: Draft) {
    if (e.target !== e.currentTarget) return;
    const k = e.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(k)) return;
    e.preventDefault();
    if (e.shiftKey && d.view.kind !== "header") {
      setSize(d.key, d.view.cols + (k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0), d.view.rows + (k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0));
    } else {
      move(i, k === "ArrowLeft" || k === "ArrowUp" ? -1 : 1);
      requestAnimationFrame(() => els.current.get(d.key)?.focus());
    }
  }

  return (
    <section
      aria-label="Space"
      onClickCapture={(e) => {
        // Tras mantener presionado, soltar no debe abrir la canción ni pulsar un botón
        if (swallowClick.current) {
          e.preventDefault();
          e.stopPropagation();
          swallowClick.current = false;
        }
      }}
    >
      {isMe && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {!editing ? (
            <>
              <button type="button" onClick={() => setAdding(true)} className={`${PILL} glass hover:bg-white/15`}>
                <PlusIcon className="size-4" /> Agregar
              </button>
              {space.tiles.length > 0 && (
                <>
                  <button type="button" onClick={startEditing} className={`${PILL} glass hover:bg-white/15`}>
                    <SlidersHorizontalIcon className="size-4" /> Editar
                  </button>
                  <span className="text-sm text-white/55">o mantén presionada una ficha para moverla</span>
                </>
              )}
            </>
          ) : (
            <>
              <button type="button" disabled={saving} onClick={() => void save(drafts)} className={`${PILL} bg-white text-black`}>
                {saving ? "Guardando…" : "Guardar cambios"}
              </button>
              <button type="button" onClick={() => setEditing(false)} className={`${PILL} bg-white/10 hover:bg-white/15`}>
                Cancelar
              </button>
              <span className="text-sm text-white/55">Arrastra las fichas para moverlas, estira la esquina para cambiar su tamaño y usa el lápiz para cambiar su texto.</span>
            </>
          )}
        </div>
      )}

      {tiles.length === 0 ? (
        <div className="aurora grid place-items-center rounded-[28px] px-6 py-16 text-center ring-1 ring-white/10">
          <p className="max-w-sm text-white/70">
            {isMe ? "Tu Space está vacío. Agrega canciones, discos, fotos, vídeos y notas para que quien te visite sepa cómo suenas." : "Todavía no ha armado su Space."}
          </p>
        </div>
      ) : (
        <SpaceGrid
          items={tiles}
          tileOf={(d) => d.view}
          render={(d, i) => {
            if (!editing) {
              const holdProps = isMe
                ? {
                    onPointerDown: (e: React.PointerEvent) => onHoldStart(e, i),
                    onPointerMove: onHoldMove,
                    onPointerUp: cancelHold,
                    onPointerCancel: cancelHold,
                    onPointerLeave: cancelHold,
                    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
                  }
                : {};
              const pressed = holding === i ? "scale-[0.97] transition-transform duration-300" : "transition-transform duration-200";
              return d.view.kind === "header" ? (
                <div key={d.key} {...holdProps} className={`${isMe ? "select-none [-webkit-touch-callout:none] [&_a]:[-webkit-user-drag:none] [&_img]:[-webkit-user-drag:none]" : ""} ${pressed}`}>
                  <SpaceHeader text={d.view.text} font={d.view.font} />
                </div>
              ) : (
                <div key={d.key} {...holdProps} className={`${spanClass(d.view)} ${isMe ? "select-none [-webkit-touch-callout:none] [&_a]:[-webkit-user-drag:none] [&_img]:[-webkit-user-drag:none]" : ""} ${pressed}`}>
                  <SpaceTileView tile={d.view} />
                </div>
              );
            }
            const dragging = dragKey === d.key;
            const resizing = resizeKey === d.key;
            return (
              <div
                key={d.key}
                ref={(el) => {
                  if (el) els.current.set(d.key, el);
                  else els.current.delete(d.key);
                }}
                tabIndex={0}
                role="group"
                aria-roledescription="ficha movible"
                aria-label={`${d.view.kind === "header" ? "Encabezado" : "Ficha"} ${i + 1} de ${tiles.length}. Arrástrala para moverla${d.view.kind === "header" ? "" : " y estira la esquina para cambiar su tamaño"}. Con el teclado: flechas para mover${d.view.kind === "header" ? "" : ", Mayús + flechas para el tamaño"}.`}
                onPointerDown={(e) => onDragStart(e, d.key)}
                onPointerMove={onDragMove}
                onPointerUp={onDragEnd}
                onPointerCancel={onDragCancel}
                onKeyDown={(e) => onTileKey(e, i, d)}
                style={{ transition: "scale 300ms cubic-bezier(0.22,1,0.36,1), box-shadow 300ms cubic-bezier(0.22,1,0.36,1), transform 420ms cubic-bezier(0.34,1.56,0.64,1)" }}
                className={`relative touch-none select-none rounded-[22px] outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${d.view.kind === "header" ? "" : spanClass(d.view)} ${
                  dragging
                    ? "space-drop z-30 cursor-grabbing scale-[1.04] shadow-[0_34px_80px_-24px_rgb(0_0_0/0.95)]"
                    : liftedKey === d.key
                      ? "z-20 cursor-grab scale-[1.04] shadow-[0_34px_80px_-24px_rgb(0_0_0/0.95)] ring-2 ring-white"
                      : "cursor-grab"
                }`}
              >
                {heldKey === d.key ? (
                  // El mismo contenido que en la vista normal: React conserva los nodos
                  d.view.kind === "header" ? <SpaceHeader text={d.view.text} font={d.view.font} /> : <SpaceTileView tile={d.view} />
                ) : (
                  <div className={`pointer-events-none h-full ${dragging ? "opacity-95" : "opacity-90"}`}>
                    {d.view.kind === "header" ? <SpaceHeader text={d.view.text} font={d.view.font} /> : <SpaceTileView tile={d.view} interactive={false} />}
                  </div>
                )}
                {/* Brillo de superficie de agua mientras se arrastra (siempre ocupa su sitio: no se remontan los hermanos) */}
                {dragging ? <span aria-hidden className="space-drop-sheen pointer-events-none absolute inset-0 z-10" /> : null}
                <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1 rounded-full p-1 glass-strong">
                  {TEXT_LIMIT[d.view.kind] !== undefined && (
                    <button type="button" aria-label={d.view.kind === "header" ? "Editar el encabezado" : "Editar el texto"} onClick={() => setEditingText(i)} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                      <PencilIcon className="size-4" />
                    </button>
                  )}
                  {d.view.kind !== "header" && (
                    <button type="button" aria-label="Ajustar tamaño y color" onClick={() => setAdjusting(i)} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                      <SlidersHorizontalIcon className="size-4" />
                    </button>
                  )}
                  <button type="button" aria-label="Quitar" onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-full text-red-300 hover:bg-white/15">
                    <Trash2Icon className="size-4" />
                  </button>
                </div>
                {d.view.kind !== "header" && (
                  <span
                    data-resize
                    aria-hidden
                    title="Arrastra para cambiar el tamaño"
                    onPointerDown={(e) => onResizeStart(e, d)}
                    onPointerMove={onResizeMove}
                    onPointerUp={onResizeEnd}
                    onPointerCancel={onResizeEnd}
                    className="absolute bottom-1.5 right-1.5 z-10 grid size-9 cursor-nwse-resize touch-none place-items-center rounded-full bg-black/45 backdrop-blur-sm"
                  >
                    <span className="block size-3.5 rounded-br-[5px] border-b-2 border-r-2 border-white" />
                  </span>
                )}
                {resizing && (
                  <span className="pointer-events-none absolute bottom-12 right-2 rounded-full bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-black">
                    {d.view.cols} × {d.view.rows}
                  </span>
                )}
              </div>
            );
          }}
        />
      )}

      {isMe && <AddTile open={adding} onClose={() => setAdding(false)} onAdd={(d) => void save([...space.tiles.map(toDraft), d])} />}
      <EditText
        key={editingText ?? -1}
        draft={editingText === null ? null : (drafts[editingText] ?? null)}
        onClose={() => setEditingText(null)}
        onSave={(text) => {
          setDrafts((ds) =>
            ds.map((x, j) => {
              if (j !== editingText) return x;
              const value = text || null;
              return { ...x, view: { ...x.view, text: value }, input: { ...x.input, text: x.view.kind === "header" || x.view.kind === "note" ? text : value } as SpaceTileInput };
            }),
          );
          setEditingText(null);
        }}
      />
      <AdjustTile
        draft={adjusting === null ? null : (drafts[adjusting] ?? null)}
        onClose={() => setAdjusting(null)}
        onChange={(d) => setDrafts((ds) => ds.map((x, j) => (j === adjusting ? d : x)))}
      />
    </section>
  );
}
