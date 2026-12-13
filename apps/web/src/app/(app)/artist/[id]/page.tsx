"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import type { ArtistInfo } from "@/lib/types";
import { PostFeed } from "@/components/post/post-feed";
import { UserAvatar } from "@/components/app/user-avatar";

function ArtistPageContent() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["artist", id], queryFn: () => api<{ artist: ArtistInfo }>(`/api/artists/${id}?limit=1`) });
  if (q.isError) return <p className="py-16 text-center text-muted-foreground">{errorMessage(q.error)}</p>;
  const a = q.data?.artist;
  return (
    <div>
      {a && (
        <header className="mb-8 flex items-center gap-5">
          <UserAvatar name={a.name} url={a.imageUrl} size={112} />
          <div>
            <p className="text-sm text-muted-foreground">Artista</p>
            <h1 className="font-display text-5xl leading-[0.95] tracking-tight">{a.name}</h1>
            <p className="text-sm text-muted-foreground">{a.publicPostCount} publicaciones</p>
          </div>
        </header>
      )}
      <PostFeed url={`/api/artists/${id}/posts`} queryKey={["artist-posts", id]} empty="Todavía no hay publicaciones de este artista." />
    </div>
  );
}

/** Lee los parámetros de la URL: con Cache Components va dentro de <Suspense>. */
export default function ArtistPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <ArtistPageContent />
    </Suspense>
  );
}
