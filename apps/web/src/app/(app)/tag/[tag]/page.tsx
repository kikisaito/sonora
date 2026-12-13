"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { PostFeed } from "@/components/post/post-feed";

function TagPageContent() {
  const { tag } = useParams<{ tag: string }>();
  const t = decodeURIComponent(tag);
  return (
    <div>
      <h1 className="mb-8 font-display text-6xl tracking-tight text-primary">#{t}</h1>
      <PostFeed url={`/api/hashtags/${encodeURIComponent(t)}`} queryKey={["tag", t]} empty="No hay publicaciones con este hashtag." />
    </div>
  );
}

/** Lee los parámetros de la URL: con Cache Components va dentro de <Suspense>. */
export default function TagPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <TagPageContent />
    </Suspense>
  );
}
