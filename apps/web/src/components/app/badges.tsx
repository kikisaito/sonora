"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AwardIcon,
  BadgeCheckIcon,
  CameraIcon,
  CodeIcon,
  FlagIcon,
  HandshakeIcon,
  LayoutGridIcon,
  type LucideIcon,
  MessageCircleIcon,
  Mic2Icon,
  Music2Icon,
  PaletteIcon,
  ShieldIcon,
  SparklesIcon,
  StarIcon,
  TextIcon,
  TrophyIcon,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Badge, BadgeProgress } from "@/lib/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const ICON: Record<string, LucideIcon> = {
  dev: CodeIcon,
  admin: ShieldIcon,
  socio: HandshakeIcon,
  fundador: FlagIcon,
  artista: Mic2Icon,
  colaborador: StarIcon,
  "perfil-completo": TrophyIcon,
  "con-cara": CameraIcon,
  "con-estilo": PaletteIcon,
  presentado: TextIcon,
  "con-himno": Music2Icon,
  curador: LayoutGridIcon,
  "primera-cancion": SparklesIcon,
  melomano: AwardIcon,
  conversador: MessageCircleIcon,
};

/** Estilo por tipo: las de rol en blanco sólido; las otorgadas con borde; las ganadas en vidrio. */
const LOOK: Record<Badge["kind"], string> = {
  role: "bg-white text-black",
  granted: "bg-white/10 text-white ring-1 ring-white/60",
  earned: "bg-white/[0.07] text-white/85",
};

function Chip({ b }: { b: Badge }) {
  const Icon = ICON[b.id] ?? BadgeCheckIcon;
  return (
    <li title={b.description} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ${LOOK[b.kind]}`}>
      <Icon className="size-3.5" aria-hidden />
      {b.label}
      <span className="sr-only">: {b.description}</span>
    </li>
  );
}

/** Insignias de un perfil; en el propio, un botón para ver cómo ganar las demás. */
export function BadgeRow({ badges, isMe }: { badges: Badge[]; isMe: boolean }) {
  const [open, setOpen] = useState(false);
  if (!badges.length && !isMe) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      {badges.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-1.5" aria-label="Insignias">
          {badges.map((b) => (
            <Chip key={b.id} b={b} />
          ))}
        </ul>
      )}
      {isMe && (
        <>
          <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-white/65 underline-offset-4 hover:text-white hover:underline">
            {badges.length ? "Ver todas las insignias" : "Gana insignias personalizando tu perfil"}
          </button>
          <MyBadges open={open} onOpenChange={setOpen} />
        </>
      )}
    </div>
  );
}

function MyBadges({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({ queryKey: ["my-badges"], queryFn: () => api<{ badges: BadgeProgress[] }>("/api/me/badges"), enabled: open });
  const all = q.data?.badges ?? [];
  const earned = all.filter((b) => b.earned).length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tus insignias</DialogTitle>
          <DialogDescription>
            {q.isSuccess ? `Tienes ${earned} de ${all.length}. ` : ""}Las de actividad se ganan solas al personalizar tu perfil y usar Sonora.
          </DialogDescription>
        </DialogHeader>
        {q.isError && <p role="alert">{errorMessage(q.error)}</p>}
        <ul className="space-y-2">
          {all.map((b) => {
            const Icon = ICON[b.id] ?? BadgeCheckIcon;
            return (
              <li key={b.id} className={`flex items-center gap-3 rounded-2xl p-3 ${b.earned ? "bg-white/[0.08]" : "bg-white/[0.03] text-white/55"}`}>
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${b.earned ? (b.kind === "role" ? "bg-white text-black" : "bg-white/15") : "bg-white/5"}`}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{b.label}</div>
                  <div className="text-sm">{b.earned ? b.description : (b.hint ?? b.description)}</div>
                </div>
                <span className="text-xs font-semibold">{b.earned ? "Conseguida" : "Pendiente"}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-white/60">Socio, Fundador, Artista y Colaborador las da el equipo de Sonora.</p>
      </DialogContent>
    </Dialog>
  );
}
