import Link from "next/link";
import { Logo } from "@/components/brand/logo";

/** Páginas legales: públicas, sin sesión, solo texto. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <Link href="/" aria-label="Sonora, inicio" className="mb-12 inline-flex">
        <Logo />
      </Link>
      <article className="space-y-4 leading-relaxed [&_h1]:font-display [&_h1]:text-6xl [&_h1]:leading-none [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-3xl [&_li]:ml-5 [&_li]:list-disc [&_p]:text-muted-foreground [&_li]:text-muted-foreground">
        {children}
      </article>
      <p className="mt-10 text-sm text-muted-foreground">
        <span className="flex gap-5">
          <Link href="/terminos" className="hover:underline">Términos de uso</Link>
          <Link href="/privacidad" className="hover:underline">Política de privacidad</Link>
        </span>
      </p>
    </div>
  );
}
