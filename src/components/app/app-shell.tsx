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
import { PlayerBar } from "./player-bar";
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
      <LogoMark className="size-14 animate-[spin_3s_linear_infinite] text-bone/70" />
    </div>
  );
}

/** Estructura de la app con sesión: cabecera, contenido y reproductor. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const [q, setQ] = useState("");

  useEffect(() => {
    // Color de acento del usuario (se guarda en el perfil)
    const accent = me.data?.accentColor;
    if (accent) document.documentElement.style.setProperty("--brand", accent);
  }, [me.data]);

  const account = me.data;

  async function logout() {
    await authClient.signOut();
    qc.clear();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen pb-28">
      <Suspense fallback={<LoadingCover />}>
        <AuthGate />
      </Suspense>
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-5">
          <Link href="/" aria-label="Sonora, inicio" className="shrink-0">
            <span className="hidden sm:block">
              <Logo />
            </span>
            <span className="sm:hidden">
              <Logo compact />
            </span>
          </Link>
          <form
            className="relative max-w-xl flex-1"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim().length >= 2) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Canciones, artistas, personas, #hashtags…" className="h-10 rounded-full border-transparent bg-card pl-9 placeholder:text-muted-foreground/70 focus-visible:border-border" aria-label="Buscar" />
          </form>
          <Button asChild className="h-10 rounded-full px-4 font-bold">
            <Link href="/publish">
              <PlusIcon /> <span className="hidden sm:inline">Publicar</span>
            </Link>
          </Button>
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
                  <BookmarkIcon /> Me gusta y guardados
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
          <div className="bg-ochre/15 px-4 py-2 text-center text-sm">
            Eres parte del staff: <Link href="/settings#seguridad" className="font-semibold underline">activa la verificación en dos pasos</Link> para usar las herramientas de moderación.
          </div>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      <PlayerBar />
    </div>
  );
}
