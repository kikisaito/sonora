"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, LockIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { Badge, BadgeProgress, MyBadges as MyBadgesData } from "@/lib/types";
import { useMe } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Una chapa del catálogo fijo de /chapas (servida desde la propia web; ver NOTICE sobre su origen). */
export function Chapa({ art, size = 40, dim = false, className = "" }: { art: string; size?: number; dim?: boolean; className?: string }) {
  return (
    <img
      src={`/chapas/${encodeURIComponent(art)}.webp`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className={`shrink-0 rounded-full ${dim ? "opacity-35 grayscale" : ""} ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function useMyBadges(enabled: boolean) {
  return useQuery({ queryKey: ["my-badges"], queryFn: () => api<MyBadgesData>("/api/me/badges"), enabled, staleTime: 60_000 });
}

/** Insignias de un perfil, cada una con su chapa; en el propio, un botón para verlas todas. */
export function BadgeRow({ badges, isMe }: { badges: Badge[]; isMe: boolean }) {
  // Desde la notificación «Ganaste la insignia…» se llega con ?insignias=1
  const params = useSearchParams();
  const fromNotice = isMe && params.has("insignias");
  const [state, setOpen] = useState<boolean | null>(null);
  const open = state ?? fromNotice;
  if (!badges.length && !isMe) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      {badges.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-1.5" aria-label="Insignias">
          {badges.map((b) => (
            <li key={b.id} title={b.description} className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-[13px] font-semibold ${b.kind === "role" ? "bg-white text-black" : "bg-white/[0.07] text-white"}`}>
              <Chapa art={b.art} size={22} />
              {b.label}
              <span className="sr-only">: {b.description}</span>
            </li>
          ))}
        </ul>
      )}
      {isMe && (
        <>
          <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-white/65 underline-offset-4 hover:text-white hover:underline">
            {badges.length ? "Ver todas las insignias y elegir sus chapas" : "Gana insignias compartiendo música"}
          </button>
          <MyBadges open={open} onOpenChange={setOpen} />
        </>
      )}
    </div>
  );
}

function fecha(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "";
}

/** Todas mis insignias; en las que tengo puedo cambiar la chapa (solo del catálogo). */
export function MyBadges({ open, onOpenChange, startWith = null }: { open: boolean; onOpenChange: (o: boolean) => void; startWith?: string | null }) {
  const qc = useQueryClient();
  const q = useMyBadges(open);
  const [picking, setPicking] = useState<string | null>(startWith);
  const [busy, setBusy] = useState(false);
  const all = q.data?.badges ?? [];
  const got = all.filter((b) => b.earned).length;
  const current = all.find((b) => b.id === picking && b.earned) ?? null;

  async function choose(b: BadgeProgress, art: string) {
    setBusy(true);
    try {
      await api("/api/me/badges/art", { method: "PUT", body: { badge: b.id, art } });
      await Promise.all([qc.invalidateQueries({ queryKey: ["my-badges"] }), qc.invalidateQueries({ queryKey: ["profile"] })]);
      setPicking(null);
      toast.success(`Chapa de ${b.label} cambiada`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setPicking(null);
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        {current ? (
          <>
            <DialogHeader>
              <DialogTitle>Chapa de {current.label}</DialogTitle>
              <DialogDescription>Elige una del catálogo de Sonora.</DialogDescription>
            </DialogHeader>
            <ul className="grid grid-cols-4 gap-3 sm:grid-cols-6" aria-label="Catálogo de chapas">
              {q.data?.catalog.map((c) => {
                const active = c.id === current.art;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void choose(current, c.id)}
                      aria-pressed={active}
                      aria-label={c.label}
                      title={c.label}
                      className={`relative grid w-full place-items-center rounded-full p-1 ${active ? "ring-2 ring-white" : "hover:bg-white/10"}`}
                    >
                      <Chapa art={c.id} size={64} className="aspect-square h-auto w-full" />
                      {active && (
                        <span className="absolute bottom-0 right-0 grid size-5 place-items-center rounded-full bg-white text-black">
                          <CheckIcon className="size-3.5" />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            <Button variant="secondary" onClick={() => setPicking(null)}>
              Volver
            </Button>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Tus insignias</DialogTitle>
              <DialogDescription>
                {q.isSuccess ? `Tienes ${got} de ${all.length}. ` : ""}Se ganan compartiendo música y aportando a la comunidad. Toca una que tengas para cambiar su chapa.
              </DialogDescription>
            </DialogHeader>
            {q.isError && <p role="alert">{errorMessage(q.error)}</p>}
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {all.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    disabled={!b.earned}
                    onClick={() => setPicking(b.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ${b.earned ? "bg-white/[0.07] hover:bg-white/10" : "cursor-default bg-white/[0.04] text-white/55"}`}
                  >
                    <span className="relative">
                      <Chapa art={b.art} size={48} dim={!b.earned} />
                      {!b.earned && (
                        <span className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-black/80">
                          <LockIcon className="size-3" />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{b.label}</span>
                      <span className="block text-sm">{b.earned ? b.description : (b.hint ?? b.description)}</span>
                      {b.earnedAt && <span className="block text-xs text-white/55">Desde el {fecha(b.earnedAt)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-white/65">Socio, Fundador, Artista y Colaborador las da el equipo de Sonora.</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Aviso «¡Nueva insignia!»: aparece al entrar cuando conseguiste una y no la
 * has visto. Se comprueba al cargar y al volver a la pestaña.
 */
export function NewBadgeNotice() {
  const qc = useQueryClient();
  const me = useMe().data;
  const q = useMyBadges(Boolean(me?.onboarded));
  const unseen = q.data?.unseen ?? [];
  const [choosing, setChoosing] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  async function seen() {
    setDismissed(true);
    try {
      await api("/api/me/badges/seen", { method: "POST" });
    } finally {
      await qc.invalidateQueries({ queryKey: ["my-badges"] });
      setDismissed(false);
    }
  }

  if (choosing) {
    return <MyBadges open startWith={choosing} onOpenChange={(o) => !o && setChoosing(null)} />;
  }
  return (
    <Dialog open={unseen.length > 0 && !dismissed} onOpenChange={(o) => !o && void seen()}>
      <DialogContent className="text-center sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-center font-display text-3xl">{unseen.length > 1 ? "¡Nuevas insignias!" : "¡Nueva insignia!"}</DialogTitle>
          <DialogDescription className="text-center">Se ven en tu perfil. Puedes elegir la chapa de cada una.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-3">
          {unseen.map((b) => (
            <li key={b.id} className="flex flex-col items-center gap-2">
              <Chapa art={b.art} size={unseen.length > 1 ? 72 : 120} />
              <div className="font-semibold">{b.label}</div>
              <div className="text-sm text-white/70">{b.description}</div>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <Button
            onClick={() => {
              const first = unseen[0]!.id;
              void seen();
              setChoosing(first);
            }}
          >
            Elegir su chapa
          </Button>
          <Button variant="secondary" onClick={() => void seen()}>
            ¡Genial!
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
