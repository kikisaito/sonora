"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Loader2Icon, SearchIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { api } from "@/lib/api";
import { useGenres, usePlayerMode } from "@/lib/hooks";
import type { FeedPage, PostView } from "@/lib/types";
import { usePlayer } from "@/stores/player";
import { ExploreCanvas } from "@/components/explore/explore-canvas";
import { PostSheet } from "@/components/explore/post-sheet";

/** Cuántos posts distintos se cargan para tejer el lienzo. */
const TARGET = 150;

function Explore() {
  const params = useSearchParams();
  const router = useRouter();
  const genre = params.get("genero");
  const genres = useGenres();
  const mode = usePlayerMode();
  const { current, play } = usePlayer();
  const [open, setOpen] = useState<PostView | null>(null);
  const [sound, setSound] = useState(false);
  const [q, setQ] = useState("");

  const feed = useInfiniteQuery({
    queryKey: ["explore-canvas", genre],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const u = new URLSearchParams({ limit: "50" });
      if (genre) u.set("genre", genre);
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

  // Modo sonido: suena lo que queda en el centro al dejar de moverse
  const onSettle = useCallback(
    (p: PostView) => {
      if (sound && !open && usePlayer.getState().current?.id !== p.id) void play(p, posts);
    },
    [sound, open, play, posts],
  );

  function toggleSound() {
    const next = !sound;
    setSound(next);
    if (!next) usePlayer.getState().audio?.pause();
  }

  return (
    <div className="fixed inset-x-0 bottom-0 top-[61px] z-10">
      {feed.isPending ? (
        <div className="grid h-full place-items-center text-white/60">
          <Loader2Icon className="size-6 animate-spin" />
        </div>
      ) : posts.length === 0 ? (
        <div className="grid h-full place-items-center p-6 text-center text-white/70">
          {genre ? "Todavía no hay publicaciones de este género. Prueba con otro." : "Todavía no hay nada que explorar. Comparte la primera canción."}
        </div>
      ) : (
        <ExploreCanvas posts={posts} activeId={sound ? (current?.id ?? null) : null} onOpen={setOpen} onSettle={sound && mode === "preview" ? onSettle : undefined} />
      )}

      {/* Barra flotante: buscar, género y modo sonido */}
      <div className="absolute inset-x-0 bottom-24 z-20 flex justify-center px-3 sm:bottom-28">
        <div className="flex w-full max-w-2xl items-center gap-2 rounded-full p-1.5 glass-strong">
          <form
            role="search"
            className="relative min-w-0 flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim().length >= 2) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <SearchIcon className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/60" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Busca canciones, artistas o personas"
              aria-label="Buscar"
              className="h-11 w-full rounded-full bg-white/[0.07] pl-10 pr-4 text-[15px] outline-none placeholder:text-white/45 focus-visible:ring-2 focus-visible:ring-white/50"
            />
          </form>
          <select
            aria-label="Género"
            value={genre ?? ""}
            onChange={(e) => router.replace(e.target.value ? `/explorar?genero=${e.target.value}` : "/explorar")}
            className="h-11 max-w-24 rounded-full sm:max-w-36 bg-white/[0.07] px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-white/50 [&>option]:bg-neutral-900"
          >
            <option value="">Todo</option>
            {genres.data?.map((g) => (
              <option key={g.id} value={g.slug}>
                {g.name}
              </option>
            ))}
          </select>
          {mode === "preview" && (
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={sound}
              className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${sound ? "bg-white text-black" : "bg-white/[0.07] hover:bg-white/15"}`}
            >
              {sound ? <Volume2Icon className="size-4" /> : <VolumeXIcon className="size-4" />}
              <span className="hidden sm:inline">{sound ? "Sonido activado" : "Explorar con sonido"}</span>
            </button>
          )}
        </div>
      </div>

      {open && <PostSheet post={open} onClose={() => setOpen(null)} />}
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
