"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ClockIcon, PauseIcon, PlayIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { SearchResults, TrackSearchResult } from "@/lib/types";
import { PostCard } from "@/components/post/post-card";
import { UserAvatar } from "@/components/app/user-avatar";
import { useMe } from "@/lib/hooks";
import { addRecent, clearRecent, removeRecent, useRecentSearches } from "@/lib/recent-searches";
import { cover } from "@/lib/cover";

function Section({ title, children, show }: { title: string; children: React.ReactNode; show: boolean }) {
  if (!show) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-4 font-display text-3xl">{title}</h2>
      {children}
    </section>
  );
}

/** Campo de búsqueda propio: en el móvil la cabecera no tiene buscador. */
function SearchBox({ initial }: { initial: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  // Si la búsqueda cambia desde fuera (cabecera, atrás), el campo la sigue; mientras escribes, no
  useEffect(() => {
    if (document.activeElement !== input.current) setValue(initial);
  }, [initial]);
  // Resultados mientras escribes: se actualiza la URL al dejar de teclear un momento
  useEffect(() => {
    const v = value.trim();
    if (v === initial || (v.length > 0 && v.length < 2)) return;
    const t = setTimeout(() => router.replace(v ? `/search?q=${encodeURIComponent(v)}` : "/search", { scroll: false }), 350);
    return () => clearTimeout(t);
  }, [value, initial, router]);
  return (
    <form
      role="search"
      className="relative mb-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim().length >= 2) router.replace(`/search?q=${encodeURIComponent(value.trim())}`);
      }}
    >
      <SearchIcon className="absolute left-5 top-1/2 size-5 -translate-y-1/2 text-white/55" />
      <input
        ref={input}
        autoFocus={!initial}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Canciones, artistas, personas o #hashtags"
        aria-label="Buscar"
        className="glass h-14 w-full rounded-full pl-14 pr-5 text-lg outline-none placeholder:text-white/55 focus-visible:ring-2 focus-visible:ring-white/50"
      />
    </form>
  );
}

/**
 * Canciones del catálogo del proveedor (Deezer/iTunes): se encuentran aunque
 * nadie las haya publicado todavía. Se pueden escuchar y compartir.
 */
function CatalogResults({ q }: { q: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const r = useQuery({
    queryKey: ["catalog-search", q],
    queryFn: () => api<{ results: TrackSearchResult[] }>(`/api/catalog/search?q=${encodeURIComponent(q)}`).then((x) => x.results),
    enabled: q.length >= 2,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  if (!r.data?.length) return null;

  function toggle(t: TrackSearchResult) {
    const a = audio.current;
    if (!a || !t.previewUrl) return;
    if (playing === t.providerTrackId) {
      a.pause();
      setPlaying(null);
      return;
    }
    a.src = t.previewUrl;
    void a.play();
    setPlaying(t.providerTrackId);
  }

  return (
    <section className="mb-8">
      <audio ref={audio} onEnded={() => setPlaying(null)} />
      <h2 className="mb-1 font-display text-3xl">En el catálogo</h2>
      <p className="mb-4 text-sm text-white/55">Canciones de Deezer. Escúchalas y compártelas con un dato tuyo.</p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {r.data.slice(0, 12).map((t) => (
          <li key={`${t.provider}:${t.providerTrackId}`} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-2 ring-1 ring-white/10">
            {t.coverUrl ? <img src={cover(t.coverUrl, 250)} alt="" className="size-14 rounded-xl object-cover" /> : <div className="aurora size-14 rounded-xl" />}
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{t.title}</div>
              <div className="truncate text-sm text-white/65">{t.artistNames.join(", ")}</div>
            </div>
            {t.previewUrl && (
              <button type="button" onClick={() => toggle(t)} aria-label={playing === t.providerTrackId ? "Pausar" : "Escuchar"} className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-black">
                {playing === t.providerTrackId ? <PauseIcon className="size-4 fill-current" /> : <PlayIcon className="ml-0.5 size-4 fill-current" />}
              </button>
            )}
            <Link
              href={`/publish?q=${encodeURIComponent(`${t.title} ${t.artistNames[0] ?? ""}`.trim())}`}
              aria-label={`Compartir ${t.title}`}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/15"
            >
              <PlusIcon className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Results() {
  const q = useSearchParams().get("q") ?? "";
  return (
    <div>
      <SearchBox initial={q} />
      <Found q={q} />
    </div>
  );
}

/** Sin búsqueda: las recientes de este dispositivo (se guardan al abrir un resultado). */
function RecentList() {
  const userId = useMe().data?.id;
  const list = useRecentSearches(userId);
  if (!list.length) return <p className="text-muted-foreground">Escribe al menos 2 letras: los resultados aparecen mientras escribes.</p>;
  return (
    <section aria-labelledby="recientes">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="recientes" className="text-sm font-semibold text-white/65">
          Búsquedas recientes
        </h2>
        <button
          type="button"
          onClick={() => {
            clearRecent(userId);
          }}
          className="rounded-full px-3 py-1 text-sm text-white/65 hover:bg-white/10 hover:text-white"
        >
          Borrar
        </button>
      </div>
      <ul className="space-y-1">
        {list.map((r) => (
          <li key={r.href} className="flex items-center gap-2 rounded-2xl hover:bg-white/10">
            <Link href={r.href} onClick={() => addRecent(userId, r)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
              <ClockIcon className="size-4 shrink-0 text-white/65" />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{r.label}</span>
                <span className="block truncate text-xs text-white/65">{r.detail}</span>
              </span>
            </Link>
            <button type="button" aria-label={`Quitar «${r.label}» de recientes`} onClick={() => removeRecent(userId, r.href)} className="mr-2 rounded-full p-2 text-white/65 hover:bg-white/10 hover:text-white">
              <XIcon className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Found({ q }: { q: string }) {
  const userId = useMe().data?.id;
  const r = useQuery({ queryKey: ["search", q], queryFn: () => api<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`), enabled: q.length >= 2, placeholderData: keepPreviousData });
  if (q.length < 2) return <RecentList />;
  if (r.isPending) return <p className="text-muted-foreground">Buscando…</p>;
  if (r.isError) return <p className="text-muted-foreground">{errorMessage(r.error)}</p>;
  const d = r.data;
  const nothing = !d.songs.length && !d.artists.length && !d.users.length && !d.hashtags.length && !d.posts.length;

  return (
    <div onClickCapture={(e) => {
      // Abrir un resultado lo guarda en las búsquedas recientes
      const a = (e.target as HTMLElement).closest("a");
      const href = a?.getAttribute("href");
      if (a && href?.startsWith("/") && !href.startsWith("/publish")) addRecent(userId, { label: (a.textContent ?? "").trim().slice(0, 80) || q, detail: `Buscaste «${q}»`, href });
    }}>
      <h1 className="mb-8 font-display text-5xl tracking-tight">Resultados para “{q}”</h1>
      {nothing && <p className="mb-8 text-muted-foreground">Nadie en Sonora ha compartido algo así todavía. Mira el catálogo y sé quien lo publique.</p>}
      <Section title="Personas" show={d.users.length > 0}>
        <div className="flex flex-wrap gap-3">
          {d.users.map((u) => (
            <Link key={u.id} href={`/@${u.username}`} className="flex items-center gap-2 rounded-full bg-card py-1.5 pl-1.5 pr-4 hover:bg-accent">
              <UserAvatar name={u.displayName} url={u.avatarUrl} size={32} />
              <span>
                {u.displayName} <span className="text-sm text-muted-foreground">@{u.username}</span>
              </span>
            </Link>
          ))}
        </div>
      </Section>
      <Section title="Canciones" show={d.songs.length > 0}>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {d.songs.map((s) => (
            <li key={s.id}>
              <Link href={`/song/${s.id}`} className="flex items-center gap-3 rounded-xl bg-card p-2 hover:bg-accent">
                {s.coverUrl ? <img src={cover(s.coverUrl, 250)} alt="" className="size-12 rounded-md object-cover" /> : <div className="size-12 rounded-md bg-muted" />}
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
      <CatalogResults q={q} />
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
