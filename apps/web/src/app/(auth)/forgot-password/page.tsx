"use client";

import { webUrl } from "@/lib/api";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await authClient.requestPasswordReset({ email, redirectTo: webUrl("/reset-password") });
    setBusy(false);
    // Misma respuesta exista o no la cuenta (no se revela si el email está registrado)
    setSent(true);
  }

  if (sent) {
    return (
      <div className="space-y-3 text-center">
        <div className="text-4xl">📬</div>
        <h1 className="font-display text-4xl leading-tight">Revisa tu correo</h1>
        <p className="text-sm text-muted-foreground">Si hay una cuenta con ese email, te enviamos un enlace para elegir una contraseña nueva.</p>
        <Link href="/login" className="inline-block text-sm text-primary hover:underline">
          Volver a entrar
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <h1 className="font-display text-4xl leading-tight">Recuperar contraseña</h1>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        Enviar enlace
      </Button>
    </form>
  );
}
