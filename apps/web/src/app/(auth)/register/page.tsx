"use client";

import { webUrl } from "@/lib/api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { useGoogleSignIn } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  // Sin premarcar: no se recoge ningún dato sin haber leído el aviso (LFPDPPP)
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const google = useGoogleSignIn();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!accept) return setError("Debes aceptar los Términos de uso y el Aviso de privacidad");
    if (form.password.length < 12) return setError("La contraseña debe tener al menos 12 caracteres");
    setBusy(true);
    setError("");
    const { error } = await authClient.signUp.email({ ...form, callbackURL: webUrl("/onboarding") });
    setBusy(false);
    // Por seguridad la respuesta es la misma si el email ya existe: siempre "revisa tu correo"
    if (error && error.status !== 422 && error.code !== "USER_ALREADY_EXISTS") return setError(authErrorMessage(error));
    // El correo NUNCA va en la URL (quedaría en el historial, los logs y el Referer):
    // la pantalla siguiente lo lee de la sesión de esta pestaña.
    sessionStorage.setItem("sonora:pending-email", form.email);
    router.push("/check-email");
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
        <PasswordInput id="password" required minLength={12} maxLength={128} autoComplete="new-password" value={form.password} onChange={set("password")} />
        <p className="text-xs text-muted-foreground">Al menos 12 caracteres. Una frase larga es más segura que símbolos raros.</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} required className="mt-1 size-4 accent-white" />
        <span>
          He leído y acepto los{" "}
          <Link href="/terminos" target="_blank" className="underline">
            Términos de uso
          </Link>{" "}
          y el{" "}
          <Link href="/privacidad" target="_blank" className="underline">
            Aviso de privacidad
          </Link>
          .
        </span>
      </label>
      <Button type="submit" className="w-full" disabled={busy || !accept}>
        {busy ? "Creando…" : "Crear cuenta"}
      </Button>
      {google && (
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          disabled={!accept}
          onClick={() => void authClient.signIn.social({ provider: "google", callbackURL: webUrl("/"), newUserCallbackURL: webUrl("/onboarding"), errorCallbackURL: webUrl("/register") }).then(({ error }) => error && setError("El registro con Google no está disponible ahora"))}
        >
          Registrarme con Google
        </Button>
      )}
      {/* Aviso de privacidad simplificado, en el punto de recogida de los datos */}
      <p className="text-xs leading-relaxed text-muted-foreground">
        <strong>Aviso de privacidad simplificado.</strong> El responsable de Sonora usa tu nombre, correo y contraseña (guardada solo como huella cifrada) para crear tu
        cuenta y darte el servicio. Al terminar el registro podrás aceptar, de forma opcional, recibir novedades por correo. Puedes ejercer tus derechos ARCO desde Ajustes o
        en privacidad@kikisait0.me. Consulta el{" "}
        <Link href="/privacidad" className="underline">
          Aviso de privacidad integral
        </Link>
        .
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
