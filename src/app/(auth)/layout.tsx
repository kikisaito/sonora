import Link from "next/link";
import { Logo } from "@/components/brand/logo";

/**
 * Páginas de acceso: tarjeta sobre un campo de surcos (lámina de identidad).
 * En pantallas anchas, a la izquierda, la frase de la marca.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="surcos grid min-h-screen [--surcos-x:0%] [--surcos-y:100%] lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between p-12 lg:flex">
        <Link href="/" aria-label="Sonora, inicio">
          <Logo />
        </Link>
        <div>
          <p className="font-serif text-[5.5rem] leading-[0.9] tracking-tight">
            Escuchar
            <br />
            es mirar
            <br />
            <em className="text-primary">con cuidado.</em>
          </p>
          <p className="cota mt-8">canciones · fotos · un dato · 30 segundos</p>
        </div>
        <p className="cota">fig. 0 — sonora</p>
      </aside>
      <main className="grid place-items-center bg-background/70 px-4 py-10 backdrop-blur-[2px] lg:bg-background">
        <div className="w-full max-w-sm">
          <Link href="/" aria-label="Sonora, inicio" className="mb-10 flex justify-center lg:hidden">
            <Logo />
          </Link>
          <div className="rounded-[26px] bg-card p-7 ring-1 ring-bone/[0.07] [&_h1]:mb-4">{children}</div>
          <p className="mt-6 text-center font-mono text-[11px] text-muted-foreground">
            <Link href="/terminos" className="hover:text-foreground">Términos de uso</Link> · <Link href="/privacidad" className="hover:text-foreground">Privacidad</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
