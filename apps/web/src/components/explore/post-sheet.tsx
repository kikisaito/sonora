"use client";

import { play as playSound } from "@/lib/sounds";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BookmarkIcon, HeartIcon, PauseIcon, PlayIcon, Repeat2Icon, Share2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { usePlayerMode } from "@/lib/hooks";
import type { PostView } from "@/lib/types";
import { PostMedia } from "@/components/post/post-media";
import { usePlayer } from "@/stores/player";
import { UserAvatar } from "@/components/app/user-avatar";
import { EmbedPlayer } from "@/components/post/embed-player";
import { PostText } from "@/components/post/post-text";
import { cover } from "@/lib/cover";

/**
 * Detalle de un post sobre el lienzo: la portada ocupa el centro y, detrás,
 * la misma portada desenfocada hace de degradado para el vidrio.
 * Acciones: escuchar, guardar (botón principal, como en la referencia),
 * me gusta y compartir.
 */
export function PostSheet({ post: initial, onClose }: { post: PostView; onClose: () => void }) {
  const [post, setPost] = useState(initial);
  const mode = usePlayerMode();
  const { current, playing, play } = usePlayer();
  const isPlaying = current?.id === post.id && playing;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function toggle(kind: "like" | "save" | "repost") {
    const flag = kind === "like" ? "liked" : kind === "save" ? "saved" : "reposted";
    const on = post.viewer[flag];
    // Guardar y compartir avisan con un toast (que ya suena); el me gusta suena aquí
    if (kind === "like") playSound(on ? "undo" : "like");
    setPost((p) => ({
      ...p,
      viewer: { ...p.viewer, [flag]: !on },
      stats:
        kind === "like"
          ? { ...p.stats, likes: p.stats.likes + (on ? -1 : 1) }
          : kind === "repost"
            ? { ...p.stats, reposts: Math.max(0, p.stats.reposts + (on ? -1 : 1)) }
            : p.stats,
    }));
    try {
      await api(`/api/posts/${post.id}/${kind}`, { method: on ? "DELETE" : "POST" });
      if (kind === "save") toast.success(on ? "Quitado de guardados" : "Guardado");
      if (kind === "repost") toast.success(on ? "Quitado de tus reposts" : "Compartido en tu perfil");
    } catch (e) {
      setPost(initial);
      toast.error(errorMessage(e));
    }
  }

  async function share() {
    const url = new URL(`/p/${post.shortId}`, window.location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: post.song.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Enlace copiado");
      }
    } catch {
      // compartir cancelado
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={`${post.song.title}, de ${post.song.artists.map((a) => a.name).join(", ")}`} className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6">
      {/* Fondo: la portada desenfocada, oscurecida */}
      <button type="button" aria-label="Cerrar" onClick={onClose} className="absolute inset-0 cursor-default bg-black/70">
        {post.imageUrl && <img src={cover(post.imageUrl, 250)} alt="" className="h-full w-full scale-125 object-cover opacity-60 blur-3xl" />}
      </button>

      <div className="relative grid grid-cols-1 max-h-full w-full max-w-4xl overflow-hidden rounded-[28px] glass-strong md:grid-cols-[1.1fr_1fr]">
        <div className="relative bg-black/30">
          {post.imageUrl || post.videoUrl || post.gif ? (
            <PostMedia post={post} imageAlt={`Portada de ${post.song.title}`} className="h-full max-h-[52vh] w-full object-cover md:max-h-[78vh]" />
          ) : (
            <div className="aurora aspect-square" />
          )}
        </div>

        <div className="flex min-h-0 flex-col gap-5 overflow-y-auto p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/song/${post.song.id}`} className="font-display block text-3xl leading-[1.02] hover:underline">
                {post.song.title}
              </Link>
              <p className="mt-1 text-white/70">
                {post.song.artists.map((a, i) => (
                  <span key={a.id}>
                    {i > 0 && ", "}
                    <Link href={`/artist/${a.id}`} className="hover:text-white">
                      {a.name}
                    </Link>
                  </span>
                ))}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
              <XIcon className="size-4" />
            </button>
          </div>

          {post.description && (
            <div className="rounded-2xl bg-white/[0.07] p-4 leading-relaxed">
              <PostText post={post} />
            </div>
          )}

          {mode === "embed" && post.source?.embedUrl && <EmbedPlayer url={post.source.embedUrl} title={post.song.title} postId={post.id} compact />}

          <Link href={`/@${post.author.username}`} className="flex items-center gap-3 text-sm text-white/70 hover:text-white">
            <UserAvatar name={post.author.displayName} url={post.author.avatarUrl} size={32} />
            <span>
              Lo compartió <span className="font-semibold text-white">{post.author.displayName}</span>
            </span>
          </Link>

          {post.source && (
            <p className="text-xs text-white/55">
              {mode === "embed" ? "Reproductor de " : "Vista previa de "}
              {post.source.provider === "itunes" ? "Apple Music (cortesía de iTunes)" : "Deezer"}.{" "}
              {post.source.url && (
                <a href={post.source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
                  Escúchala completa
                </a>
              )}
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
            {mode === "preview" && (
              <button
                type="button"
                onClick={() => void play(post, [post])}
                className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-black active:scale-95"
              >
                {isPlaying ? <PauseIcon className="size-4 fill-current" /> : <PlayIcon className="size-4 fill-current" />}
                {isPlaying ? "Pausar" : "Escuchar"}
              </button>
            )}
            <button
              type="button"
              data-sound
              onClick={() => void toggle("save")}
              aria-pressed={post.viewer.saved}
              className={`inline-flex h-12 items-center gap-2 rounded-full px-6 font-semibold active:scale-95 ${mode === "preview" ? "bg-white/10 hover:bg-white/15" : "bg-white text-black"}`}
            >
              <BookmarkIcon className="size-4" fill={post.viewer.saved ? "currentColor" : "none"} />
              {post.viewer.saved ? "Guardado" : "Guardar"}
            </button>
            <button
              type="button"
              data-sound
              onClick={() => void toggle("like")}
              aria-pressed={post.viewer.liked}
              aria-label="Me gusta"
              className="inline-flex h-12 items-center gap-1.5 rounded-full bg-white/10 px-4 tabular-nums hover:bg-white/15"
            >
              <HeartIcon className="size-4" fill={post.viewer.liked ? "currentColor" : "none"} />
              {post.stats.likes}
            </button>
            {(post.viewer.canRepost || post.viewer.reposted) && (
              <button
                type="button"
                data-sound
                onClick={() => void toggle("repost")}
                aria-pressed={post.viewer.reposted}
                aria-label={post.viewer.reposted ? "Quitar de tus reposts" : "Compartir en tu perfil"}
                title={post.viewer.reposted ? "Quitar de tus reposts" : "Compartir en tu perfil"}
                className="inline-flex h-12 items-center gap-1.5 rounded-full bg-white/10 px-4 tabular-nums hover:bg-white/15"
              >
                <Repeat2Icon className={`size-4 ${post.viewer.reposted ? "stroke-[2.6]" : ""}`} />
                {post.stats.reposts}
              </button>
            )}
            <button type="button" onClick={() => void share()} aria-label="Compartir" className="grid size-12 place-items-center rounded-full bg-white/10 hover:bg-white/15">
              <Share2Icon className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
