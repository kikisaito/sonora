"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FlagIcon, LockIcon, MapPinIcon, MoreHorizontalIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { Page, Profile, UserCard } from "@/lib/types";
import { PostFeed } from "@/components/post/post-feed";
import { ReportDialog } from "@/components/post/report-dialog";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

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
              <Link href={`/u/${u.username}`} onClick={onClose} className="flex items-center gap-3 rounded-lg p-1 hover:bg-accent">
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
  const profile = useQuery({ queryKey: ["profile", username], queryFn: () => api<Profile>(`/api/users/${username}`) });

  if (profile.isPending) return <p className="text-muted-foreground">Cargando…</p>;
  if (profile.isError) return <p className="py-16 text-center text-muted-foreground">{errorMessage(profile.error)}</p>;
  const p = profile.data;
  const following = p.relation?.following ?? "none";

  async function toggleFollow() {
    try {
      if (following === "none") {
        const r = await api<{ status: string }>(`/api/users/${username}/follow`, { method: "POST" });
        toast.success(r.status === "pending" ? "Solicitud enviada" : `Ahora sigues a ${p.displayName}`);
      } else {
        await api(`/api/users/${username}/follow`, { method: "DELETE" });
      }
      await qc.invalidateQueries({ queryKey: ["profile", username] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div>
      <div
        className={`h-44 rounded-[26px] bg-cover bg-center sm:h-60 ${p.bannerUrl ? "" : "surcos [--surcos-x:85%] [--surcos-y:110%]"}`}
        style={
          p.bannerUrl
            ? { backgroundImage: `url(${p.bannerUrl})` }
            : { backgroundColor: `color-mix(in oklab, ${p.accentColor ?? "var(--brand)"} 55%, #0f0e13)` }
        }
      />
      <div className="-mt-16 flex flex-col items-center text-center">
        <UserAvatar name={p.displayName} url={p.avatarUrl} size={128} className="border-4 border-background" />
        <h1 className="mt-4 flex items-center gap-2 font-serif text-5xl leading-none tracking-tight">
          {p.displayName} {p.isPrivate && <LockIcon className="size-5 text-muted-foreground" aria-label="Perfil privado" />}
        </h1>
        <div className="mt-1 font-mono text-sm text-muted-foreground">@{p.username}</div>
        {p.bio && <p className="mt-3 max-w-xl whitespace-pre-wrap">{p.bio}</p>}
        {p.location && (
          <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPinIcon className="size-4" /> {p.location}
          </p>
        )}
        {p.anthem && (
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="cota mr-1">himno</span>{" "}
            <Link href={`/song/${p.anthem.id}`} className="font-medium text-foreground hover:underline">
              {p.anthem.title} — {p.anthem.artists.map((a) => a.name).join(", ")}
            </Link>
          </p>
        )}
        {p.favoriteGenres.length > 0 && (
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {p.favoriteGenres.map((g) => (
              <span key={g.id} className="rounded-full border border-border px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">
                {g.name}
              </span>
            ))}
          </div>
        )}
        <div className="mt-6 flex divide-x divide-border rounded-2xl ring-1 ring-border">
          <span className="px-5 py-2.5">
            <b className="block font-serif text-3xl font-normal leading-none">{p.stats.posts}</b>
            <span className="cota">publicaciones</span>
          </span>
          <button onClick={() => setPeople("followers")} className="px-5 py-2.5 transition hover:bg-accent/50 disabled:hover:bg-transparent" disabled={!p.canViewFull}>
            <b className="block font-serif text-3xl font-normal leading-none">{p.stats.followers}</b>
            <span className="cota">seguidores</span>
          </button>
          <button onClick={() => setPeople("following")} className="px-5 py-2.5 transition hover:bg-accent/50 disabled:hover:bg-transparent" disabled={!p.canViewFull}>
            <b className="block font-serif text-3xl font-normal leading-none">{p.stats.following}</b>
            <span className="cota">siguiendo</span>
          </button>
        </div>
        <div className="mt-5 flex items-center gap-2">
          {p.isMe ? (
            <Button asChild variant="secondary" className="rounded-full">
              <Link href="/settings">Editar perfil</Link>
            </Button>
          ) : (
            <>
              <Button onClick={() => void toggleFollow()} variant={following === "none" ? "default" : "secondary"} className="rounded-full px-6 font-bold">
                {following === "accepted" ? "Siguiendo" : following === "pending" ? "Solicitud enviada" : p.relation?.followsYou ? "Seguir también" : "Seguir"}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger className="rounded-full p-2 hover:bg-accent" aria-label="Más opciones">
                  <MoreHorizontalIcon className="size-5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={() => setReporting(true)}>
                    <FlagIcon /> Reportar perfil
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </div>

      <div className="mt-8">
        {p.canViewFull ? (
          <PostFeed url={`/api/users/${username}/posts`} queryKey={["user-posts", username]} empty="Todavía no hay publicaciones." />
        ) : (
          <div className="surcos rounded-[26px] py-20 text-center text-muted-foreground ring-1 ring-bone/[0.05] [--surcos-y:50%]">
            <LockIcon className="mx-auto mb-3 size-8 text-bone/70" />
            Este perfil es privado. Síguelo para ver lo que comparte.
          </div>
        )}
      </div>
      <PeopleDialog username={username} kind={people} onClose={() => setPeople(null)} />
      <ReportDialog open={reporting} onOpenChange={setReporting} target={{ userId: p.id }} />
    </div>
  );
}

/** Lee los parámetros de la URL: con Cache Components va dentro de <Suspense>. */
export default function ProfilePage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <ProfilePageContent />
    </Suspense>
  );
}
