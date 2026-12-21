"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { Loader2Icon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { PostView } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";
import { PostCard } from "./post-card";
import { useMe } from "@/lib/hooks";

interface FeedPage {
  items: PostView[];
  nextCursor: string | null;
  sessionId?: string;
}

/**
 * Muro tipo Pinterest con scroll infinito. `url` debe aceptar ?cursor=…
 * Para "Para ti" el servidor devuelve sessionId, que se reenvía en cada
 * página (ranking fijo durante el scroll).
 */
export function PostFeed({
  url,
  queryKey,
  empty,
  wait = false,
  header,
}: {
  url: string;
  queryKey: unknown[];
  empty: React.ReactNode;
  /** Mostrar el esqueleto aunque ya haya datos (lo de arriba aún no se sabe). */
  wait?: boolean;
  /**
   * Lo que va encima del muro (bienvenida, sugerencias). Aparece a la vez que
   * el muro: si aparece antes, empuja el esqueleto hacia abajo (CLS 0,68).
   */
  header?: React.ReactNode;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const me = useMe();
  const q = useInfiniteQuery({
    queryKey,
    // No se reordena al volver a la pestaña (al volver a entrar sí se actualiza)
    refetchOnWindowFocus: false,
    // Los muros exigen sesión: no se piden hasta saber que la hay (sin 401 en la consola)
    enabled: !!me.data?.onboarded,
    initialPageParam: { cursor: null as string | null, session: null as string | null },
    queryFn: ({ pageParam, signal }) => {
      const u = new URL(url, "http://x");
      if (pageParam.cursor) u.searchParams.set("cursor", pageParam.cursor);
      if (pageParam.session) u.searchParams.set("session", pageParam.session);
      return api<FeedPage>(`${u.pathname}${u.search}`, { signal });
    },
    getNextPageParam: (last) => (last.nextCursor ? { cursor: last.nextCursor, session: last.sessionId ?? null } : undefined),
  });

  const posts = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
    }, { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [q]);

  if (q.isPending || wait) {
    return (
      // Claves distintas en el esqueleto y en el muro: React desenvuelve el fragmento
      // de abajo y reutilizaría este <div>; si algo aparece encima a la vez, el
      // navegador lo contaba como un salto del muro (CLS 0,68 en el inicio)
      <div key="esqueleto" aria-busy="true" className="columns-[250px] gap-5">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="mb-5 rounded-[28px]" style={{ height: 220 + ((i * 53) % 140) }} />
        ))}
      </div>
    );
  }
  if (q.isError)
    return (
      <>
        {header}
        <p className="py-16 text-center text-muted-foreground">{errorMessage(q.error)}</p>
      </>
    );
  if (!posts.length)
    return (
      <>
      {header}
      <div className="aurora grid place-items-center rounded-[28px] px-6 py-24 text-center text-muted-foreground ring-1 ring-white/10">
        <p className="max-w-sm rounded-xl bg-background/80 px-4 py-3 backdrop-blur">{empty}</p>
      </div>
      </>
    );

  return (
    <>
      {header}
      <div key="muro" className="feed-columns columns-[250px] gap-5">
        {posts.map((p, i) => (
          // Entrada escalonada (cada página de resultados empieza su propia ola)
          <PostCard key={p.id} post={p} queue={posts} priority={i < 2} appear={Math.min(i % 12, 8) * 45} />
        ))}
      </div>
      <div ref={sentinel} className="flex justify-center py-8 text-muted-foreground">
        {q.isFetchingNextPage && <Loader2Icon className="animate-spin" />}
      </div>
    </>
  );
}
