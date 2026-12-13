"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import type { SearchResults } from "@/lib/types";
import { PostCard } from "@/components/post/post-card";
import { UserAvatar } from "@/components/app/user-avatar";

function Section({ title, children, show }: { title: string; children: React.ReactNode; show: boolean }) {
  if (!show) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-4 font-display text-3xl">{title}</h2>
      {children}
    </section>
  );
}

function Results() {
  const q = useSearchParams().get("q") ?? "";
  const r = useQuery({ queryKey: ["search", q], queryFn: () => api<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`), enabled: q.length >= 2 });
  if (q.length < 2) return <p className="text-muted-foreground">Escribe al menos 2 caracteres.</p>;
  if (r.isPending) return <p className="text-muted-foreground">Buscando…</p>;
  if (r.isError) return <p className="text-muted-foreground">{errorMessage(r.error)}</p>;
  const d = r.data;
  const nothing = !d.songs.length && !d.artists.length && !d.users.length && !d.hashtags.length && !d.posts.length;

  return (
    <div>
      <h1 className="mb-8 font-display text-5xl tracking-tight">Resultados para “{q}”</h1>
      {nothing && <p className="text-muted-foreground">No encontramos nada. Prueba con otras palabras.</p>}
      <Section title="Personas" show={d.users.length > 0}>
        <div className="flex flex-wrap gap-3">
          {d.users.map((u) => (
            <Link key={u.id} href={`/u/${u.username}`} className="flex items-center gap-2 rounded-full bg-card py-1.5 pl-1.5 pr-4 hover:bg-accent">
              <UserAvatar name={u.displayName} url={u.avatarUrl} size={32} />
              <span>
                {u.displayName} <span className="text-sm text-muted-foreground">@{u.username}</span>
              </span>
            </Link>
          ))}
        </div>
      </Section>
      <Section title="Canciones" show={d.songs.length > 0}>
        <ul className="grid gap-2 sm:grid-cols-2">
          {d.songs.map((s) => (
            <li key={s.id}>
              <Link href={`/song/${s.id}`} className="flex items-center gap-3 rounded-xl bg-card p-2 hover:bg-accent">
                {s.coverUrl ? <img src={s.coverUrl} alt="" className="size-12 rounded-md object-cover" /> : <div className="size-12 rounded-md bg-muted" />}
                <div className="min-w-0">
                  <div className="truncate font-medium">{s.title}</div>
                  <div className="truncate text-sm text-muted-foreground">
                    {s.artists.join(", ")}, en {s.postCount === 1 ? "1 publicación" : `${s.postCount} publicaciones`}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Artistas" show={d.artists.length > 0}>
        <div className="flex flex-wrap gap-2">
          {d.artists.map((a) => (
            <Link key={a.id} href={`/artist/${a.id}`} className="rounded-full bg-card px-4 py-2 hover:bg-accent">
              {a.name}
            </Link>
          ))}
        </div>
      </Section>
      <Section title="Hashtags" show={d.hashtags.length > 0}>
        <div className="flex flex-wrap gap-2">
          {d.hashtags.map((h) => (
            <Link key={h.tag} href={`/tag/${encodeURIComponent(h.tag)}`} className="rounded-full bg-card px-4 py-2 text-primary hover:bg-accent">
              #{h.tag} <span className="text-xs text-muted-foreground">{h.postCount}</span>
            </Link>
          ))}
        </div>
      </Section>
      <Section title="Publicaciones" show={d.posts.length > 0}>
        <div className="columns-[240px] gap-4">
          {d.posts.map((p) => (
            <PostCard key={p.id} post={p} queue={d.posts} />
          ))}
        </div>
      </Section>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <Results />
    </Suspense>
  );
}
