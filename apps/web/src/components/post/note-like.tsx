"use client";

import { useState } from "react";
import { Music2Icon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { CommentView } from "@/lib/types";

let ctx: AudioContext | null = null;

/**
 * Un «pling» corto y suave (≈ 0,35 s): dos notas de marimba sintetizadas con
 * Web Audio, sin archivos. Solo suena al dar la nota, nunca al quitarla.
 */
export function playNoteSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.18;
    out.connect(ctx.destination);
    // Mi6 y luego Si6: una quinta hacia arriba, suena a «acierto»
    [
      [1318.5, 0],
      [1975.5, 0.07],
    ].forEach(([freq, at]) => {
      const start = t0 + at!;
      for (const [mult, level] of [
        [1, 1],
        [4, 0.12],
      ] as const) {
        const osc = ctx!.createOscillator();
        const g = ctx!.createGain();
        osc.type = "sine";
        osc.frequency.value = freq! * mult;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(level, start + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, start + (mult === 1 ? 0.32 : 0.08));
        osc.connect(g).connect(out);
        osc.start(start);
        osc.stop(start + 0.35);
      }
    });
  } catch {
    // Sin audio (navegador antiguo o bloqueado): la nota se da igual
  }
}

/** «Me gusta» de un comentario: una nota musical pequeña que suena al darla. */
export function NoteLike({ comment }: { comment: CommentView }) {
  const [liked, setLiked] = useState(comment.likedByMe);
  const [count, setCount] = useState(comment.likes);
  const [pop, setPop] = useState(0);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (busy) return;
    const next = !liked;
    // Al instante (optimista); si falla, se deshace
    setLiked(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    if (next) {
      playNoteSound();
      setPop((n) => n + 1);
    }
    setBusy(true);
    try {
      const r = await api<{ likes: number; likedByMe: boolean }>(`/api/comments/${comment.id}/like`, { method: next ? "POST" : "DELETE" });
      setCount(r.likes);
      setLiked(r.likedByMe);
    } catch (e) {
      setLiked(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-pressed={liked}
      aria-label={liked ? `Quitar tu nota (${count})` : `Dar una nota a este comentario (${count})`}
      className={`relative inline-flex items-center gap-1 text-xs font-semibold ${liked ? "text-white" : "text-white/65 hover:text-white"}`}
    >
      <span className="relative grid size-5 place-items-center">
        <Music2Icon key={pop} className={`size-3.5 ${liked ? "fill-current" : ""} ${pop && liked ? "animate-[note-pop_420ms_cubic-bezier(.2,1.6,.4,1)]" : ""}`} />
        {pop > 0 && liked && (
          <Music2Icon key={`f${pop}`} aria-hidden className="pointer-events-none absolute size-3 animate-[note-float_700ms_ease-out_forwards] fill-current opacity-0" />
        )}
      </span>
      {count > 0 && <span className="tabular-nums">{count}</span>}
    </button>
  );
}
