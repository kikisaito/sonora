import Link from "next/link";

/** Páginas de acceso: tarjeta centrada. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2 text-2xl font-extrabold tracking-tight">
          <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground">♪</span>
          Sonora
        </Link>
        <div className="rounded-2xl bg-card p-6 shadow-xl">{children}</div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          <Link href="/terminos" className="hover:underline">Términos de uso</Link> · <Link href="/privacidad" className="hover:underline">Privacidad</Link>
        </p>
      </div>
    </div>
  );
}
