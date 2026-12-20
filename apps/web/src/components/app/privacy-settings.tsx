"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { ArcoRequest, ArcoRight, PrivacySettings } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export const ARCO_LABELS: Record<ArcoRight, string> = {
  access: "Acceso: saber qué datos tienen de mí",
  rectification: "Rectificación: corregir datos inexactos",
  cancellation: "Cancelación: eliminar mis datos",
  opposition: "Oposición: que no usen mis datos para un fin concreto",
  revocation: "Revocar mi consentimiento",
};

export const ARCO_STATUS: Record<ArcoRequest["status"], string> = {
  pending: "Recibida",
  in_progress: "En revisión",
  resolved: "Resuelta",
  rejected: "Rechazada",
};

const PURPOSES: Record<PrivacySettings["consents"][number]["purpose"], string> = {
  terms_privacy: "Términos y Aviso de privacidad",
  age: "Mayoría de edad",
  secondary_email: "Novedades por correo",
  personalization: "Recomendaciones personalizadas",
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });

/**
 * Ajustes de privacidad (LFPDPPP): finalidades secundarias, oposición al
 * perfilado, descarga de mis datos y solicitudes de derechos ARCO.
 */
export function PrivacySection() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["privacy"], queryFn: () => api<PrivacySettings>("/api/me/consents") });
  const requests = useQuery({ queryKey: ["arco"], queryFn: () => api<{ items: ArcoRequest[] }>("/api/me/arco") });
  const [right, setRight] = useState<ArcoRight>("access");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  async function setPref(body: Partial<Pick<PrivacySettings, "secondaryEmail" | "personalization">>) {
    try {
      qc.setQueryData(["privacy"], await api<PrivacySettings>("/api/me/consents", { method: "PUT", body }));
      if (body.personalization !== undefined) await qc.invalidateQueries({ queryKey: ["feed"] });
      toast.success("Preferencia guardada");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function download() {
    setBusy(true);
    try {
      const data = await api<unknown>("/api/me/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `sonora-mis-datos-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/me/arco", { method: "POST", body: { right, details } });
      setDetails("");
      await qc.invalidateQueries({ queryKey: ["arco"] });
      toast.success("Solicitud enviada. Te responderemos en un máximo de 20 días hábiles.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const s = settings.data;
  return (
    <section id="privacidad" data-nav="Privacidad" className="scroll-mt-40 space-y-6 rounded-[28px] p-6 glass" aria-labelledby="privacidad-titulo">
      <h2 id="privacidad-titulo" className="font-display text-3xl">
        Privacidad y tus datos
      </h2>
      <p className="text-sm text-white/70">
        Tus derechos según la Ley Federal de Protección de Datos Personales en Posesión de los Particulares. Detalles en el{" "}
        <Link href="/privacidad" className="underline">
          Aviso de privacidad
        </Link>
        .
      </p>

      {settings.isError && <p role="alert">{errorMessage(settings.error)}</p>}
      {s && (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <Label htmlFor="pref-personalization" className="block text-sm font-normal">
              <span className="block font-semibold">Recomendaciones personalizadas</span>
              <span className="text-white/65">«Para ti» y «Personas que quizá conozcas» usan tus gustos y tu actividad. Si lo desactivas, te opones a ese uso: el muro solo ordena por popularidad y novedad, y borramos lo calculado sobre ti.</span>
            </Label>
            <Switch id="pref-personalization" checked={s.personalization} onCheckedChange={(v) => void setPref({ personalization: v })} />
          </div>
          <div className="flex items-start justify-between gap-4">
            <Label htmlFor="pref-email" className="block text-sm font-normal">
              <span className="block font-semibold">Novedades por correo (finalidad secundaria)</span>
              <span className="text-white/65">Opcional. Los correos necesarios (verificación, seguridad) se envían siempre.</span>
            </Label>
            <Switch id="pref-email" checked={s.secondaryEmail} onCheckedChange={(v) => void setPref({ secondaryEmail: v })} />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="font-semibold">Descargar mis datos (derecho de Acceso)</h3>
        <p className="text-sm text-white/65">Un archivo JSON con tu cuenta, publicaciones, actividad, consentimientos y solicitudes.</p>
        <Button variant="secondary" disabled={busy} onClick={() => void download()}>
          Descargar mis datos
        </Button>
      </div>

      <form onSubmit={(e) => void sendRequest(e)} className="space-y-3">
        <h3 className="font-semibold">Ejercer un derecho ARCO</h3>
        <p className="text-sm text-white/65">
          Responderemos en un máximo de 20 días hábiles. Como ya iniciaste sesión, tu identidad queda verificada. También puedes escribir a privacidad@kikisait0.me.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="arco-right">Derecho</Label>
          <select id="arco-right" value={right} onChange={(e) => setRight(e.target.value as ArcoRight)} className="h-11 w-full rounded-xl border border-white/15 bg-transparent px-3 text-sm">
            {(Object.keys(ARCO_LABELS) as ArcoRight[]).map((r) => (
              <option key={r} value={r} className="bg-neutral-900">
                {ARCO_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="arco-details">Qué necesitas</Label>
          <Textarea id="arco-details" required minLength={10} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Describe tu solicitud (al menos 10 caracteres)" />
        </div>
        <Button type="submit" disabled={busy || details.trim().length < 10}>
          Enviar solicitud
        </Button>
      </form>

      {!!requests.data?.items.length && (
        <div className="space-y-2">
          <h3 className="font-semibold">Mis solicitudes</h3>
          <ul className="space-y-2">
            {requests.data.items.map((r) => (
              <li key={r.id} className="rounded-xl bg-white/[0.04] p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">{ARCO_LABELS[r.right].split(":")[0]}</span>
                  <span>
                    {ARCO_STATUS[r.status]}
                    {r.status === "pending" || r.status === "in_progress" ? `, plazo: ${fmt(r.dueAt)}` : ""}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-white/70">{r.details}</p>
                {r.response && <p className="mt-2 border-l-2 border-white/40 pl-3">{r.response}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!!s?.consents.length && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Historial de consentimientos</summary>
          <ul className="mt-2 space-y-1 text-white/70">
            {s.consents.map((c, i) => (
              <li key={i}>
                {fmt(c.createdAt)}: {PURPOSES[c.purpose]}, {c.granted ? "aceptado" : "retirado"} (versión {c.documentVersion})
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
