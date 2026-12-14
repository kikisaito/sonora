"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

const KEY = "sonora:pending-email";
const noop = () => () => {};

/** El correo llega por sessionStorage (solo esta pestaña), nunca por la URL. */
export default function CheckEmailPage() {
  const email = useSyncExternalStore(
    noop,
    () => sessionStorage.getItem(KEY),
    () => null,
  );
  return (
    <div className="space-y-3 text-center">
      <div className="text-4xl">📬</div>
      <h1 className="font-display text-4xl leading-tight">Revisa tu correo</h1>
      <p className="text-sm text-muted-foreground">
        Si {email ? <strong>{email}</strong> : "tu email"} no tenía ya una cuenta, te enviamos un enlace para confirmarlo. Caduca en 24 horas. Revisa también la carpeta de spam.
      </p>
      <Link href="/login" className="inline-block text-sm text-primary hover:underline">
        Volver a entrar
      </Link>
    </div>
  );
}
