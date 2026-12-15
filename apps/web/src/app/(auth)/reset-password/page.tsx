"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 12) return setError("La contraseña debe tener al menos 12 caracteres");
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    if (error) return setError(authErrorMessage(error));
    toast.success("Contraseña cambiada. Ya puedes entrar.");
    router.replace("/login");
  }

  if (!token) return <p className="text-center text-sm text-muted-foreground">El enlace no es válido o caducó.</p>;

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <h1 className="font-display text-4xl leading-tight">Nueva contraseña</h1>
      <div className="space-y-1.5">
        <Label htmlFor="password">Contraseña nueva</Label>
        <PasswordInput id="password" required minLength={12} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full">
        Guardar contraseña
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
