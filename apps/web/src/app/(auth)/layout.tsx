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
          <p className="max-w-[11ch] font-serif text-[5.5rem] leading-[0.92] tracking-tight">Escuchar es mirar con cuidado.</p>
          <p className="mt-8 max-w-sm text-lg leading-relaxed text-muted-foreground">
            Comparte una canción con una foto y lo que sabes de ella. Descubre lo que escucha la gente que sigues.
          </p>
        </div>
        <span aria-hidden />
      </aside>
      <main className="grid place-items-center bg-background/70 px-4 py-10 backdrop-blur-[2px] lg:bg-background">
        <div className="w-full max-w-sm">
          <Link href="/" aria-label="Sonora, inicio" className="mb-10 flex justify-center lg:hidden">
            <Logo />
          </Link>
          <div className="rounded-[26px] bg-card p-7 ring-1 ring-bone/[0.07] [&_h1]:mb-4">{children}</div>
          <p className="mt-6 flex justify-center gap-5 text-[13px] text-muted-foreground">
            <Link href="/terminos" className="hover:text-foreground">Términos de uso</Link>
            <Link href="/privacidad" className="hover:text-foreground">Privacidad</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
