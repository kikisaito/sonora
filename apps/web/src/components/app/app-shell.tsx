"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon, LogOutIcon, PlusIcon, SearchIcon, SettingsIcon, ShieldIcon, UserIcon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { isStaff, useMe } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NotificationsBell } from "./notifications-bell";
import { PlayerBar } from "./player-bar";
import { TermsUpdateDialog } from "./terms-update";
import { UserAvatar } from "./user-avatar";
import { Logo, LogoMark } from "@/components/brand/logo";

/**
 * Protección de las páginas: sin sesión → /login; sin onboarding →
 * /onboarding. Mientras tanto tapa el contenido con "Cargando…". Es lo único
 * que lee la URL, así que va dentro de su propio <Suspense> y el contenido de
 * la página se renderiza siempre (validación de navegación instantánea).
 */
function AuthGate() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (me.isPending) return;
    if (!me.data) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (!me.data.onboarded && pathname !== "/onboarding") router.replace("/onboarding");
  }, [me.isPending, me.data, pathname, router]);
  const ready = !!me.data && (me.data.onboarded || pathname === "/onboarding");
  if (ready) return null;
  return <LoadingCover />;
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
  const [q, setQ] = useState("");

  const account = me.data;

  async function logout() {
    await authClient.signOut();
    qc.clear();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen pb-28">
      {/* WCAG 2.4.1: saltar la navegación con el teclado */}
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-black">
        Saltar al contenido
      </a>
      <TermsUpdateDialog />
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
          <nav aria-label="Secciones" className="flex shrink-0 items-center gap-1 rounded-full bg-white/[0.06] p-1">
            {[
              { href: "/", label: "Inicio" },
              { href: "/explorar", label: "Explorar" },
            ].map((l) => {
              const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-2.5 py-1.5 text-sm font-semibold sm:px-3.5 transition-colors ${active ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
          <form
            className="relative hidden max-w-md flex-1 md:block"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim().length >= 2) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Canciones, artistas, personas, #hashtags…" className="h-10 rounded-full border-transparent bg-white/[0.07] pl-9 placeholder:text-white/55 focus-visible:border-white/30" aria-label="Buscar" />
          </form>
          <Link href="/search" aria-label="Buscar" className="ml-auto grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.07] md:hidden">
            <SearchIcon className="size-4" />
          </Link>
          <Button asChild className="h-9 shrink-0 rounded-full px-3 font-semibold sm:h-10 sm:px-4 md:ml-auto">
            <Link href="/publish">
              <PlusIcon /> <span className="hidden sm:inline">Publicar</span>
            </Link>
          </Button>
          {account && <NotificationsBell />}
          {account && (
          <DropdownMenu>
            <DropdownMenuTrigger className="rounded-full" aria-label="Menú de la cuenta">
              <UserAvatar name={account.displayName} url={account.avatarUrl} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem asChild>
                <Link href={`/u/${account.username}`}>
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
        {children}
      </main>
      <PlayerBar />
    </div>
  );
}
