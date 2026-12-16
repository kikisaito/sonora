"use client";

import { useState } from "react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const REASONS = [
  { value: "spam", label: "Spam o publicidad" },
  { value: "offensive", label: "Contenido ofensivo" },
  { value: "impersonation", label: "Suplantación de identidad" },
  { value: "copyright", label: "Derechos de autor" },
  { value: "underage", label: "Es menor de edad" },
] as const;

export function ReportDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: { postId: string } | { userId: string };
}) {
  const [reason, setReason] = useState<(typeof REASONS)[number]["value"]>("spam");
  const [sending, setSending] = useState(false);

  async function send() {
    setSending(true);
    try {
      await api("/api/reports", { method: "POST", body: { ...target, reason } });
      toast.success("Gracias. El equipo lo revisará.");
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reportar</DialogTitle>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm text-muted-foreground">¿Qué está pasando?</legend>
          {REASONS.map((r) => (
            <label key={r.value} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 has-[:checked]:border-primary">
              <input type="radio" name="reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="accent-[var(--brand)]" />
              {r.label}
            </label>
          ))}
        </fieldset>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => void send()} disabled={sending}>
            Enviar reporte
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
