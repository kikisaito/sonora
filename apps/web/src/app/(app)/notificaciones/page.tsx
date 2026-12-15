"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import type { NotificationView, Page } from "@/lib/types";
import { useMe } from "@/lib/hooks";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";

const TEXT: Record<NotificationView["kind"], string> = {
  follow: "empezó a seguirte",
  follow_request: "quiere seguirte",
  follow_accepted: "aceptó tu solicitud para seguirle",
  like: "le dio me gusta a tu publicación",
  save: "guardó tu publicación",
  comment: "comentó tu publicación",
  reply: "respondió a tu comentario",
  mention: "te mencionó en una publicación",
  badge: "",
};

function when(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "ahora";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `hace ${Math.floor(s / 86400)} d`;
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

/** Adónde lleva cada notificación. */
function href(n: NotificationView, me: string | null | undefined): string {
  if (n.kind === "badge") return me ? `/u/${me}?insignias=1` : "/";
  if (n.kind === "follow_request") return "/settings";
  if (n.post) return `/p/${n.post.id}${n.kind === "comment" ? "#comentarios" : ""}`;
  return n.actor ? `/u/${n.actor.username}` : "/";
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const me = useMe().data;
  const q = useInfiniteQuery({
    queryKey: ["notifications"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Page<NotificationView>>(`/api/me/notifications${pageParam ? `?cursor=${pageParam}` : ""}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const hasUnread = items.some((n) => !n.read);

  // Al abrir la página, todo pasa a leído (la lista sigue marcando cuáles eran nuevas)
  useEffect(() => {
    if (!hasUnread) return;
    void api("/api/me/notifications/read", { method: "POST" }).then(() => qc.invalidateQueries({ queryKey: ["notifications-unread"] }));
  }, [hasUnread, qc]);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 font-display text-5xl tracking-tight">Notificaciones</h1>
      {q.isError && <p role="alert">{errorMessage(q.error)}</p>}
      {q.isPending && <p className="text-white/60">Cargando…</p>}
      {q.isSuccess && !items.length && (
        <p className="py-16 text-center text-white/65">Aquí verás quién te sigue y quién le da me gusta, guarda o comenta tus publicaciones.</p>
      )}
      <ul className="space-y-2">
        {items.map((n) => (
          <li key={n.id}>
            <Link href={href(n, me?.username)} className={`flex items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-white/[0.08] ${n.read ? "" : "bg-white/[0.06]"}`}>
              {n.badge ? (
                <img src={`/chapas/${n.badge.art}.webp`} alt="" className="size-[42px] shrink-0 rounded-full" />
              ) : n.actor ? (
                <UserAvatar name={n.actor.displayName} url={n.actor.avatarUrl} size={42} />
              ) : null}
              <div className="min-w-0 flex-1 text-sm">
                {n.badge ? (
                  <p>
                    Ganaste la insignia <span className="font-semibold">{n.badge.label}</span>. Elige su chapa.
                  </p>
                ) : (
                  <p>
                    <span className="font-semibold">{n.actor?.displayName}</span> {TEXT[n.kind]}
                    {n.post?.title ? <span className="text-white/65"> «{n.post.title}»</span> : null}
                  </p>
                )}
                {n.comment && <p className="mt-0.5 truncate text-white/70">{n.comment}</p>}
                <p className="mt-0.5 text-xs text-white/60">
                  {when(n.createdAt)}
                  {!n.read && <span className="sr-only"> (nueva)</span>}
                </p>
              </div>
              {n.post?.coverUrl && <img src={n.post.coverUrl} alt="" className="size-12 shrink-0 rounded-xl object-cover" />}
              {!n.read && <span aria-hidden className="size-2 shrink-0 rounded-full bg-white" />}
            </Link>
          </li>
        ))}
      </ul>
      {q.hasNextPage && (
        <div className="mt-4 text-center">
          <Button variant="secondary" onClick={() => void q.fetchNextPage()}>
            Ver más
          </Button>
        </div>
      )}
    </div>
  );
}
