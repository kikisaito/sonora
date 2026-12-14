"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImageIcon, Loader2Icon, PauseIcon, PlayIcon, SearchIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { PostStyle, PostView, TrackSearchResult } from "@/lib/types";
import { useMe, usePlayerMode } from "@/lib/hooks";
import { PostCard } from "@/components/post/post-card";
import { DEFAULT_STYLE, PostStylePicker } from "@/components/post/post-style";
import { EmbedPlayer } from "@/components/post/embed-player";
import { audiencePayload, VisibilityPicker, type Audience } from "@/components/post/visibility-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Publicar: buscar la canción en el proveedor, añadir foto, texto y visibilidad. */
export default function PublishPage() {
  return (
    <Suspense>
      <PublishForm />
    </Suspense>
  );
}

function PublishForm() {
  const router = useRouter();
  const qc = useQueryClient();
  // Desde la búsqueda se llega con ?q=<canción artista> para elegirla directamente
  const [q, setQ] = useState(useSearchParams().get("q") ?? "");
  const [results, setResults] = useState<TrackSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [track, setTrack] = useState<TrackSearchResult | null>(null);
  // Segundo de la vista previa de 30 s en el que empezará a sonar el post
  const [startSec, setStartSec] = useState(0);
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [style, setStyle] = useState<PostStyle>(DEFAULT_STYLE);
  const me = useMe().data;
  // Una sola URL temporal por foto, liberada al cambiarla (antes se creaba una en cada render)
  const imageUrl = useMemo(() => (image ? URL.createObjectURL(image) : null), [image]);
  useEffect(() => () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);
  const [audience, setAudience] = useState<Audience>({ visibility: "public" });
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const mode = usePlayerMode();

  const query = q.trim();
  useEffect(() => {
    if (query.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setSearching(true);
      api<{ results: TrackSearchResult[] }>(`/api/catalog/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
        .then((r) => setResults(r.results))
        .catch((e) => errorMessage(e) && toast.error(errorMessage(e)))
        .finally(() => setSearching(false));
    }, 400);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);
  const shownResults = query.length >= 2 ? results : [];

  function preview(r: TrackSearchResult) {
    const a = audio.current;
    if (!a || !r.previewUrl) return;
    if (previewing === r.providerTrackId) {
      a.pause();
      setPreviewing(null);
      return;
    }
    a.src = r.previewUrl;
    void a.play();
    setPreviewing(r.providerTrackId);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!track) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("data", JSON.stringify({ provider: track.provider, providerTrackId: track.providerTrackId, description: description || null, style, previewStartSec: startSec, ...audiencePayload(audience) }));
      if (image) form.set("image", image);
      const post = await api<PostView>("/api/posts", { method: "POST", form });
      audio.current?.pause();
      await qc.invalidateQueries({ queryKey: ["feed"] });
      toast.success("¡Publicado!");
      router.push(`/p/${post.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // Vista previa: la tarjeta tal como se verá en el muro
  const previewPost: PostView | null = track
    ? {
        id: "preview",
        author: { id: me?.id ?? "me", username: me?.username ?? "tu", displayName: me?.displayName ?? "Tú", avatarUrl: me?.avatarUrl ?? null, isPrivate: false },
        song: { id: "preview", title: track.title, albumTitle: track.albumTitle, coverUrl: track.coverUrl, artists: track.artistNames.map((name, i) => ({ id: `a${i}`, name })), genres: [] },
        source: null,
        imageUrl: imageUrl ?? track.coverUrl,
        description: description.trim() || null,
        style,
        mentions: [],
        hashtags: [],
        previewStartSec: startSec,
        stats: { likes: 0, plays: 0, saves: null, comments: 0 },
        viewer: { liked: false, saved: false, isAuthor: false },
        audience: null,
        createdAt: new Date().toISOString(),
        editedAt: null,
      }
    : null;

  return (
    <form onSubmit={(e) => void submit(e)} className={`mx-auto space-y-6 ${track ? "max-w-5xl" : "max-w-2xl"}`}>
      <audio ref={audio} onEnded={() => setPreviewing(null)} />
      <h1 className="font-display text-5xl tracking-tight">Compartir una canción</h1>

      {!track ? (
        <div className="space-y-3">
          <Label htmlFor="song-search">Busca la canción</Label>
          <div className="relative">
            <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="song-search" autoFocus placeholder="Título o artista" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
            {searching && <Loader2Icon className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          </div>
          <ul className="divide-y overflow-hidden rounded-[22px] border">
            {shownResults.map((r) => (
              <li key={`${r.provider}:${r.providerTrackId}`} className="flex items-center gap-3 p-3">
                {r.coverUrl ? <img src={r.coverUrl} alt="" className="size-12 rounded-md object-cover" /> : <div className="size-12 rounded-md bg-muted" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.title}</div>
                  <div className="truncate text-sm text-muted-foreground">{r.artistNames.join(", ")}</div>
                </div>
                {r.previewUrl && (
                  <Button type="button" size="icon" variant="ghost" onClick={() => preview(r)} aria-label="Escuchar la preview">
                    {previewing === r.providerTrackId ? <PauseIcon /> : <PlayIcon />}
                  </Button>
                )}
                <Button type="button" size="sm" onClick={() => setTrack(r)}>
                  Elegir
                </Button>
              </li>
            ))}
            {!shownResults.length && query.length >= 2 && !searching && <li className="p-6 text-center text-sm text-muted-foreground">Sin resultados</li>}
          </ul>
          <p className="text-xs text-muted-foreground">
            {mode === "embed" ? "Al elegir una canción podrás escucharla con el reproductor de Deezer o Apple Music." : "Previews de 30 s de Deezer e iTunes."} No se suben archivos de audio.
          </p>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-[22px] border p-3">
          {track.coverUrl && <img src={track.coverUrl} alt="" className="size-14 rounded-md object-cover" />}
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{track.title}</div>
            <div className="truncate text-sm text-muted-foreground">{track.artistNames.join(", ")}</div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              setTrack(null);
              setStartSec(0);
            }}
            aria-label="Cambiar de canción"
          >
            <XIcon />
          </Button>
        </div>
      )}
      {track && mode === "preview" && track.previewUrl && (
        <div className="space-y-2 rounded-[22px] bg-white/[0.04] p-4">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="inicio" className="text-sm font-semibold">
              Empieza en 0:{String(startSec).padStart(2, "0")}
            </label>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                const a = audio.current;
                if (!a || !track.previewUrl) return;
                a.src = `${track.previewUrl}#t=${startSec}`;
                void a.play();
                setPreviewing(track.providerTrackId);
              }}
            >
              Escuchar desde aquí
            </Button>
          </div>
          <input id="inicio" type="range" min={0} max={25} step={1} value={startSec} onChange={(e) => setStartSec(Number(e.target.value))} className="w-full accent-white" />
          <p className="text-xs text-white/65">
            Deezer e iTunes solo dan un fragmento de 30 segundos de cada canción. Elige desde qué momento de ese fragmento empieza a sonar tu publicación.
          </p>
        </div>
      )}
      {track && mode === "embed" && track.embedUrl && (
        <div className="overflow-hidden rounded-xl">
          <EmbedPlayer url={track.embedUrl} title={track.title} compact />
        </div>
      )}

      {track && previewPost && (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <div className="space-y-1.5">
            <Label htmlFor="description">Un dato, una historia, por qué te gusta</Label>
            <Textarea id="description" maxLength={280} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Puedes usar #hashtags y @menciones" />
            <div className="text-right text-xs text-muted-foreground">{description.length}/280</div>
          </div>

          <div className="space-y-1.5">
            <Label>Foto (opcional)</Label>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-3 hover:bg-accent">
              {imageUrl?.startsWith("blob:") ? <img src={imageUrl} alt="" className="size-16 rounded-md object-cover" /> : <ImageIcon className="size-8 text-muted-foreground" />}
              <span className="text-sm text-muted-foreground">{image ? image.name : "Foto o GIF. Si no eliges ninguna, se usa la portada del álbum"}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
            </label>
          </div>

          <div className="space-y-3 rounded-[22px] bg-white/[0.03] p-4 ring-1 ring-white/10">
            <h2 className="font-display text-2xl">Dale tu estilo</h2>
            <PostStylePicker value={style} onChange={setStyle} />
          </div>

          <div className="space-y-1.5">
            <Label>¿Quién puede verla?</Label>
            <VisibilityPicker value={audience} onChange={setAudience} />
          </div>

          <Button type="submit" size="lg" className="w-full rounded-full" disabled={busy}>
            {busy ? "Publicando…" : "Publicar"}
          </Button>
        </div>
        <aside className="order-first space-y-2 lg:sticky lg:top-24 lg:order-none" aria-label="Vista previa">
          <p className="text-sm text-white/55">Así se verá en el muro</p>
          <PostCard post={previewPost} preview />
        </aside>
        </div>
      )}
    </form>
  );
}
