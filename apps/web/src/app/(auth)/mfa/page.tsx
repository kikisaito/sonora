"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { safeNext } from "@/lib/api";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Segundo paso del login cuando la cuenta tiene MFA. */
function MfaForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [mode, setMode] = useState<"totp" | "backup">("totp");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } =
      mode === "totp"
        ? await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, "") })
        : await authClient.twoFactor.verifyBackupCode({ code: code.trim() });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    await qc.invalidateQueries({ queryKey: ["me"] });
    router.replace(next);
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <h1 className="font-display text-4xl leading-tight">Verificación en dos pasos</h1>
      <p className="text-sm text-muted-foreground">
        {mode === "totp" ? "Escribe el código de 6 dígitos de tu app autenticadora." : "Escribe uno de tus códigos de respaldo (cada uno sirve una vez)."}
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="code">{mode === "totp" ? "Código" : "Código de respaldo"}</Label>
        <Input
          id="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={mode === "totp" ? "numeric" : "text"}
          pattern={mode === "totp" ? "[0-9 ]{6,7}" : undefined}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="text-center text-lg tracking-widest"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        Verificar
      </Button>
      <button type="button" className="w-full text-center text-sm text-muted-foreground hover:underline" onClick={() => setMode(mode === "totp" ? "backup" : "totp")}>
        {mode === "totp" ? "Usar un código de respaldo" : "Usar la app autenticadora"}
      </button>
    </form>
  );
}

export default function MfaPage() {
  return (
    <Suspense>
      <MfaForm />
    </Suspense>
  );
}
