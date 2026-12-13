"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, ArrowRightIcon, ChevronLeftIcon, DiscIcon, Heading1Icon, Music2Icon, PaletteIcon, PlusIcon, RectangleHorizontalIcon, SlidersHorizontalIcon, SquareIcon, StickyNoteIcon, Trash2Icon, UserRoundIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { ProfileSpace, SpaceTile, SpaceTileInput, TileKind, TileSize, TileTheme, TrackSearchResult } from "@/lib/types";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SpaceTileView } from "./space-tile";
import { TrackPicker } from "./track-picker";

/** Ficha en edición: lo que se ve y lo que se enviará a la API. */
interface Draft {
  key: string;
  view: SpaceTile;
  input: SpaceTileInput;
}

let seq = 0;
const key = () => `n${++seq}`;

/** Convierte una ficha guardada en borrador (las referencias van por id). */
function toDraft(t: SpaceTile): Draft {
  const look = { size: t.size, theme: t.theme };
  const input: SpaceTileInput =
    t.kind === "artist"
      ? { kind: "artist", artistId: t.artist!.id, ...look }
      : t.kind === "song" || t.kind === "album"
        ? { kind: t.kind, songId: t.song!.id, ...look }
        : { kind: t.kind, text: t.text ?? "", ...look };
  return { key: t.id, view: t, input };
}

const KINDS: { kind: TileKind; label: string; hint: string; Icon: typeof Music2Icon }[] = [
  { kind: "song", label: "Canción", hint: "Una canción que te define", Icon: Music2Icon },
  { kind: "album", label: "Álbum", hint: "Un disco que escuchas entero", Icon: DiscIcon },
  { kind: "artist", label: "Artista", hint: "Alguien que no puede faltar", Icon: UserRoundIcon },
  { kind: "header", label: "Encabezado", hint: "Un título para ordenar tu Space", Icon: Heading1Icon },
  { kind: "note", label: "Nota", hint: "Un texto corto, a tu manera", Icon: StickyNoteIcon },
];

const THEMES: { theme: TileTheme; label: string }[] = [
  { theme: "cover", label: "Portada" },
  { theme: "glass", label: "Vidrio" },
  { theme: "light", label: "Blanco" },
  { theme: "dark", label: "Negro" },
];

const PILL = "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors";

/** Panel para agregar una ficha: tipo → contenido → aspecto. */
function AddTile({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (d: Draft) => void }) {
  const [kind, setKind] = useState<TileKind | null>(null);
  const [picked, setPicked] = useState<TrackSearchResult | null>(null);
  const [text, setText] = useState("");
  const [size, setSize] = useState<TileSize>("square");
  const [theme, setTheme] = useState<TileTheme>("cover");

  function reset() {
    setKind(null);
    setPicked(null);
    setText("");
    setSize("square");
    setTheme("cover");
  }

  const music = kind === "song" || kind === "album" || kind === "artist";
  const ready = music ? !!picked : text.trim().length > 0;

  function draft(): Draft | null {
    if (!kind || !ready) return null;
    const look = { size, theme };
    const track = picked ? { provider: picked.provider, providerTrackId: picked.providerTrackId } : undefined;
    const view: SpaceTile = {
      id: key(),
      kind,
      size,
      theme,
      text: music ? null : text.trim(),
      song: picked && kind !== "artist" ? { id: "", title: picked.title, albumTitle: picked.albumTitle, coverUrl: picked.coverUrl, artists: picked.artistNames } : null,
      artist: picked && kind === "artist" ? { id: "", name: picked.artistNames[0] ?? picked.title, imageUrl: picked.coverUrl } : null,
    };
    const input: SpaceTileInput = kind === "artist" ? { kind, track, ...look } : kind === "song" || kind === "album" ? { kind, track, ...look } : { kind, text: text.trim(), ...look };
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
            <button type="button" aria-label="Volver" onClick={() => (picked ? setPicked(null) : reset())} className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/15">
              <ChevronLeftIcon className="size-4" />
            </button>
          )}
          <DialogTitle className="font-display text-2xl">{kind ? `Agregar ${KINDS.find((k) => k.kind === kind)!.label.toLowerCase()}` : "Agregar a tu Space"}</DialogTitle>
        </div>

        {!kind && (
          <ul className="space-y-1.5">
            {KINDS.map((k) => (
              <li key={k.kind}>
                <button type="button" onClick={() => setKind(k.kind)} className="flex w-full items-center gap-4 rounded-2xl bg-white/[0.05] p-3 text-left hover:bg-white/[0.1]">
                  <span className="grid size-11 place-items-center rounded-xl bg-white text-black">
                    <k.Icon className="size-5" />
                  </span>
                  <span>
                    <span className="block font-semibold">{k.label}</span>
                    <span className="block text-sm text-white/60">{k.hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {music && !picked && <TrackPicker onPick={setPicked} placeholder={kind === "artist" ? "Busca una canción de ese artista" : undefined} />}

        {kind && !music && (
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={kind === "header" ? 40 : 140}
            rows={kind === "header" ? 1 : 3}
            placeholder={kind === "header" ? "Por ejemplo: Para correr" : "Escribe algo sobre tu música"}
            className="w-full resize-none rounded-2xl bg-white/[0.07] p-4 text-lg outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-white/50"
          />
        )}

        {preview && (
          <>
            <div className={`grid gap-3 ${size === "wide" ? "grid-cols-2" : "grid-cols-2"}`}>
              <SpaceTileView tile={preview.view} interactive={false} />
            </div>
            {kind !== "header" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Tamaño">
                  {(["square", "wide"] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)} className={`${PILL} ${size === s ? "bg-white text-black" : "bg-white/10 hover:bg-white/15"}`}>
                      {s === "square" ? <SquareIcon className="size-4" /> : <RectangleHorizontalIcon className="size-4" />}
                      {s === "square" ? "Cuadrada" : "Ancha"}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Tema">
                  {THEMES.filter((t) => kind !== "note" || t.theme !== "cover").map((t) => (
                    <button key={t.theme} type="button" aria-pressed={theme === t.theme} onClick={() => setTheme(t.theme)} className={`${PILL} ${theme === t.theme ? "bg-white text-black" : "bg-white/10 hover:bg-white/15"}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onAdd(preview);
                onClose();
                reset();
              }}
              className="h-12 rounded-full bg-white font-semibold text-black transition-transform active:scale-[0.98]"
            >
              Agregar a Space
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Space de un perfil: se ve como cuadrícula; su dueño puede agregar y editar. */
export function SpaceEditor({ username, space, isMe }: { username: string; space: ProfileSpace; isMe: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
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
    setEditing(true);
  }

  function update(i: number, patch: Partial<Pick<SpaceTile, "size" | "theme">>) {
    setDrafts((ds) => ds.map((d, j) => (j === i ? { key: d.key, view: { ...d.view, ...patch }, input: { ...d.input, ...patch } as SpaceTileInput } : d)));
  }
  function move(i: number, dir: -1 | 1) {
    setDrafts((ds) => {
      const j = i + dir;
      if (j < 0 || j >= ds.length) return ds;
      const copy = [...ds];
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      return copy;
    });
  }
  const cycleTheme = (t: TileTheme, kind: TileKind): TileTheme => {
    const order = THEMES.map((x) => x.theme).filter((x) => kind !== "note" || x !== "cover");
    return order[(order.indexOf(t) + 1) % order.length]!;
  };

  return (
    <section aria-label="Space">
      {isMe && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {!editing ? (
            <>
              <button type="button" onClick={() => setAdding(true)} className={`${PILL} glass hover:bg-white/15`}>
                <PlusIcon className="size-4" /> Agregar
              </button>
              {space.tiles.length > 0 && (
                <button type="button" onClick={startEditing} className={`${PILL} glass hover:bg-white/15`}>
                  <SlidersHorizontalIcon className="size-4" /> Editar
                </button>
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
              <span className="text-sm text-white/55">Mueve, cambia el tamaño o el tema, o quita fichas.</span>
            </>
          )}
        </div>
      )}

      {tiles.length === 0 ? (
        <div className="aurora grid place-items-center rounded-[26px] px-6 py-16 text-center ring-1 ring-white/10">
          <p className="max-w-sm text-white/70">
            {isMe ? "Tu Space está vacío. Agrega canciones, discos, artistas y notas para que quien te visite sepa cómo suenas." : "Todavía no ha armado su Space."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tiles.map((d, i) =>
            editing ? (
              <div key={d.key} className={`relative ${d.view.kind === "header" ? "col-span-full" : d.view.size === "wide" ? "col-span-2" : ""}`}>
                <div className="pointer-events-none opacity-90 [&>*]:w-full">
                  <SpaceTileView tile={d.view} interactive={false} />
                </div>
                <div className="absolute right-2 top-2 flex gap-1 rounded-full p-1 glass-strong">
                  <button type="button" aria-label="Mover antes" onClick={() => move(i, -1)} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                    <ArrowLeftIcon className="size-4" />
                  </button>
                  <button type="button" aria-label="Mover después" onClick={() => move(i, 1)} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                    <ArrowRightIcon className="size-4" />
                  </button>
                  {d.view.kind !== "header" && (
                    <>
                      <button type="button" aria-label="Cambiar tamaño" onClick={() => update(i, { size: d.view.size === "wide" ? "square" : "wide" })} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                        {d.view.size === "wide" ? <SquareIcon className="size-4" /> : <RectangleHorizontalIcon className="size-4" />}
                      </button>
                      <button type="button" aria-label="Cambiar tema" onClick={() => update(i, { theme: cycleTheme(d.view.theme, d.view.kind) })} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
                        <PaletteIcon className="size-4" />
                      </button>
                    </>
                  )}
                  <button type="button" aria-label="Quitar" onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-full text-red-300 hover:bg-white/15">
                    <Trash2Icon className="size-4" />
                  </button>
                </div>
              </div>
            ) : (
              <SpaceTileView key={d.key} tile={d.view} />
            ),
          )}
        </div>
      )}

      {isMe && <AddTile open={adding} onClose={() => setAdding(false)} onAdd={(d) => void save([...space.tiles.map(toDraft), d])} />}
    </section>
  );
}
