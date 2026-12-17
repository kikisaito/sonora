"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Music2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { TrackSearchResult } from "@/lib/types";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { TrackPicker } from "./track-picker";
import { cover } from "@/lib/cover";

/** Publicar un estado de 24 h, con una canción opcional. */
export function StatusDialog({ open, onClose, username }: { open: boolean; onClose: () => void; username: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [song, setSong] = useState<TrackSearchResult | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function publish() {
    setBusy(true);
    try {
      await api("/api/me/status", {
        method: "PUT",
        body: { text: text.trim() || null, track: song ? { provider: song.provider, providerTrackId: song.providerTrackId } : undefined },
      });
      await qc.invalidateQueries({ queryKey: ["space", username] });
      toast.success("Estado publicado");
      onClose();
      setText("");
      setSong(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-5 p-6 sm:max-w-md">
        <DialogTitle className="font-display text-2xl">Tu estado</DialogTitle>
        <p className="-mt-3 text-sm text-white/65">Cuenta qué haces mientras escuchas, comparte solo la canción que suena o las dos cosas. Desaparece a las 24 horas.</p>
        {picking ? (
          <TrackPicker
            onPick={(t) => {
              setSong(t);
              setPicking(false);
            }}
          />
        ) : (
          <>
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={80}
              placeholder="Por ejemplo: cocinando con salsa de fondo"
              className="h-12 w-full rounded-2xl bg-white/[0.07] px-4 outline-none placeholder:text-white/55 focus-visible:ring-2 focus-visible:ring-white/50"
            />
            {song ? (
              <div className="flex items-center gap-3 rounded-2xl bg-white/[0.07] p-2">
                {song.coverUrl && <img src={cover(song.coverUrl, 250)} alt="" className="size-11 rounded-xl object-cover" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{song.title}</span>
                  <span className="block truncate text-sm text-white/65">{song.artistNames.join(", ")}</span>
                </span>
                <button type="button" aria-label="Quitar canción" onClick={() => setSong(null)} className="grid size-9 place-items-center rounded-full hover:bg-white/10">
                  <XIcon className="size-4" />
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setPicking(true)} className="inline-flex h-11 items-center gap-2 self-start rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/15">
                <Music2Icon className="size-4" /> Añadir la canción que suena
              </button>
            )}
            <button type="button" disabled={(!text.trim() && !song) || busy} onClick={() => void publish()} className="h-12 rounded-full bg-white font-semibold text-black disabled:opacity-40">
              {busy ? "Publicando…" : "Publicar estado"}
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
