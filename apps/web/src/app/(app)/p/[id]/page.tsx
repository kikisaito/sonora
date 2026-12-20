"use client";

import { fullDate, postTime } from "@/lib/time";
import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import type { Page, PostView, UserCard } from "@/lib/types";
import { Comments } from "@/components/post/comments";
import { SongPanel } from "@/components/post/song-panel";
import { PostCard } from "@/components/post/post-card";
import { UserAvatar } from "@/components/app/user-avatar";

function PostPageContent() {
  const { id } = useParams<{ id: string }>();
  const post = useQuery({
    queryKey: ["post", id],
    queryFn: () => api<PostView>(`/api/posts/${id}`),
  });
  const likers = useQuery({
    // Con el id real: la dirección puede traer el enlace corto
    queryKey: ["likers", post.data?.id],
    queryFn: () => api<Page<UserCard>>(`/api/posts/${post.data!.id}/likers`),
    enabled: post.isSuccess,
  });

  if (post.isPending) return <p className="text-muted-foreground">Cargando…</p>;
  if (post.isError)
    return (
      <p className="py-16 text-center text-muted-foreground">
        {errorMessage(post.error)}
      </p>
    );
  const p = post.data;

  return (
    <div className="mx-auto grid grid-cols-1 max-w-5xl gap-8 md:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <div className="max-w-md">
        <PostCard post={p} queue={[p]} embedOpenByDefault priority />
        <p className="text-xs text-muted-foreground">
          Publicado{" "}
          <time dateTime={p.createdAt} title={fullDate(p.createdAt)} suppressHydrationWarning>
            {postTime(p.createdAt)}
          </time>{" "}
          ({new Date(p.createdAt).toLocaleDateString("es", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })})
          {p.editedAt && " (editado)"}.{" "}
          {p.stats.plays === 1
            ? "1 reproducción"
            : `${p.stats.plays} reproducciones`}
          .
        </p>
      </div>
      {/* Columna derecha: la canción, la conversación y, debajo, a quién le gusta */}
      <aside className="min-w-0 space-y-10">
        <SongPanel post={p} />
        <Comments postId={p.id} />
        <div>
          <h2 className="mb-3 font-display text-2xl">Le gusta a</h2>
          <ul className="space-y-2">
            {likers.data?.items.map((u) => (
              <li key={u.id}>
                <Link
                  href={`/@${u.username}`}
                  className="flex items-center gap-2 hover:underline"
                >
                  <UserAvatar
                    name={u.displayName}
                    url={u.avatarUrl}
                    size={28}
                  />
                  <span className="truncate">{u.displayName}</span>
                </Link>
              </li>
            ))}
            {likers.data && !likers.data.items.length && (
              <li className="text-sm text-muted-foreground">Todavía a nadie</li>
            )}
          </ul>
        </div>
      </aside>
    </div>
  );
}

/** Lee los parámetros de la URL: con Cache Components va dentro de <Suspense>. */
export default function PostPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <PostPageContent />
    </Suspense>
  );
}
