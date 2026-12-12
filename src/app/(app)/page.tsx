"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useGenres } from "@/lib/hooks";
import { PostFeed } from "@/components/post/post-feed";
import { Suggestions } from "@/components/app/suggestions";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS = [
  { value: "for-you", label: "Para ti" },
  { value: "following", label: "Siguiendo" },
  { value: "explore", label: "Explorar" },
] as const;
type Tab = (typeof TABS)[number]["value"];

function Home() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "for-you") as Tab;
  const genre = params.get("genre");
  const genres = useGenres();

  const go = (t: Tab, g?: string | null) => router.replace(`/?tab=${t}${g ? `&genre=${g}` : ""}`, { scroll: false });

  return (
    <>
      <Tabs value={tab} onValueChange={(v) => go(v as Tab)} className="mb-4">
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {tab === "explore" && (
        <div className="mb-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Filtrar por género">
          <button onClick={() => go("explore")} className={`shrink-0 rounded-full border px-3 py-1 text-sm ${!genre ? "border-foreground bg-foreground text-background" : "text-muted-foreground"}`}>
            Todos
          </button>
          {genres.data?.map((g) => (
            <button
              key={g.id}
              onClick={() => go("explore", g.slug)}
              className={`shrink-0 rounded-full border px-3 py-1 text-sm ${genre === g.slug ? "border-foreground bg-foreground text-background" : "text-muted-foreground"}`}
            >
              {g.name}
            </button>
          ))}
        </div>
      )}

      {tab === "for-you" && <Suggestions />}

      {tab === "for-you" && (
        <PostFeed url="/api/feed/for-you" queryKey={["feed", "for-you"]} empty={<>Aún no hay nada por aquí. <Link href="/publish" className="text-primary underline">Comparte la primera canción</Link>.</>} />
      )}
      {tab === "following" && <PostFeed url="/api/feed/following" queryKey={["feed", "following"]} empty="Sigue a gente para ver aquí lo que comparte." />}
      {tab === "explore" && (
        <PostFeed
          url={`/api/feed/explore${genre ? `?genre=${encodeURIComponent(genre)}` : ""}`}
          queryKey={["feed", "explore", genre]}
          empty="No hay publicaciones de este género todavía."
        />
      )}
    </>
  );
}

export default function HomePage() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}
