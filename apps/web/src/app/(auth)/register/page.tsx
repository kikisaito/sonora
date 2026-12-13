"use client";

import { webUrl } from "@/lib/api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { useGoogleSignIn } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const google = useGoogleSignIn();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.password.length < 12) return setError("La contraseña debe tener al menos 12 caracteres");
    setBusy(true);
    setError("");
    const { error } = await authClient.signUp.email({ ...form, callbackURL: webUrl("/onboarding") });
    setBusy(false);
    // Por seguridad la respuesta es la misma si el email ya existe: siempre "revisa tu correo"
    if (error && error.status !== 422 && error.code !== "USER_ALREADY_EXISTS") return setError(authErrorMessage(error));
    router.push(`/check-email?email=${encodeURIComponent(form.email)}`);
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <h1 className="font-display text-4xl leading-tight">Crear cuenta</h1>
      <div className="space-y-1.5">
        <Label htmlFor="name">Nombre</Label>
        <Input id="name" required maxLength={50} autoComplete="name" value={form.name} onChange={set("name")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" required autoComplete="email" value={form.email} onChange={set("email")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Contraseña</Label>
        <Input id="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={form.password} onChange={set("password")} />
        <p className="text-xs text-muted-foreground">Al menos 12 caracteres. Una frase larga es más segura que símbolos raros.</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Creando…" : "Crear cuenta"}
      </Button>
      {google && (
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={() => void authClient.signIn.social({ provider: "google", callbackURL: webUrl("/"), newUserCallbackURL: webUrl("/onboarding"), errorCallbackURL: webUrl("/register") }).then(({ error }) => error && setError("El registro con Google no está disponible ahora"))}
        >
          Registrarme con Google
        </Button>
      )}
      <p className="text-center text-xs text-muted-foreground">
        Al registrarte aceptas los <Link href="/terminos" className="underline">Términos de uso</Link> y la <Link href="/privacidad" className="underline">Política de privacidad</Link>.
      </p>
      <p className="text-center text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </form>
  );
}
