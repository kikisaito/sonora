"use client";

import { play as playSound } from "@/lib/sounds";
import Link from "next/link";
import { useState } from "react";
import { BookmarkIcon, HeartIcon, PauseIcon, PlayIcon, Repeat2Icon, Share2Icon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { usePlayerMode } from "@/lib/hooks";
import type { PostView } from "@/lib/types";
import { PostMedia } from "@/components/post/post-media";
import { usePlayer } from "@/stores/player";
import { UserAvatar } from "@/components/app/user-avatar";
import { EmbedPlayer } from "@/components/post/embed-player";
import { PostText } from "@/components/post/post-text";
import { SheetFrame } from "./sheet-frame";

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

  const hasVideo = !!post.videoUrl || post.media.some((m) => m.kind === "video");
  const listen = () => void play(post, [post]);

  return (
    <SheetFrame
      label={`${post.song.title}, de ${post.song.artists.map((a) => a.name).join(", ")}`}
      backdrop={post.imageUrl}
      onClose={onClose}
      media={
        <>
          {post.imageUrl || post.videoUrl || post.gif || post.media.length > 0 ? (
            <PostMedia post={post} imageAlt={`Portada de ${post.song.title}`} className="h-full max-h-[46vh] w-full object-cover md:max-h-[86vh]" />
          ) : (
            <div className="aurora aspect-square max-h-[46vh] w-full md:max-h-none" />
          )}
          {/* En el móvil, escuchar también desde la portada (en un vídeo estorbaría a sus controles) */}
          {mode === "preview" && !hasVideo && (
            <button
              type="button"
              onClick={listen}
              aria-label={isPlaying ? "Pausar" : "Escuchar"}
              className="absolute bottom-3 right-3 z-10 grid size-14 place-items-center rounded-full bg-white text-black md:hidden shadow-[0_10px_30px_rgba(0,0,0,.45)] active:scale-95"
            >
              {isPlaying ? <PauseIcon className="size-6 fill-current" /> : <PlayIcon className="ml-0.5 size-6 fill-current" />}
            </button>
          )}
        </>
      }
      actions={
        <>
          {mode === "preview" && (
            <button
              type="button"
              onClick={listen}
              className="inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 font-semibold text-black active:scale-95 md:flex-none"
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
            aria-label={post.viewer.saved ? "Guardado" : "Guardar"}
            className={`inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full font-semibold active:scale-95 ${mode === "preview" ? "w-12 bg-white/10 hover:bg-white/15 sm:w-auto sm:px-5" : "flex-1 bg-white px-5 text-black md:flex-none"}`}
          >
            <BookmarkIcon className="size-4" fill={post.viewer.saved ? "currentColor" : "none"} />
            <span className={mode === "preview" ? "hidden sm:inline" : ""}>{post.viewer.saved ? "Guardado" : "Guardar"}</span>
          </button>
          <button
            type="button"
            data-sound
            onClick={() => void toggle("like")}
            aria-pressed={post.viewer.liked}
            aria-label="Me gusta"
            className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3.5 tabular-nums hover:bg-white/15"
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
              className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3.5 tabular-nums hover:bg-white/15"
            >
              <Repeat2Icon className={`size-4 ${post.viewer.reposted ? "stroke-[2.6]" : ""}`} />
              {post.stats.reposts}
            </button>
          )}
          <button type="button" onClick={() => void share()} aria-label="Compartir" className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/15">
            <Share2Icon className="size-4" />
          </button>
        </>
      }
    >
      <div className="min-w-0 pr-10 md:pr-0">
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

      {mode === "embed" && post.source?.embedUrl && <EmbedPlayer url={post.source.embedUrl} title={post.song.title} postId={post.id} compact />}

      {post.description && (
        <div className="rounded-2xl bg-white/[0.07] p-4 leading-relaxed">
          <PostText post={post} />
        </div>
      )}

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
    </SheetFrame>
  );
}
