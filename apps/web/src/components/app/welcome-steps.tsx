"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { CheckIcon, LayoutGridIcon, MusicIcon, UsersIcon, XIcon } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import type { Profile, ProfileSpace } from "@/lib/types";

const FOLLOW_GOAL = 3;
const key = (id: string) => `sonora:bienvenida-oculta:${id}`;
const EVT = "sonora:bienvenida";

const noop = () => () => {};

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
}

function useHidden(userId: string | undefined): [boolean, () => void] {
  const hidden = useSyncExternalStore(
    subscribe,
    () => {
      if (!userId) return true;
      try {
        return window.localStorage.getItem(key(userId)) === "1";
      } catch {
        return false;
      }
    },
    () => true,
  );
  const hide = () => {
    if (!userId) return;
    try {
      window.localStorage.setItem(key(userId), "1");
    } catch {
      // sin almacenamiento: se oculta solo hasta recargar
    }
    window.dispatchEvent(new Event(EVT));
  };
  return [hidden, hide];
}

/**
 * Primeros pasos de una cuenta nueva, en el inicio: publicar la primera canción,
 * seguir a 3 personas (las sugerencias van justo debajo) y armar el Space. Se
 * ve el avance y desaparece al completarlo todo o con «Ahora no» (se recuerda
 * en este dispositivo). Usa las mismas consultas que el perfil (sin pedir nada nuevo).
 */
function useWelcomeData() {
  const meQ = useMe();
  const me = meQ.data;
  const username = me?.username ?? null;
  const [hidden, hide] = useHidden(me?.id);
  const enabled = !!username && !hidden;
  const profile = useQuery({
    queryKey: ["profile", username],
    queryFn: () => api<Profile>(`/api/users/${username}`),
    enabled,
    staleTime: 30_000,
  });
  const space = useQuery({
    queryKey: ["space", username],
    queryFn: () => api<ProfileSpace>(`/api/users/${username}/space`),
    enabled,
    staleTime: 30_000,
  });
  // En la hidratación «oculta» vale lo del servidor (sí); hasta leer el valor real
  // del navegador no se sabe si la bienvenida aparecerá encima del muro
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const settled = hydrated && !meQ.isPending && (!enabled || (profile.isFetched && space.isFetched));
  return { me, username, hidden, hide, profile, space, settled };
}

/** La bienvenida ya sabe si se muestra: el inicio espera a esto para no saltar. */
export function useWelcomeSettled(): boolean {
  return useWelcomeData().settled;
}

export function WelcomeSteps() {
  const { me, username, hidden, hide, profile, space } = useWelcomeData();
  if (!me?.onboarded || !username || hidden || !profile.data || !space.data) return null;

  const posts = profile.data.stats.posts;
  const following = profile.data.stats.following;
  const steps = [
    {
      done: posts > 0,
      title: "Comparte tu primera canción",
      hint: "Elige una canción, ponle una foto y cuenta por qué te gusta.",
      href: "/publish",
      cta: "Publicar",
      Icon: MusicIcon,
    },
    {
      done: following >= FOLLOW_GOAL,
      title: `Sigue a ${FOLLOW_GOAL} personas`,
      hint: following > 0 ? `Llevas ${Math.min(following, FOLLOW_GOAL)} de ${FOLLOW_GOAL}. Busca a tus amigos o descubre gente en Explorar.` : "Así tu inicio se llena de música de gente real. Busca a tus amigos o descubre gente en Explorar.",
      href: "/explorar",
      cta: "Explorar",
      Icon: UsersIcon,
    },
    {
      done: space.data.tiles.length > 0,
      title: "Arma tu Space",
      hint: "Tus canciones, discos y artistas favoritos en tu perfil.",
      href: `/@${username}`,
      cta: "Ir a mi Space",
      Icon: LayoutGridIcon,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;

  return (
    <section aria-labelledby="bienvenida" className="glass relative mb-9 rounded-[28px] p-5 sm:p-6">
      <button type="button" onClick={hide} className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-white/65 hover:text-white" aria-label="Ocultar los primeros pasos">
        Ahora no <XIcon className="size-3.5" />
      </button>
      <h2 id="bienvenida" className="pr-24 font-display text-3xl leading-none">
        Te damos la bienvenida a Sonora
      </h2>
      <p className="mt-2 text-sm text-white/70">
        {doneCount === 0 ? "Tres pasos para que esto empiece a sonar." : `Vas ${doneCount} de ${steps.length}. Ya casi.`}
      </p>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Primeros pasos" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
        <div className="h-full rounded-full bg-white transition-[width] duration-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {steps.map((s) => (
          <li key={s.title} className={`flex flex-col gap-3 rounded-[22px] p-4 ring-1 ${s.done ? "bg-white/[0.03] ring-white/5" : "bg-white/[0.06] ring-white/10"}`}>
            <div className="flex items-center gap-3">
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${s.done ? "bg-white text-black" : "bg-white/10"}`}>
                {s.done ? <CheckIcon className="size-4" aria-hidden /> : <s.Icon className="size-4" aria-hidden />}
              </span>
              <span className={`font-semibold leading-tight ${s.done ? "text-white/55 line-through decoration-white/30" : ""}`}>
                {s.title}
                {s.done && <span className="sr-only"> (hecho)</span>}
              </span>
            </div>
            {!s.done && (
              <>
                <p className="text-[13px] leading-relaxed text-white/70">{s.hint}</p>
                <Link href={s.href} className="mt-auto inline-flex h-9 w-fit items-center rounded-full bg-white px-4 text-sm font-semibold text-black">
                  {s.cta}
                </Link>
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
