"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import type { SongInfo } from "@/lib/types";
import { PostFeed } from "@/components/post/post-feed";
import { cover } from "@/lib/cover";

function SongPageContent() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["song", id], queryFn: () => api<{ song: SongInfo }>(`/api/songs/${id}?limit=1`) });
  if (q.isError) return <p className="py-16 text-center text-muted-foreground">{errorMessage(q.error)}</p>;
  const s = q.data?.song;
  return (
    <div>
      {s && (
        <header className="mb-8 flex items-center gap-5">
          {s.coverUrl && <img src={cover(s.coverUrl, 500)} alt="" className="size-32 rounded-2xl object-cover shadow-xl" />}
          <div>
            <p className="text-sm text-muted-foreground">Canción</p>
            <h1 className="font-display text-5xl leading-[0.95] tracking-tight">{s.title}</h1>
            <p className="text-muted-foreground">
              {s.artists.map((a, i) => (
                <span key={a.id}>
                  {i > 0 && ", "}
                  <Link href={`/artist/${a.id}`} className="hover:underline">
                    {a.name}
                  </Link>
                </span>
              ))}
              {s.albumTitle && `, del álbum ${s.albumTitle}`}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{s.publicPostCount} personas la compartieron</p>
          </div>
        </header>
      )}
      <PostFeed url={`/api/songs/${id}/posts`} queryKey={["song-posts", id]} empty="Nadie más la ha compartido todavía." />
    </div>
  );
}

/** Lee los parámetros de la URL: con Cache Components va dentro de <Suspense>. */
export default function SongPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <SongPageContent />
    </Suspense>
  );
}
