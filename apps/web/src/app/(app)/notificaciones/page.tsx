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
import { Skeleton } from "@/components/ui/skeleton";
import {
  AtSignIcon,
  BellIcon,
  BookmarkIcon,
  HeartIcon,
  MessageCircleIcon,
  MusicIcon,
  Repeat2Icon,
  UserCheckIcon,
  UserPlusIcon,
  type LucideIcon,
} from "lucide-react";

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
  repost: "compartió tu publicación en su perfil",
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

type Filtro = "todas" | "gusta" | "comentarios" | "menciones" | "seguidores" | "reposts";
const FILTROS: { id: Filtro; label: string; kinds?: NotificationView["kind"][] }[] = [
  { id: "todas", label: "Todas" },
  { id: "gusta", label: "Me gusta", kinds: ["like", "comment_like", "save"] },
  { id: "comentarios", label: "Comentarios", kinds: ["comment", "reply"] },
  { id: "menciones", label: "Menciones", kinds: ["mention", "comment_mention"] },
  { id: "seguidores", label: "Seguidores", kinds: ["follow", "follow_request", "follow_accepted"] },
  { id: "reposts", label: "Reposts", kinds: ["repost"] },
];

/** Icono de cada tipo, en una chapita sobre la foto de quien lo hizo. */
const KIND_ICON: Partial<Record<NotificationView["kind"], LucideIcon>> = {
  like: HeartIcon,
  comment_like: MusicIcon,
  save: BookmarkIcon,
  comment: MessageCircleIcon,
  reply: MessageCircleIcon,
  mention: AtSignIcon,
  comment_mention: AtSignIcon,
  follow: UserPlusIcon,
  follow_request: UserPlusIcon,
  follow_accepted: UserCheckIcon,
  repost: Repeat2Icon,
};

/** Grupo por fecha (hora local): las nuevas arriba y luego hoy, ayer, esta semana… */
function grupo(n: NotificationView, now: Date): string {
  if (!n.read) return "Nuevas";
  const d = new Date(n.createdAt);
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(now) - dia(d)) / 86_400_000);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";
  if (dias < 7) return "Esta semana";
  if (dias < 31) return "Este mes";
  return "Antes";
}

function Row({ n, me, index }: { n: NotificationView; me: string | null | undefined; index: number }) {
  const Icon = KIND_ICON[n.kind];
  return (
    <Link
      href={href(n, me)}
      style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
      className={`card-in group relative flex items-start gap-3 overflow-hidden rounded-[22px] p-3 transition-colors duration-(--dur-base) hover:bg-white/[0.08] sm:items-center sm:gap-4 sm:p-4 ${n.read ? "" : "bg-white/[0.06] ring-1 ring-white/10"}`}
    >
      {!n.read && <span aria-hidden className="absolute inset-y-3 left-0 w-[3px] rounded-full bg-white" />}
      <span className="relative shrink-0">
        {n.badge ? (
          <img src={`/chapas/${n.badge.art}.webp`} alt="" className="size-11 rounded-full sm:size-12" />
        ) : n.actor ? (
          <UserAvatar name={n.actor.displayName} url={n.actor.avatarUrl} size={48} />
        ) : null}
        {Icon && (
          <span aria-hidden className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-white text-black ring-2 ring-[#0b0b0b]">
            <Icon className="size-3" strokeWidth={2.5} />
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-snug">
        {n.badge ? (
          <p>
            Ganaste la insignia <span className="font-semibold">{n.badge.label}</span>. Elige su chapa.
          </p>
        ) : (
          <p>
            <span className="font-semibold">{n.actor?.displayName}</span> <span className="text-white/80">{TEXT[n.kind]}</span>
            {n.post?.title ? <span className="text-white/60"> «{n.post.title}»</span> : null}
          </p>
        )}
        {n.comment && <p className="mt-1.5 line-clamp-2 rounded-2xl rounded-tl-md bg-white/[0.07] px-3 py-1.5 text-white/80">{n.comment}</p>}
        <p className="mt-1 text-xs text-white/55">
          {timeAgo(n.createdAt)}
          {!n.read && <span className="sr-only"> (nueva)</span>}
        </p>
      </div>
      {n.post?.coverUrl && <img src={cover(n.post.coverUrl, 250)} alt="" className="size-12 shrink-0 rounded-2xl object-cover ring-1 ring-white/10 sm:size-14" />}
    </Link>
  );
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const me = useMe().data;
  const [filtro, setFiltro] = useState<Filtro>("todas");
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

  const kinds = FILTROS.find((f) => f.id === filtro)?.kinds;
  const shown = kinds ? items.filter((n) => kinds.includes(n.kind)) : items;
  // Agrupadas por fecha, en el orden en que llegan
  const now = new Date();
  const groups: { title: string; list: NotificationView[] }[] = [];
  for (const n of shown) {
    const t = n.kind === "staff_invite" ? "Nuevas" : grupo(n, now);
    const g = groups.find((x) => x.title === t);
    if (g) g.list.push(n);
    else groups.push({ title: t, list: [n] });
  }
  let index = 0;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-5 font-display text-5xl tracking-tight">Notificaciones</h1>
      {items.length > 0 && (
        <div role="group" aria-label="Filtrar notificaciones" className="-mx-4 mb-6 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors duration-(--dur-base) ${filtro === f.id ? "bg-white text-black" : "bg-white/[0.07] text-white/70 hover:text-white"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
      {q.isError && <p role="alert">{errorMessage(q.error)}</p>}
      {q.isPending && (
        <div className="space-y-2" aria-busy="true" aria-label="Cargando notificaciones">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 p-4">
              <Skeleton className="size-12 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-3/4 rounded-full" />
                <Skeleton className="h-3 w-1/4 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      )}
      {q.isSuccess && !items.length && (
        <>
          <div className="aurora mb-8 grid place-items-center rounded-[28px] px-6 py-14 text-center ring-1 ring-white/10">
            <BellIcon className="mb-3 size-8 text-white/70" />
            <p className="max-w-sm text-white/75">Aquí verás quién te sigue y quién le da me gusta, guarda, comparte o comenta tus publicaciones.</p>
          </div>
          <Suggestions />
        </>
      )}
      {q.isSuccess && items.length > 0 && !shown.length && <p className="py-12 text-center text-white/65">No tienes notificaciones de este tipo todavía.</p>}
      <div className="space-y-7">
        {groups.map((g) => (
          <section key={g.title} aria-labelledby={`grupo-${g.title}`}>
            <h2 id={`grupo-${g.title}`} className="cota mb-2 px-1">
              {g.title}
            </h2>
            <ul className="space-y-1.5">
              {g.list.map((n) => (
                <li key={n.id}>{n.kind === "staff_invite" ? <StaffInvite n={n} /> : <Row n={n} me={me?.username} index={index++} />}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {q.hasNextPage && (
        <div className="mt-6 text-center">
          <Button variant="secondary" className="rounded-full" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            {q.isFetchingNextPage ? "Cargando…" : "Ver más"}
          </Button>
        </div>
      )}
    </div>
  );
}
