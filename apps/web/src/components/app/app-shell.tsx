"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, ViewTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon, CircleHelpIcon, LogOutIcon, PlusIcon, SearchIcon, SettingsIcon, ShieldIcon, UserIcon } from "lucide-react";
import { isStaff, useMe } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MobileNav } from "./mobile-nav";
import { NavProgress } from "./nav-progress";
import { NotificationsBell } from "./notifications-bell";
import { PlayerBar } from "./player-bar";
import { TermsUpdateDialog } from "./terms-update";
import { NewBadgeNotice } from "./badges";
import { SearchSuggest } from "./search-suggest";
import { UserAvatar } from "./user-avatar";
import { Logo, LogoMark } from "@/components/brand/logo";
import { lazyPart } from "@/lib/lazy-part";
import { api } from "@/lib/api";
import { startTour, TOUR_EVENT } from "@/lib/tour";
import type { MyAccount } from "@/lib/types";

// El recorrido guiado solo se descarga cuando hay que mostrarlo
const Tour = lazyPart(() => import("./tour").then((m) => m.Tour));

/**
 * Abre el recorrido guiado: solo, en el inicio, justo después del registro
 * (cuando no hay otro diálogo encima, como el de una insignia nueva), o cuando
 * alguien elige «Ver el tutorial» en el menú de la cuenta.
 */
function TourLauncher() {
  const me = useMe().data;
  const qc = useQueryClient();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(TOUR_EVENT, show);
    return () => window.removeEventListener(TOUR_EVENT, show);
  }, []);
  const ready = !!me?.tourPending && !me.mustAcceptTerms && pathname === "/";
  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      clearInterval(t);
      setOpen(true);
    }, 700);
    return () => clearInterval(t);
  }, [ready]);
  if (!open || !me) return null;
  return (
    <Tour
      username={me.username}
      onClose={(seen) => {
        setOpen(false);
        if (!seen || !me.tourPending) return;
        // Se guarda en la cuenta. Si falla la red, en esta visita queda cerrado (no
        // se vuelve a pedir la cuenta: el tutorial reaparecería encima) y saldrá
        // de nuevo en la próxima, cuando /api/session diga que sigue pendiente.
        qc.setQueryData<MyAccount | null>(["me"], (m) => (m ? { ...m, tourPending: false } : m));
        api("/api/me/tour", { method: "POST" }).catch(() => {});
      }}
    />
  );
}

function AuthGate() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (me.isPending) return;
    // Sin sesión: en la portada, la presentación de Sonora; en el resto, entrar
    if (!me.data) router.replace(pathname === "/" ? "/bienvenida" : `/login?next=${encodeURIComponent(pathname)}`);
    else if (!me.data.onboarded && pathname !== "/onboarding") router.replace("/onboarding");
  }, [me.isPending, me.data, pathname, router]);
  const ready = !!me.data && (me.data.onboarded || pathname === "/onboarding");
  if (ready) return null;
  return <LoadingCover />;
}

/** Pestaña de la cabecera: activa en cuanto se pulsa (useLinkStatus), sin esperar al servidor. */
function SectionFace({ active, label }: { active: boolean; label: string }) {
  const { pending } = useLinkStatus();
  const on = active || pending;
  return <span className={`block rounded-full px-2.5 py-1.5 sm:px-3.5 ${on ? "bg-white text-black" : "text-white/70 group-hover/nav:text-white"}`}>{label}</span>;
}

function LoadingCover() {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background" role="status" aria-label="Cargando">
      <LogoMark className="size-14 animate-[spin_3s_linear_infinite] text-white/70" />
    </div>
  );
}

/** Estructura de la app con sesión: cabecera, contenido y reproductor. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const pathname = usePathname();

  const account = me.data;

  async function logout() {
    // Better Auth (con passkeys) pesa ~16 KB: solo se descarga al cerrar sesión
    const { authClient } = await import("@/lib/auth-client");
    await authClient.signOut();
    qc.clear();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen pb-44 md:pb-28">
      {/* WCAG 2.4.1: saltar la navegación con el teclado */}
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-black">
        Saltar al contenido
      </a>
      <NavProgress />
      <TermsUpdateDialog />
      <NewBadgeNotice />
      <TourLauncher />
      <Suspense fallback={<LoadingCover />}>
        <AuthGate />
      </Suspense>
      <header className="glass-strong sticky top-0 z-30 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-[60px] max-w-6xl items-center gap-2 px-3 sm:gap-5 sm:px-4">
          <Link href="/" aria-label="Sonora, inicio" className="shrink-0">
            <span className="hidden sm:block">
              <Logo />
            </span>
            <span className="sm:hidden">
              <Logo compact />
            </span>
          </Link>
          <nav aria-label="Secciones" className="hidden shrink-0 items-center gap-1 rounded-full bg-white/[0.07] p-1 md:flex">
            {[
              { href: "/", label: "Inicio" },
              { href: "/explorar", label: "Explorar" },
            ].map((l) => {
              const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  data-tour={l.href === "/" ? "inicio" : "explorar"}
                  aria-current={active ? "page" : undefined}
                  className="group/nav rounded-full text-sm font-semibold"
                >
                  <SectionFace active={active} label={l.label} />
                </Link>
              );
            })}
          </nav>
          <SearchSuggest enabled={!!account} />
          <Link href="/search" aria-label="Buscar" data-tour="buscar" className="ml-auto grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.07] md:hidden">
            <SearchIcon className="size-4" />
          </Link>
          <Button asChild className="hidden h-10 shrink-0 rounded-full px-4 font-semibold md:ml-auto md:inline-flex">
            <Link href="/publish" data-tour="publicar">
              <PlusIcon /> <span className="hidden sm:inline">Publicar</span>
            </Link>
          </Button>
          {account && (
            <span className="hidden md:block" data-tour="avisos">
              <NotificationsBell />
            </span>
          )}
          {account && (
          <DropdownMenu>
            <DropdownMenuTrigger className="rounded-full" aria-label="Menú de la cuenta" data-tour="cuenta">
              <UserAvatar name={account.displayName} url={account.avatarUrl} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem asChild>
                <Link href={`/@${account.username}`}>
                  <UserIcon /> Mi perfil
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/library">
                  <BookmarkIcon /> Tu biblioteca
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <SettingsIcon /> Ajustes
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => requestAnimationFrame(() => requestAnimationFrame(startTour))}>
                <CircleHelpIcon /> Ver el tutorial
              </DropdownMenuItem>
              {isStaff(account) && (
                <DropdownMenuItem asChild>
                  <Link href="/staff">
                    <ShieldIcon /> Moderación
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void logout()}>
                <LogOutIcon /> Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          )}
        </div>
        {account?.mustEnableMfa && (
          <div className="bg-white/10 px-4 py-2 text-center text-sm">
            Eres parte del staff: <Link href="/settings#seguridad" className="font-semibold underline">activa la verificación en dos pasos</Link> para usar las herramientas de moderación.
          </div>
        )}
      </header>
      <main id="contenido" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 outline-none">
        {/* Transición suave al cambiar de pantalla (no al cambiar solo la consulta,
            como al escribir en la búsqueda): estilos .pagina en globals.css */}
        <ViewTransition key={pathname} enter="pagina" exit="pagina" default="none">
          {children}
        </ViewTransition>
      </main>
      <PlayerBar />
      <MobileNav />
    </div>
  );
}
