"use client";

import { Suspense } from "react";
import Link from "next/link";
import { lazyPart } from "@/lib/lazy-part";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FlagIcon, LockIcon, MapPinIcon, MoreHorizontalIcon, PlayIcon, PlusCircleIcon, Share2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { fadeImg } from "@/lib/fade-img";
import { fontClass } from "@/lib/fonts";
import type { Page, Profile, ProfileSpace, UserCard } from "@/lib/types";
import { PostFeed } from "@/components/post/post-feed";
import { SpaceEditor } from "@/components/space/space-editor";
import { UserAvatar } from "@/components/app/user-avatar";
import { BadgeRow } from "@/components/app/badges";
import { ProfileBackdropLayer } from "@/components/profile/backdrop";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";

// Diálogos que solo se abren a veces: se descargan al abrirlos
const ReportDialog = lazyPart(() => import("@/components/post/report-dialog").then((m) => m.ReportDialog));
const StatusDialog = lazyPart(() => import("@/components/space/status-dialog").then((m) => m.StatusDialog));
const StatusSongDialog = lazyPart(() => import("@/components/space/status-song").then((m) => m.StatusSongDialog));
const ShareProfileDialog = lazyPart(() => import("@/components/profile/share-profile").then((m) => m.ShareProfileDialog));

/**
 * Esqueleto con la forma de la tarjeta del perfil: al llegar los datos, la
 * tarjeta ocupa el mismo sitio y aparece con un fundido (antes era un
 * «Cargando…» y luego todo de golpe).
 */
function ProfileSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando el perfil">
      <div className="glass flex flex-col items-center rounded-[28px] px-5 pb-8 pt-12">
        <Skeleton className="size-[120px] rounded-full" />
        <Skeleton className="mt-6 h-12 w-56 max-w-full rounded-2xl" />
        <Skeleton className="mt-3 h-4 w-28 rounded-full" />
        <div className="mt-6 flex gap-8">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <Skeleton className="h-7 w-10 rounded-lg" />
              <Skeleton className="h-3 w-16 rounded-full" />
            </div>
          ))}
        </div>
        <Skeleton className="mt-6 h-11 w-44 rounded-full" />
      </div>
      <Skeleton className="mx-auto my-8 h-12 w-full max-w-md rounded-full" />
      <SpaceSkeleton />
    </div>
  );
}

/** Mosaico vacío mientras llega el Space. */
function SpaceSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <Skeleton key={i} className={`rounded-[22px] ${i % 3 === 0 ? "aspect-[4/5]" : "aspect-square"}`} />
      ))}
    </div>
  );
}

function PeopleDialog({ username, kind, onClose }: { username: string; kind: "followers" | "following" | null; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["people", username, kind],
    queryFn: () => api<Page<UserCard>>(`/api/users/${username}/${kind}`),
    enabled: !!kind,
  });
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind === "followers" ? "Seguidores" : "Siguiendo"}</DialogTitle>
        </DialogHeader>
        {q.isError && <p className="text-sm text-muted-foreground">{errorMessage(q.error)}</p>}
        <ul className="max-h-96 space-y-2 overflow-auto">
          {q.data?.items.map((u) => (
            <li key={u.id}>
              <Link href={`/@${u.username}`} onClick={onClose} className="flex items-center gap-3 rounded-lg p-1 hover:bg-accent">
                <UserAvatar name={u.displayName} url={u.avatarUrl} />
                <div className="min-w-0">
                  <div className="truncate font-medium">{u.displayName}</div>
                  <div className="truncate text-sm text-muted-foreground">@{u.username}</div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function ProfilePageContent() {
  const { username } = useParams<{ username: string }>();
  const qc = useQueryClient();
  const [people, setPeople] = useState<"followers" | "following" | null>(null);
  const [reporting, setReporting] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [songOpen, setSongOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // La pestaña vive en la dirección (?pestana=): al abrir un post y volver
  // atrás se queda en la que estabas, en vez de saltar otra vez al Space
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const PESTANAS = { space: "space", publicaciones: "posts", reposts: "reposts" } as const;
  const fromUrl = search.get("pestana");
  const tab = fromUrl && fromUrl in PESTANAS ? PESTANAS[fromUrl as keyof typeof PESTANAS] : null;
  const setTab = (v: "space" | "posts" | "reposts") => {
    const q = new URLSearchParams(search.toString());
    q.set("pestana", v === "posts" ? "publicaciones" : v);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };
  const profile = useQuery({ queryKey: ["profile", username], queryFn: () => api<Profile>(`/api/users/${username}`) });
  const space = useQuery({
    queryKey: ["space", username],
    queryFn: () => api<ProfileSpace>(`/api/users/${username}/space`),
    // A la vez que el perfil (antes esperaba a tenerlo: dos viajes seguidos).
    // Si no se puede ver, la API responde un Space vacío (sin datos ni error).
    enabled: profile.data ? profile.data.canViewFull : true,
  });

  if (profile.isPending) return <ProfileSkeleton />;
  if (profile.isError) return <p className="py-16 text-center text-muted-foreground">{errorMessage(profile.error)}</p>;
  const p = profile.data;
  const following = p.relation?.following ?? "none";
  const tiles = space.data?.tiles ?? [];
  const status = space.data?.status ?? null;
  const backdrop = space.data?.backdrop ?? null;
  const shownTab = tab ?? (tiles.length > 0 || p.isMe ? "space" : "posts");
  // Stickers del collage: portadas e imágenes del propio Space
  const stickers = tiles
    .map((t) => (t.kind === "artist" ? t.artist?.imageUrl : t.song?.coverUrl))
    .filter((x): x is string => Boolean(x))
    .slice(0, 3);

  async function toggleFollow() {
    try {
      if (following === "none") {
        const r = await api<{ status: string }>(`/api/users/${username}/follow`, { method: "POST" });
        toast.success(r.status === "pending" ? "Solicitud enviada" : `Ahora sigues a ${p.displayName}`);
      } else {
        await api(`/api/users/${username}/follow`, { method: "DELETE" });
      }
      // El Space se pidió a la vez que el perfil: si ahora se puede ver, se vuelve a pedir
      await Promise.all([qc.invalidateQueries({ queryKey: ["profile", username] }), qc.invalidateQueries({ queryKey: ["space", username] })]);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function removeStatus() {
    try {
      await api("/api/me/status", { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["space", username] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const STICKER_POS = ["-left-12 -top-4 -rotate-12", "-right-12 -top-2 rotate-[9deg]", "-right-9 bottom-0 -rotate-6"];

  return (
    <div className="aparece">
      {/* Fondo elegido por la persona: toda la página detrás del perfil (la tarjeta queda igual) */}
      {backdrop && (
        <div aria-hidden className="aparece-lento pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <ProfileBackdropLayer backdrop={backdrop} />
        </div>
      )}
      <section className="relative isolate">
        {/* Aura: portadas desenfocadas y el color de la persona, detrás del vidrio */}
        <div aria-hidden className="aparece-lento absolute inset-0 -z-10 overflow-hidden rounded-[28px]">
          {p.bannerUrl ? (
            <img ref={fadeImg} src={p.bannerUrl} alt="" className="h-full w-full object-cover opacity-70 blur-2xl" />
          ) : (
            <div className="flex h-full w-full">
              {stickers.map((s) => (
                <img key={s} ref={fadeImg} src={s} alt="" className="h-full min-w-0 flex-1 scale-150 object-cover opacity-60 blur-3xl" />
              ))}
            </div>
          )}
          <div
            className="absolute inset-0"
            style={{ background: `radial-gradient(70% 90% at 50% 0%, color-mix(in oklab, ${p.accentColor ?? "#ffffff"} 38%, transparent), transparent 70%)` }}
          />
        </div>

        <div className="glass flex flex-col items-center rounded-[28px] px-5 pb-8 pt-12 text-center">
          {/* Portada nítida como cabecera; la foto de perfil se monta encima */}
          {p.bannerUrl && (
            <div className="-mx-5 -mt-12 self-stretch overflow-hidden rounded-t-[32px]">
              <img ref={fadeImg} src={p.bannerUrl} alt="" className="aspect-[8/3] max-h-72 w-full object-cover" />
            </div>
          )}
          <div className={`relative ${p.bannerUrl ? "-mt-14" : ""}`}>
            {stickers.map((s, i) => (
              <span key={s} className={`surge glass-frame absolute rounded-[14px] p-[3px] ${STICKER_POS[i]}`} style={{ animationDelay: `${120 + i * 70}ms` }}>
                <img src={s} alt="" className="block size-16 rounded-[11px] object-cover" />
              </span>
            ))}
            <span className="glass-frame relative block rounded-full p-1">
              <UserAvatar name={p.displayName} url={p.avatarUrl} size={112} />
            </span>
          </div>
          <h1 className={`font-display mt-6 flex items-center gap-2 text-5xl leading-none sm:text-6xl ${fontClass(p.nameFont)}`}>
            {p.displayName} {p.isPrivate && <LockIcon className="size-5 text-white/65" aria-label="Perfil privado" />}
          </h1>
          <div className="mt-2 text-white/65">@{p.username}</div>
          <BadgeRow badges={p.badges} isMe={p.isMe} />

          {status ? (
            <div className="aparece mt-4 inline-flex max-w-full items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black">
              {status.song ? (
                <button type="button" onClick={() => setSongOpen(true)} aria-label={`Escuchar ${status.song.title}`} className="-ml-2 grid size-7 shrink-0 place-items-center rounded-full bg-black text-white">
                  <PlayIcon className="ml-px size-3.5 fill-current" />
                </button>
              ) : (
                <span className="size-2 shrink-0 animate-pulse rounded-full bg-black" />
              )}
              <span className={`truncate ${status.song ? "cursor-pointer" : ""}`} onClick={status.song ? () => setSongOpen(true) : undefined}>
                {status.text ?? "Escuchando"}
                {status.song && (
                  <span className={status.text ? "font-normal text-black/60" : ""}>
                    {status.text ? " con " : " "}
                    {status.song.title}
                    {!status.text && status.song.artists.length > 0 && <span className="font-normal text-black/60"> de {status.song.artists.join(", ")}</span>}
                  </span>
                )}
              </span>
              {p.isMe && (
                <button type="button" aria-label="Quitar estado" onClick={() => void removeStatus()} className="-mr-1 grid size-6 place-items-center rounded-full hover:bg-black/10">
                  <XIcon className="size-3.5" />
                </button>
              )}
            </div>
          ) : (
            p.isMe && (
              <button type="button" onClick={() => setStatusOpen(true)} className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/15">
                <PlusCircleIcon className="size-4" /> Comparte qué escuchas
              </button>
            )
          )}

          {p.bio && <p className="mt-4 max-w-xl whitespace-pre-wrap text-white/85">{p.bio}</p>}
          {p.location && (
            <p className="mt-2 flex items-center gap-1 text-sm text-white/65">
              <MapPinIcon className="size-4" /> {p.location}
            </p>
          )}
          {p.favoriteGenres.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              {p.favoriteGenres.map((g) => (
                <span key={g.id} className="rounded-full bg-white/[0.07] px-3 py-1 text-[13px] text-white/70">
                  {g.name}
                </span>
              ))}
            </div>
          )}

          <div className="mt-6 flex gap-8 text-sm">
            <span>
              <b className="font-display block text-3xl leading-none">{p.stats.posts}</b>
              <span className="text-white/65">publicaciones</span>
            </span>
            <button onClick={() => setPeople("followers")} className="disabled:cursor-default" disabled={!p.canViewFull}>
              <b className="font-display block text-3xl leading-none">{p.stats.followers}</b>
              <span className="text-white/65">seguidores</span>
            </button>
            <button onClick={() => setPeople("following")} className="disabled:cursor-default" disabled={!p.canViewFull}>
              <b className="font-display block text-3xl leading-none">{p.stats.following}</b>
              <span className="text-white/65">siguiendo</span>
            </button>
          </div>

          <div className="mt-6 flex items-center gap-2">
            {p.isMe ? (
              <>
                <Link href="/settings" className="inline-flex h-11 items-center rounded-full bg-white/10 px-5 text-sm font-semibold hover:bg-white/15">
                  Editar perfil
                </Link>
                <button type="button" onClick={() => setShareOpen(true)} className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black">
                  <Share2Icon className="size-4" /> Compartir perfil
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void toggleFollow()}
                  className={`inline-flex h-11 items-center rounded-full px-6 text-sm font-semibold ${following === "none" ? "bg-white text-black" : "bg-white/10 hover:bg-white/15"}`}
                >
                  {following === "accepted" ? "Siguiendo" : following === "pending" ? "Solicitud enviada" : p.relation?.followsYou ? "Seguir también" : "Seguir"}
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/15" aria-label="Más opciones">
                    <MoreHorizontalIcon className="size-5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onClick={() => setShareOpen(true)}>
                      <Share2Icon /> Compartir perfil
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setReporting(true)}>
                      <FlagIcon /> Reportar perfil
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        </div>
      </section>

      {p.canViewFull ? (
        <>
          <div role="tablist" aria-label="Contenido del perfil" className="mx-auto my-8 flex w-full max-w-md gap-1 rounded-full p-1 glass">
            {(
              [
                ["space", "Space"],
                ["posts", "Publicaciones"],
                ["reposts", "Reposts"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                role="tab"
                data-tour={v === "space" ? "space-tab" : undefined}
                aria-selected={shownTab === v}
                onClick={() => setTab(v)}
                className={`h-10 flex-1 rounded-full text-sm font-semibold ${shownTab === v ? "bg-white text-black" : "text-white/65 hover:text-white"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {shownTab === "space" ? (
            space.data ? (
              <div className="aparece">
                <SpaceEditor username={username} space={space.data} isMe={p.isMe} />
              </div>
            ) : space.isError ? (
              <div className="py-12 text-center text-white/70">
                <p>No se pudo cargar el Space. {errorMessage(space.error)}</p>
                <button type="button" onClick={() => void space.refetch()} className="mt-4 inline-flex h-11 items-center rounded-full bg-white/10 px-5 text-sm font-semibold hover:bg-white/15">
                  Reintentar
                </button>
              </div>
            ) : (
              <SpaceSkeleton />
            )
          ) : shownTab === "reposts" ? (
            <PostFeed
              url={`/api/users/${username}/reposts`}
              queryKey={["user-reposts", username]}
              empty={p.isMe ? "Todavía no has compartido nada. Toca el botón de repost en una publicación y aparecerá aquí." : "Todavía no ha compartido nada."}
            />
          ) : (
            <PostFeed url={`/api/users/${username}/posts`} queryKey={["user-posts", username]} empty="Todavía no hay publicaciones." />
          )}
        </>
      ) : (
        <div className="aurora mt-8 rounded-[28px] py-20 text-center text-white/70 ring-1 ring-white/10">
          <LockIcon className="mx-auto mb-3 size-8" />
          Este perfil es privado. Síguelo para ver su Space y lo que comparte.
        </div>
      )}
      <PeopleDialog username={username} kind={people} onClose={() => setPeople(null)} />
      {reporting && <ReportDialog open={reporting} onOpenChange={setReporting} target={{ userId: p.id }} />}
      {p.isMe && statusOpen && <StatusDialog open={statusOpen} onClose={() => setStatusOpen(false)} username={username} />}
      {status?.song && songOpen && <StatusSongDialog username={username} song={status.song} open={songOpen} onOpenChange={setSongOpen} />}
      {shareOpen && <ShareProfileDialog profile={p} open={shareOpen} onOpenChange={setShareOpen} />}
    </div>
  );
}

/** Lee los parámetros de la URL: con Cache Components va dentro de <Suspense>. */
export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfilePageContent />
    </Suspense>
  );
}
