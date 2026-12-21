"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { LayoutGridIcon, ListIcon, Loader2Icon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useGenres, usePlayerMode } from "@/lib/hooks";
import type { DiscoverTrack, FeedPage, PostView } from "@/lib/types";
import { usePlayer } from "@/stores/player";
import { ExploreCanvas, type ExploreItem } from "@/components/explore/explore-canvas";
import { PostSheet } from "@/components/explore/post-sheet";
import { CatalogSheet } from "@/components/explore/catalog-sheet";
import { SearchSuggest } from "@/components/app/search-suggest";
import { PostCard } from "@/components/post/post-card";
import { cover } from "@/lib/cover";
import { colorFromParam } from "@/lib/explore-button";
import { ExploreFilter } from "@/components/explore/explore-filter";

/** Cuántos posts distintos se cargan para tejer el lienzo. */
const TARGET = 150;
/** Con menos publicaciones que esto (y sin filtro de género) se rellena con éxitos del proveedor. */
const FILL_BELOW = 60;

/** Vista elegida (lienzo o lista), en la sesión. */
const VISTA = "sonora:explorar:vista";
const VISTA_EVENT = "sonora:explorar:vista";
function readVista(): "lienzo" | "lista" {
  try {
    return window.sessionStorage.getItem(VISTA) === "lista" ? "lista" : "lienzo";
  } catch {
    return "lienzo";
  }
}
function subscribeVista(cb: () => void) {
  window.addEventListener(VISTA_EVENT, cb);
  return () => window.removeEventListener(VISTA_EVENT, cb);
}

function Explore() {
  const params = useSearchParams();
  const router = useRouter();
  const genre = params.get("genero");
  const color = colorFromParam(params.get("color"));
  const colorHex = color ? color.hex.slice(1) : null;
  /** Clave del lienzo guardado: cada combinación de filtros tiene el suyo. */
  const view = `${genre ?? "todo"}:${color?.key ?? "todos"}`;
  const genres = useGenres();
  const mode = usePlayerMode();
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const play = usePlayer((s) => s.play);
  const [open, setOpen] = useState<ExploreItem | null>(null);
  const [sound, setSound] = useState(false);
  const vista = useSyncExternalStore(subscribeVista, readVista, () => "lienzo" as const);
  const setVista = (v: "lienzo" | "lista") => {
    try {
      window.sessionStorage.setItem(VISTA, v);
    } catch {
      // sin almacenamiento: dura hasta recargar
    }
    window.dispatchEvent(new Event(VISTA_EVENT));
  };

  const feed = useInfiniteQuery({
    queryKey: ["explore-canvas", genre, colorHex],
    // No se reordena al volver a la pestaña; y al volver a Explorar se reutiliza
    // un rato, para que el lienzo guardado (posición y reparto) siga cuadrando
    refetchOnWindowFocus: false,
    staleTime: 5 * 60_000,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const u = new URLSearchParams({ limit: "50" });
      if (genre) u.set("genre", genre);
      if (colorHex) u.set("color", colorHex);
      if (pageParam) u.set("cursor", pageParam);
      return api<FeedPage>(`/api/feed/explore?${u}`, { signal });
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const posts = useMemo(() => {
    const seen = new Set<string>();
    return (feed.data?.pages.flatMap((p) => p.items) ?? []).filter((p) => !seen.has(p.id) && seen.add(p.id));
  }, [feed.data]);

  // Seguir cargando hasta tener material suficiente para el lienzo
  useEffect(() => {
    if (feed.hasNextPage && !feed.isFetchingNextPage && posts.length < TARGET) void feed.fetchNextPage();
  }, [feed, posts.length]);

  // Pocas publicaciones (y sin filtro): se rellena con éxitos del proveedor
  const settled = feed.isSuccess && !feed.hasNextPage;
  const fill = useQuery({
    queryKey: ["explore-discover"],
    queryFn: () => api<{ tracks: DiscoverTrack[] }>("/api/catalog/discover"),
    enabled: settled && !genre && !color && posts.length < FILL_BELOW,
    staleTime: 30 * 60_000,
  });
  const items = useMemo<ExploreItem[]>(() => {
    const own: ExploreItem[] = posts.map((post) => ({ kind: "post", post }));
    if (genre || color || posts.length >= FILL_BELOW) return own;
    // Las canciones que ya están publicadas no se repiten como éxito
    const titles = new Set(posts.map((p) => p.song.title.toLowerCase()));
    const extra: ExploreItem[] = (fill.data?.tracks ?? []).filter((t) => !titles.has(t.title.toLowerCase())).slice(0, FILL_BELOW - posts.length).map((track) => ({ kind: "track", track }));
    return [...own, ...extra];
  }, [posts, fill.data, genre, color]);

  // Modo sonido: suena la publicación que queda en el centro al dejar de moverse
  const onSettle = useCallback(
    (it: ExploreItem) => {
      if (it.kind !== "post") return;
      if (sound && !open && usePlayer.getState().current?.id !== it.post.id) void play(it.post, posts);
    },
    [sound, open, play, posts],
  );

  function toggleSound() {
    const next = !sound;
    setSound(next);
    if (!next) usePlayer.getState().audio?.pause();
  }

  // Lo último que se pidió: dos toques seguidos (un color y enseguida un género)
  // no se pisan aunque la URL todavía no haya cambiado
  const want = useRef({ genero: genre, color: color?.key ?? null });
  useEffect(() => {
    want.current = { genero: genre, color: color?.key ?? null };
  }, [genre, color?.key]);
  const go = (patch: Partial<{ genero: string | null; color: string | null }>) => {
    const next = { ...want.current, ...patch };
    want.current = next;
    const u = new URLSearchParams();
    if (next.genero) u.set("genero", next.genero);
    if (next.color) u.set("color", next.color);
    const qs = u.toString();
    router.replace(qs ? `/explorar?${qs}` : "/explorar", { scroll: false });
  };

  return (
    <div className="fixed inset-x-0 bottom-0 top-[61px] z-10">
      {feed.isPending ? (
        <div role="status" className="flex h-full flex-col items-center justify-center gap-3 text-white/65">
          <Loader2Icon className="size-6 animate-spin" />
          <span className="text-sm">Cargando portadas…</span>
        </div>
      ) : feed.isError && items.length === 0 ? (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-white/70">
          <p>No se pudo cargar Explorar. {errorMessage(feed.error)}</p>
          <button type="button" onClick={() => void feed.refetch()} className="inline-flex h-11 items-center rounded-full bg-white/10 px-5 text-sm font-semibold hover:bg-white/15">
            Reintentar
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="grid h-full place-items-center p-6 text-center text-white/70">
          {color ? "Todavía no hay portadas de ese color con estos filtros. Prueba con otro." : genre ? "Todavía no hay publicaciones de este género. Prueba con otro." : "Todavía no hay nada que explorar. Comparte la primera canción."}
        </div>
      ) : vista === "lista" ? (
        <ListView posts={posts} tracks={items.flatMap((i) => (i.kind === "track" ? [i.track] : []))} onOpenTrack={(track) => setOpen({ kind: "track", track })} />
      ) : (
        <ExploreCanvas
          key={view}
          items={items}
          activeKey={sound ? (current?.id ?? null) : null}
          playing={playing}
          storageKey={`sonora:explorar:${view}`}
          onOpen={setOpen}
          onSettle={sound && mode === "preview" ? onSettle : undefined}
        />
      )}

      {/* Filtros: un botón pequeño que flota (se arrastra) y abre género y color */}
      <ExploreFilter
        genres={genres.data ?? []}
        genre={genre}
        color={color}
        onGenre={(g) => go({ genero: g })}
        onColor={(c) => go({ color: c })}
        onClear={() => go({ genero: null, color: null })}
      />

      {/* Barra flotante: buscar, vista y modo sonido. Sube cuando aparece el reproductor */}
      <div data-player={current ? "" : undefined} className="explore-bar absolute inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-3 md:bottom-6">
        <div className="flex w-full max-w-2xl items-center gap-2 rounded-full p-1.5 glass-strong">
          <SearchSuggest
            enabled
            above
            className="relative min-w-0 flex-1"
            inputClassName="h-11 w-full rounded-full bg-white/[0.07] pl-10 pr-9 text-[15px] outline-none placeholder:text-white/55 focus-visible:ring-2 focus-visible:ring-white/50"
            placeholder="Busca canciones, artistas o personas"
          />
          <button
            type="button"
            onClick={() => setVista(vista === "lista" ? "lienzo" : "lista")}
            aria-label={vista === "lista" ? "Ver como lienzo" : "Ver como lista"}
            title={vista === "lista" ? "Ver como lienzo" : "Ver como lista"}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-white/[0.07] hover:bg-white/15"
          >
            {vista === "lista" ? <LayoutGridIcon className="size-4" /> : <ListIcon className="size-4" />}
          </button>
          {mode === "preview" && vista === "lienzo" && (
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={sound}
              className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold ${sound ? "bg-white text-black" : "bg-white/[0.07] hover:bg-white/15"}`}
            >
              {sound ? <Volume2Icon className="size-4" /> : <VolumeXIcon className="size-4" />}
              <span className="hidden sm:inline">{sound ? "Sonido activado" : "Explorar con sonido"}</span>
            </button>
          )}
        </div>
      </div>

      {open?.kind === "post" && <PostSheet post={open.post} onClose={() => setOpen(null)} />}
      {open?.kind === "track" && <CatalogSheet track={open.track} onClose={() => setOpen(null)} />}
    </div>
  );
}

/**
 * Vista de lista (accesible): las mismas publicaciones como tarjetas normales,
 * que se recorren con el teclado y los lectores de pantalla, y los éxitos del
 * proveedor como botones.
 */
function ListView({ posts, tracks, onOpenTrack }: { posts: PostView[]; tracks: DiscoverTrack[]; onOpenTrack: (t: DiscoverTrack) => void }) {
  return (
    <div className="h-full overflow-y-auto px-4 pb-56 pt-20">
      <div className="mx-auto max-w-6xl">
        <h1 className="sr-only">Explorar en lista</h1>
        <div className="feed-columns columns-[250px] gap-5">
          {posts.map((p, i) => (
            <PostCard key={p.id} post={p} queue={posts} priority={i < 2} appear={Math.min(i % 12, 8) * 45} />
          ))}
        </div>
        {tracks.length > 0 && (
          <section aria-labelledby="exitos" className="mt-10">
            <h2 id="exitos" className="mb-4 font-display text-3xl">
              Éxitos en Deezer
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {tracks.map((t) => (
                <li key={t.providerTrackId}>
                  <button type="button" onClick={() => onOpenTrack(t)} className="card-lift w-full overflow-hidden rounded-[22px] text-left ring-1 ring-white/10">
                    {t.coverUrl ? <img src={cover(t.coverUrl, 500)} alt="" loading="lazy" className="aspect-square w-full object-cover" /> : <div className="aurora aspect-square" />}
                    <span className="block px-3 py-2.5">
                      <span className="block truncate text-sm font-semibold">{t.title}</span>
                      <span className="block truncate text-xs text-white/65">{t.artistNames.join(", ")}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense>
      <Explore />
    </Suspense>
  );
}
