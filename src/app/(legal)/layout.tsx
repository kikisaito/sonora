import Link from "next/link";

/** Páginas legales: públicas, sin sesión, solo texto. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <Link href="/" className="mb-8 inline-flex items-center gap-2 text-xl font-extrabold tracking-tight">
        <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">♪</span>
        Sonora
      </Link>
      <article className="space-y-4 leading-relaxed [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-muted-foreground [&_li]:text-muted-foreground">
        {children}
      </article>
      <p className="mt-10 text-sm text-muted-foreground">
        <Link href="/terminos" className="hover:underline">Términos de uso</Link> · <Link href="/privacidad" className="hover:underline">Política de privacidad</Link>
      </p>
    </div>
  );
}
