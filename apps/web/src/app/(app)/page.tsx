"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { PostFeed } from "@/components/post/post-feed";
import { Suggestions, useSuggestionsSettled } from "@/components/app/suggestions";
import { useWelcomeSettled, WelcomeSteps } from "@/components/app/welcome-steps";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS = [
  { value: "for-you", label: "Para ti" },
  { value: "following", label: "Siguiendo" },
] as const;
type Tab = (typeof TABS)[number]["value"];


function Home() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "for-you") as Tab;
  const genre = params.get("genre");

  // El antiguo ?tab=explore vive ahora en /explorar (lienzo infinito)
  useEffect(() => {
    if (params.get("tab") === "explore") router.replace(`/explorar${genre ? `?genero=${genre}` : ""}`);
  }, [params, router, genre]);

  // Lo de arriba (bienvenida y sugerencias) llega después del muro y lo empujaba
  // fuera de la pantalla (CLS 0,68): el muro espera a saber si hay algo arriba
  const welcomeSettled = useWelcomeSettled();
  const suggestionsSettled = useSuggestionsSettled();
  const topReady = welcomeSettled && suggestionsSettled;

  const go = (t: Tab, g?: string | null) => router.replace(`/?tab=${t}${g ? `&genre=${g}` : ""}`, { scroll: false });

  return (
    <>
      <div className="mb-7">
        <Tabs value={tab} onValueChange={(v) => go(v as Tab)}>
          <TabsList className="h-auto gap-1 bg-transparent p-0 sm:gap-3">
            {TABS.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                className="relative h-auto rounded-none border-0 bg-transparent px-1.5 pb-1 pt-0 font-display text-[2.3rem] leading-none text-white/55 shadow-none transition-colors duration-(--dur-base) ease-(--ease-out) after:absolute after:inset-x-1.5 after:-bottom-1.5 after:h-[3px] after:origin-left after:scale-x-0 after:opacity-100 after:rounded-full after:bg-white after:transition-transform after:duration-(--dur-slow) after:ease-(--ease-out) data-[state=active]:after:scale-x-100 hover:text-white/65 data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none sm:text-[3rem] dark:data-[state=active]:border-0 dark:data-[state=active]:bg-transparent"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {tab === "for-you" && (
        <PostFeed
          url="/api/feed/for-you"
          queryKey={["feed", "for-you"]}
          wait={!topReady}
          header={
            <>
              <WelcomeSteps />
              <Suggestions />
            </>
          }
          empty={
            <>
              Todavía no hay canciones de otras personas para recomendarte. Date una vuelta por{" "}
              <Link href="/explorar" className="text-primary underline">
                Explorar
              </Link>{" "}
              o{" "}
              <Link href="/publish" className="text-primary underline">
                comparte una canción
              </Link>
              .
            </>
          }
        />
      )}
      {tab === "following" && <PostFeed url="/api/feed/following" queryKey={["feed", "following"]} empty="Sigue a gente para ver aquí lo que comparte." />}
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
