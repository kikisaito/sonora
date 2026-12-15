"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError, safeNext, webUrl } from "@/lib/api";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { useGoogleSignIn } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deactivated, setDeactivated] = useState(false);
  const google = useGoogleSignIn();

  async function afterLogin() {
    try {
      await api("/api/me");
      await qc.invalidateQueries({ queryKey: ["me"] });
      router.replace(next);
    } catch (e) {
      // Sesión válida pero cuenta no activa: puede estar desactivada (recuperable 30 días)
      if (e instanceof ApiError && e.status === 401) setDeactivated(true);
      else setError("No se pudo cargar tu cuenta");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await authClient.signIn.email({ email, password });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) return router.push(`/mfa?next=${encodeURIComponent(next)}`);
    await afterLogin();
  }

  async function signInWithPasskey() {
    setError("");
    const res = await authClient.signIn.passkey();
    if (res?.error) return setError("code" in res.error && res.error.code === "AUTH_CANCELLED" ? "" : "No se pudo entrar con la passkey");
    await afterLogin();
  }

  async function reactivate() {
    try {
      await api("/api/account/reactivate", { method: "POST" });
      setDeactivated(false);
      await afterLogin();
    } catch (e) {
      setError(e instanceof ApiError ? "Tu cuenta está suspendida o ya no se puede recuperar." : "No se pudo recuperar la cuenta");
      setDeactivated(false);
    }
  }

  if (deactivated) {
    return (
      <div className="space-y-4 text-center">
        <h1 className="font-display text-4xl leading-tight">Tu cuenta está desactivada</h1>
        <p className="text-sm text-muted-foreground">La borraste hace menos de 30 días. Puedes recuperarla tal como estaba.</p>
        <Button className="w-full" onClick={() => void reactivate()}>
          Recuperar mi cuenta
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => void authClient.signOut().then(() => setDeactivated(false))}>
          Cancelar
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <h1 className="font-display text-4xl leading-tight">Entrar</h1>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Contraseña</Label>
          <Link href="/forgot-password" className="text-xs text-muted-foreground hover:underline">
            ¿La olvidaste?
          </Link>
        </div>
        <PasswordInput id="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Entrando…" : "Entrar"}
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <Separator className="flex-1" /> o <Separator className="flex-1" />
      </div>
      {google && (
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={() => void authClient.signIn.social({ provider: "google", callbackURL: webUrl(next), newUserCallbackURL: webUrl("/onboarding"), errorCallbackURL: webUrl("/login") }).then(({ error }) => error && setError("El acceso con Google no está disponible ahora"))}
        >
          Continuar con Google
        </Button>
      )}
      <Button type="button" variant="ghost" className="w-full" onClick={() => void signInWithPasskey()}>
        Entrar con passkey
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        ¿No tienes cuenta?{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          Regístrate
        </Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
