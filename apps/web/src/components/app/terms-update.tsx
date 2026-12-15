"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { LEGAL } from "@/lib/legal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * Cambios al Aviso de privacidad o los Términos: se avisa dentro de la app y
 * hay que aceptar la versión nueva para seguir (queda registrado con fecha,
 * IP cifrada y versión). No se puede cerrar sin decidir.
 */
export function TermsUpdateDialog() {
  const me = useMe();
  const qc = useQueryClient();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = !!me.data?.onboarded && !!me.data.mustAcceptTerms;

  async function accept() {
    setBusy(true);
    try {
      await api("/api/me/terms", { method: "POST" });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open}>
      <DialogContent className="gap-4 p-6 sm:max-w-md [&>button]:hidden" onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogTitle className="font-display text-2xl">Actualizamos nuestros documentos</DialogTitle>
        <DialogDescription className="text-white/70">
          Publicamos la versión {LEGAL.version} del Aviso de privacidad y de los Términos de uso. Léelos y acéptalos para seguir usando Sonora.
        </DialogDescription>
        <ul className="space-y-1 text-sm">
          <li>
            <Link href="/privacidad" target="_blank" className="underline">
              Aviso de privacidad
            </Link>
          </li>
          <li>
            <Link href="/terminos" target="_blank" className="underline">
              Términos de uso
            </Link>
          </li>
        </ul>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-1 size-4 accent-white" />
          <span>He leído y acepto la versión {LEGAL.version} de ambos documentos.</span>
        </label>
        <p className="text-xs text-white/65">
          Si no estás de acuerdo, puedes descargar tus datos o borrar tu cuenta en Ajustes, o escribir a {LEGAL.privacyEmail}.
        </p>
        {/* Dentro de un div: [&>button]:hidden oculta solo la X de cerrar */}
        <div>
          <Button className="w-full" disabled={!checked || busy} onClick={() => void accept()}>
            Aceptar y continuar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
