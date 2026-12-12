"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { Loader2Icon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { PostView } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";
import { PostCard } from "./post-card";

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
export function PostFeed({ url, queryKey, empty }: { url: string; queryKey: unknown[]; empty: React.ReactNode }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const q = useInfiniteQuery({
    queryKey,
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

  if (q.isPending) {
    return (
      <div className="columns-[240px] gap-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="mb-4 rounded-2xl" style={{ height: 220 + ((i * 53) % 140) }} />
        ))}
      </div>
    );
  }
  if (q.isError) return <p className="py-16 text-center text-muted-foreground">{errorMessage(q.error)}</p>;
  if (!posts.length) return <div className="py-16 text-center text-muted-foreground">{empty}</div>;

  return (
    <>
      <div className="columns-[240px] gap-4">
        {posts.map((p) => (
          <PostCard key={p.id} post={p} queue={posts} />
        ))}
      </div>
      <div ref={sentinel} className="flex justify-center py-8 text-muted-foreground">
        {q.isFetchingNextPage && <Loader2Icon className="animate-spin" />}
      </div>
    </>
  );
}
