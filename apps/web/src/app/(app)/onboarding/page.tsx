"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useGenres, useMe } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Último paso del registro: @usuario, al menos 3 géneros y aceptar las políticas. */
export default function OnboardingPage() {
  const me = useMe();
  const genres = useGenres();
  const router = useRouter();
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [available, setAvailable] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me.data?.onboarded) router.replace("/");
  }, [me.data, router]);

  const candidate = username.trim().toLowerCase();
  const validFormat = /^[a-z0-9_.]{3,30}$/.test(candidate);
  useEffect(() => {
    if (!validFormat) return;
    const u = candidate;
    const t = setTimeout(() => {
      api<{ available: boolean }>(`/api/me/username?u=${encodeURIComponent(u)}`).then((r) => setAvailable(r.available)).catch(() => setAvailable(null));
    }, 350);
    return () => clearTimeout(t);
  }, [candidate, validFormat]);
  const availability = validFormat ? available : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/me/onboarding", { method: "POST", body: { username, genreIds: selected, acceptTerms: accept } });
      await qc.invalidateQueries({ queryKey: ["me"] });
      router.replace("/");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < 10 ? [...s, id] : s));

  return (
    <form onSubmit={(e) => void submit(e)} className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="font-display text-5xl leading-[0.95] tracking-tight">Bienvenido a Sonora</h1>
        <p className="text-muted-foreground">Dos cosas y empezamos.</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="username">Elige tu @usuario</Label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
          <Input id="username" required className="pl-7" value={username} maxLength={30} onChange={(e) => setUsername(e.target.value.toLowerCase())} />
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {availability === true ? "✓ Disponible" : availability === false ? "✗ No disponible" : "3–30 caracteres: letras, números, _ o ."}
        </p>
      </div>

      <div className="space-y-3">
        <Label>¿Qué música te gusta? Elige al menos 3</Label>
        <div className="flex flex-wrap gap-2">
          {genres.data?.map((g) => {
            const on = selected.includes(g.id);
            return (
              <button
                type="button"
                key={g.id}
                aria-pressed={on}
                onClick={() => toggle(g.id)}
                className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}
              >
                {on && <CheckIcon className="size-3.5" />} {g.name}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{selected.length} elegidos</p>
      </div>

      <label className="flex items-start gap-3 text-sm">
        <Checkbox checked={accept} onCheckedChange={(v) => setAccept(v === true)} className="mt-0.5" />
        <span>
          Acepto los <Link href="/terminos" target="_blank" className="text-primary underline">Términos de uso</Link> y la{" "}
          <Link href="/privacidad" target="_blank" className="text-primary underline">Política de privacidad</Link>.
        </span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full rounded-full" disabled={busy || selected.length < 3 || !accept || availability === false}>
        Empezar a descubrir
      </Button>
    </form>
  );
}
