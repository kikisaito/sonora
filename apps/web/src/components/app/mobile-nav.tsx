"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { BellIcon, CompassIcon, HomeIcon, PlusIcon } from "lucide-react";
import { useMe } from "@/lib/hooks";
import { UserAvatar } from "./user-avatar";
import { useUnreadCount } from "./notifications-bell";

/**
 * Navegación del móvil, abajo y al alcance del pulgar (como las apps de redes
 * sociales): Inicio, Explorar, Publicar en el centro, Avisos y Perfil. Solo en
 * pantallas pequeñas; en el escritorio sigue la cabecera de siempre. Respeta la
 * zona inferior del iPhone (safe-area).
 */
export function MobileNav() {
  const pathname = usePathname();
  const me = useMe().data;
  const unread = useUnreadCount();
  if (!me?.onboarded) return null;
  const profile = me.username ? `/@${me.username}` : "/settings";
  const isProfile = !!me.username && (pathname === `/@${me.username}` || pathname === `/u/${me.username}`);

  const item = (href: string, label: string, tour: string, active: boolean, icon: React.ReactNode, extra?: React.ReactNode) => (
    <Link
      key={href}
      href={href}
      data-tour={tour}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className="relative flex h-full flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
    >
      <NavFace active={active} icon={icon} label={label} />
      {extra}
    </Link>
  );

  return (
    <nav aria-label="Navegación principal" className="glass-strong fixed inset-x-0 bottom-0 z-40 rounded-none border-x-0 border-b-0 !bg-[#050505]/92 pb-[env(safe-area-inset-bottom)] md:hidden">
      <div className="mx-auto flex h-16 max-w-md items-stretch px-1">
        {item("/", "Inicio", "inicio", pathname === "/", <HomeIcon className="size-5" />)}
        {item("/explorar", "Explorar", "explorar", pathname.startsWith("/explorar"), <CompassIcon className="size-5" />)}
        <Link href="/publish" aria-label="Publicar una canción" data-tour="publicar" className="flex flex-1 items-center justify-center">
          <span className={`grid size-12 place-items-center rounded-full bg-white text-black shadow-[0_6px_24px_rgb(255_255_255/0.18)] ${pathname.startsWith("/publish") ? "ring-4 ring-white/25" : ""}`}>
            <PlusIcon className="size-6" />
          </span>
        </Link>
        {item(
          "/notificaciones",
          "Avisos",
          "avisos",
          pathname.startsWith("/notificaciones"),
          <BellIcon className="size-5" />,
          unread > 0 ? (
            <span aria-label={`${unread} sin leer`} className="absolute right-[calc(50%-1.4rem)] top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-white px-1 text-[10px] font-bold text-black ring-2 ring-black">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null,
        )}
        {item(profile, "Perfil", "perfil", isProfile, <UserAvatar name={me.displayName} url={me.avatarUrl} size={24} />)}
      </div>
    </nav>
  );
}

/**
 * Cara de un botón de la barra. Se marca activo en cuanto se toca
 * (useLinkStatus), sin esperar a que el servidor mande la pantalla.
 */
function NavFace({ active, icon, label }: { active: boolean; icon: React.ReactNode; label: string }) {
  const { pending } = useLinkStatus();
  const on = active || pending;
  return (
    <>
      <span className={`grid h-8 w-12 place-items-center rounded-full ${on ? "bg-white text-black" : "text-white/75"}`}>{icon}</span>
      <span className={on ? "text-white" : "text-white/65"}>{label}</span>
    </>
  );
}
