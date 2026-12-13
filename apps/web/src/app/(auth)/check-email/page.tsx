"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function CheckEmail() {
  const email = useSearchParams().get("email");
  return (
    <div className="space-y-3 text-center">
      <div className="text-4xl">📬</div>
      <h1 className="font-display text-4xl leading-tight">Revisa tu correo</h1>
      <p className="text-sm text-muted-foreground">
        Si {email ? <strong>{email}</strong> : "tu email"} no tenía ya una cuenta, te enviamos un enlace para confirmarlo. Caduca en 24 horas.
      </p>
      <Link href="/login" className="inline-block text-sm text-primary hover:underline">
        Volver a entrar
      </Link>
    </div>
  );
}

export default function CheckEmailPage() {
  return (
    <Suspense>
      <CheckEmail />
    </Suspense>
  );
}
