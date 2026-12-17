"use client";

import { timeAgo } from "@/lib/time";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import type { NotificationView, Page } from "@/lib/types";
import { useMe } from "@/lib/hooks";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { Suggestions } from "@/components/app/suggestions";
import { cover } from "@/lib/cover";

const TEXT: Record<NotificationView["kind"], string> = {
  follow: "empezó a seguirte",
  follow_request: "quiere seguirte",
  follow_accepted: "aceptó tu solicitud para seguirle",
  like: "le dio me gusta a tu publicación",
  save: "guardó tu publicación",
  comment: "comentó tu publicación",
  reply: "respondió a tu comentario",
  mention: "te mencionó en una publicación",
  comment_mention: "te mencionó en un comentario",
  comment_like: "le dio una nota a tu comentario",
  badge: "",
  staff_invite: "te invitó a ser parte de Moderación de Sonora",
};


/** Adónde lleva cada notificación. */
function href(n: NotificationView, me: string | null | undefined): string {
  if (n.kind === "badge") return me ? `/@${me}?insignias=1` : "/";
  if (n.kind === "follow_request") return "/settings";
  if (n.post) return `/p/${n.post.id}${n.kind === "comment" || n.kind === "reply" || n.kind === "comment_mention" ? "#comentarios" : ""}`;
  return n.actor ? `/@${n.actor.username}` : "/";
}

/**
 * Invitación a moderar: se decide aquí mismo. Al aceptar, la persona pasa a
 * Moderación (reportes y solicitudes ARCO), con verificación en dos pasos.
 */
function StaffInvite({ n }: { n: NotificationView }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function respond(accept: boolean) {
    setBusy(true);
    try {
      await api("/api/me/staff-invitation", { method: "POST", body: { accept } });
      toast.success(accept ? "Ya eres parte de Moderación. Activa la verificación en dos pasos en Ajustes para usar el panel." : "Invitación rechazada");
      await Promise.all([qc.invalidateQueries({ queryKey: ["notifications"] }), qc.invalidateQueries({ queryKey: ["me"] }), qc.invalidateQueries({ queryKey: ["notifications-unread"] })]);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15">
      <div className="flex items-center gap-3">
        {n.actor && <UserAvatar name={n.actor.displayName} url={n.actor.avatarUrl} size={42} />}
        <div className="min-w-0 flex-1 text-sm">
          <p>
            <span className="font-semibold">{n.actor?.displayName}</span> {TEXT.staff_invite}.
          </p>
          <p className="mt-1 text-white/65">
            Podrás revisar reportes y solicitudes ARCO (acceso, rectificación, cancelación y oposición de datos). Necesitarás la verificación en dos pasos.
          </p>
          <p className="mt-0.5 text-xs text-white/55">{timeAgo(n.createdAt)}</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2 pl-[54px]">
        <Button size="sm" disabled={busy} onClick={() => void respond(true)}>
          Aceptar
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void respond(false)}>
          Rechazar
        </Button>
      </div>
    </div>
  );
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
      {q.isPending && <p className="text-white/65">Cargando…</p>}
      {q.isSuccess && !items.length && (
        <>
          <p className="pb-10 pt-12 text-center text-white/70">Aquí verás quién te sigue y quién le da me gusta, guarda o comenta tus publicaciones.</p>
          <Suggestions />
        </>
      )}
      <ul className="space-y-2">
        {items.map((n) =>
          n.kind === "staff_invite" ? (
            <li key={n.id}>
              <StaffInvite n={n} />
            </li>
          ) : (
          <li key={n.id}>
            <Link href={href(n, me?.username)} className={`flex items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-white/10 ${n.read ? "" : "bg-white/[0.07]"}`}>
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
                <p className="mt-0.5 text-xs text-white/65">
                  {timeAgo(n.createdAt)}
                  {!n.read && <span className="sr-only"> (nueva)</span>}
                </p>
              </div>
              {n.post?.coverUrl && <img src={cover(n.post.coverUrl, 250)} alt="" className="size-12 shrink-0 rounded-xl object-cover" />}
              {!n.read && <span aria-hidden className="size-2 shrink-0 rounded-full bg-white" />}
            </Link>
          </li>
          ),
        )}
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
