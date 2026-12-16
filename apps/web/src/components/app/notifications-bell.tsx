"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BellIcon } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";

/** Notificaciones sin leer (se consulta cada minuto; la comparten la campana y la barra del móvil). */
export function useUnreadCount(): number {
  const me = useMe();
  const q = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: () => api<{ unread: number }>("/api/me/notifications/unread"),
    enabled: !!me.data?.onboarded,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  return q.data?.unread ?? 0;
}

/** Campana de la cabecera con el número de notificaciones sin leer. */
export function NotificationsBell() {
  const n = useUnreadCount();
  return (
    <Link
      href="/notificaciones"
      aria-label={n ? `Notificaciones: ${n} sin leer` : "Notificaciones"}
      className="relative grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.07] hover:bg-white/10 sm:size-10"
    >
      <BellIcon className="size-4" />
      {n > 0 && (
        <span aria-hidden className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] font-bold text-black">
          {n > 9 ? "9+" : n}
        </span>
      )}
    </Link>
  );
}
