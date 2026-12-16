"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FilmIcon, ImageIcon, Loader2Icon, PauseIcon, PlayIcon, SearchIcon, SmileIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { GifView, PostStyle, PostView, TrackSearchResult } from "@/lib/types";
import { useGifsEnabled, useMe, usePlayerMode } from "@/lib/hooks";
import { GifPicker } from "@/components/gif/gif-picker";
import { usePlayer } from "@/stores/player";
import { PostCard } from "@/components/post/post-card";
import { DEFAULT_STYLE, PostStylePicker } from "@/components/post/post-style";
import { EmbedPlayer } from "@/components/post/embed-player";
import { LyricsPicker, lyricsOffset } from "@/components/post/lyrics";
import { audiencePayload, VisibilityPicker, type Audience } from "@/components/post/visibility-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MentionTextarea } from "@/components/post/mention-textarea";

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
  // Milisegundo de la canción en el segundo 0 del fragmento (opcional): null = sin letra
  const [lyricsAt, setLyricsAt] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  // Lo que acompaña a la canción: foto, vídeo corto o GIF (como mucho uno)
  const [image, setImage] = useState<File | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [gif, setGif] = useState<GifView | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const gifsEnabled = useGifsEnabled();
  const videoUrl = useMemo(() => (video ? URL.createObjectURL(video) : null), [video]);
  useEffect(() => () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);
  function pickMedia(next: { image?: File | null; video?: File | null; gif?: GifView | null }) {
    setImage(next.image ?? null);
    setVideo(next.video ?? null);
    setGif(next.gif ?? null);
  }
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

  /** Suena la preview de la canción elegida desde el segundo indicado (la línea de inicio). */
  function playFrom(sec: number) {
    const a = audio.current;
    if (!a || !track?.previewUrl) return;
    // Que no suenen dos cosas a la vez
    const player = usePlayer.getState();
    if (player.playing) player.toggle();
    if (a.src.split("#")[0] !== track.previewUrl) a.src = `${track.previewUrl}#t=${sec}`;
    else a.currentTime = sec;
    if (a.paused) void a.play().catch(() => setPreviewing(null));
    setPreviewing(track.providerTrackId);
  }

  function stopPreview() {
    audio.current?.pause();
    setPreviewing(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!track) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set(
        "data",
        JSON.stringify({ provider: track.provider, providerTrackId: track.providerTrackId, description: description || null, style, previewStartSec: startSec, lyricsOffsetMs: lyricsOffset(lyricsAt), gifId: gif?.id ?? null, ...audiencePayload(audience) }),
      );
      if (image) form.set("image", image);
      if (video) form.set("video", video);
      const post = await api<PostView>("/api/posts", { method: "POST", form });
      audio.current?.pause();
      await qc.invalidateQueries({ queryKey: ["feed"] });
      toast.success("¡Publicado!");
      router.push(`/p/${post.shortId}`);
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
        shortId: "preview",
        author: { id: me?.id ?? "me", username: me?.username ?? "tu", displayName: me?.displayName ?? "Tú", avatarUrl: me?.avatarUrl ?? null, isPrivate: false },
        song: { id: "preview", title: track.title, albumTitle: track.albumTitle, coverUrl: track.coverUrl, artists: track.artistNames.map((name, i) => ({ id: `a${i}`, name })), genres: [] },
        source: null,
        imageUrl: imageUrl ?? track.coverUrl,
        videoUrl: videoUrl?.startsWith("blob:") ? videoUrl : null,
        gif: gif ? { id: gif.id, url: gif.url, width: gif.width, height: gif.height } : null,
        description: description.trim() || null,
        style,
        mentions: [],
        hashtags: [],
        previewStartSec: startSec,
        hasLyrics: false,
        lyricsOffsetMs: null,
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
              stopPreview();
              setTrack(null);
              setStartSec(0);
              setLyricsAt(null);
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
            <Button type="button" size="sm" variant="secondary" onClick={() => (previewing === track.providerTrackId ? stopPreview() : playFrom(startSec))}>
              {previewing === track.providerTrackId ? <PauseIcon /> : <PlayIcon />}
              {previewing === track.providerTrackId ? "Pausar" : "Escuchar"}
            </Button>
          </div>
          <input id="inicio" type="range" min={0} max={25} step={1} value={startSec} onChange={(e) => {
              const sec = Number(e.target.value);
              setStartSec(sec);
              // Suena desde ahí mientras mueves la línea, sin pulsar nada más
              playFrom(sec);
            }}
            className="w-full accent-white"
          />
          <p className="text-xs text-white/65">
            Deezer e iTunes solo dan un fragmento de 30 segundos de cada canción. Mueve la línea: la canción suena desde ese punto y así empezará tu publicación.
          </p>
        </div>
      )}
      {track && <LyricsPicker source={{ provider: track.provider, trackId: track.providerTrackId }} value={lyricsAt} onChange={setLyricsAt} loadPreview={mode === "preview" && track.previewUrl ? async () => { stopPreview(); return track.previewUrl; } : undefined} />}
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
            <MentionTextarea id="description" maxLength={280} rows={4} value={description} onChange={setDescription} placeholder="Puedes usar #hashtags y @menciones (a quien te sigue y sigues)" />
            <div className="text-right text-xs text-muted-foreground">{description.length}/280</div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Foto, vídeo o GIF (opcional)</legend>
            <p className="text-xs text-white/65">Elige uno. Si no eliges nada, se usa la portada del álbum.</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-3 hover:bg-accent">
                {imageUrl?.startsWith("blob:") ? <img src={imageUrl} alt="" className="size-12 rounded-md object-cover" /> : <ImageIcon className="size-6 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 truncate text-sm">{image ? image.name : "Foto"}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden onChange={(e) => pickMedia({ image: e.target.files?.[0] ?? null })} />
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-3 hover:bg-accent">
                <FilmIcon className="size-6 shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate text-sm">{video ? video.name : "Vídeo (hasta 60 s)"}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (f && f.size > 20 * 1024 * 1024) {
                      toast.error("El vídeo debe pesar menos de 20 MB");
                      return;
                    }
                    pickMedia({ video: f });
                  }}
                />
              </label>
              {gifsEnabled && (
                <button type="button" onClick={() => setGifOpen(true)} className="flex items-center gap-3 rounded-xl border border-dashed p-3 text-left hover:bg-accent">
                  {gif ? <img src={gif.previewUrl} alt="" className="size-12 rounded-md object-cover" /> : <SmileIcon className="size-6 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 truncate text-sm">{gif ? gif.title || "GIF elegido" : "GIF de GIPHY"}</span>
                </button>
              )}
            </div>
            {(image || video || gif) && (
              <Button type="button" variant="ghost" size="sm" onClick={() => pickMedia({})}>
                <XIcon /> Quitar y usar la portada
              </Button>
            )}
            <GifPicker open={gifOpen} onOpenChange={setGifOpen} onPick={(g) => pickMedia({ gif: g })} />
          </fieldset>

          <div className="space-y-3 rounded-[22px] bg-white/[0.04] p-4 ring-1 ring-white/10">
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
