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

const CHIP = "shrink-0 rounded-full border px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] transition";
const CHIP_ON = "border-primary bg-primary text-primary-foreground";
const CHIP_OFF = "border-border text-muted-foreground hover:border-bone/30 hover:text-foreground";

function Home() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "for-you") as Tab;
  const genre = params.get("genre");
  const genres = useGenres();

  const go = (t: Tab, g?: string | null) => router.replace(`/?tab=${t}${g ? `&genre=${g}` : ""}`, { scroll: false });

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <Tabs value={tab} onValueChange={(v) => go(v as Tab)}>
          <TabsList className="h-auto gap-1 bg-transparent p-0 sm:gap-3">
            {TABS.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                className="relative h-auto rounded-none border-0 bg-transparent px-2 pb-2 pt-0 font-serif text-[2rem] font-normal leading-none text-muted-foreground/60 shadow-none transition hover:text-muted-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:absolute data-[state=active]:after:bottom-0 data-[state=active]:after:left-1/2 data-[state=active]:after:size-1.5 data-[state=active]:after:-translate-x-1/2 data-[state=active]:after:rounded-full data-[state=active]:after:bg-primary sm:text-[2.6rem] dark:data-[state=active]:bg-transparent dark:data-[state=active]:border-0"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <span className="cota hidden pb-3 sm:block">{tab === "for-you" ? "fig. — hecho para ti" : tab === "following" ? "fig. — quienes sigues" : "fig. — todo el muro"}</span>
      </div>

      {tab === "explore" && (
        <div className="mb-7 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Filtrar por género">
          <button onClick={() => go("explore")} className={`${CHIP} ${!genre ? CHIP_ON : CHIP_OFF}`}>
            Todos
          </button>
          {genres.data?.map((g) => (
            <button
              key={g.id}
              onClick={() => go("explore", g.slug)}
              className={`${CHIP} ${genre === g.slug ? CHIP_ON : CHIP_OFF}`}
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
