"use client";

import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon, HeartIcon, MoreHorizontalIcon, PauseIcon, PlayIcon, Trash2Icon, FlagIcon, PencilIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { PostView } from "@/lib/types";
import { usePlayer } from "@/stores/player";
import { usePlayerMode } from "@/lib/hooks";
import { EmbedPlayer } from "./embed-player";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/app/user-avatar";
import { PostText } from "./post-text";
import { ReportDialog } from "./report-dialog";
import { EditPostDialog } from "./edit-post-dialog";

/** Tarjeta de publicación del muro (masonry). */
export function PostCard({ post: initial, queue, embedOpenByDefault }: { post: PostView; queue?: PostView[]; embedOpenByDefault?: boolean }) {
  const [post, setPost] = useState(initial);
  const [reporting, setReporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const qc = useQueryClient();
  const { current, playing, loading, play } = usePlayer();
  const isCurrent = current?.id === post.id;
  const mode = usePlayerMode();
  // Modo embed: el iframe solo se crea al pulsar (un muro con decenas de
  // iframes sería lentísimo y avisaría al proveedor de cada visita)
  const [embedOpen, setEmbedOpen] = useState(embedOpenByDefault ?? false);
  const embedUrl = mode === "embed" ? (post.source?.embedUrl ?? null) : null;

  async function toggle(kind: "like" | "save") {
    const on = kind === "like" ? post.viewer.liked : post.viewer.saved;
    // Actualización optimista: se revierte si la API falla
    setPost((p) => ({
      ...p,
      viewer: { ...p.viewer, [kind === "like" ? "liked" : "saved"]: !on },
      stats: kind === "like" ? { ...p.stats, likes: p.stats.likes + (on ? -1 : 1) } : p.stats,
    }));
    try {
      await api(`/api/posts/${post.id}/${kind}`, { method: on ? "DELETE" : "POST" });
    } catch (e) {
      setPost(initial);
      toast.error(errorMessage(e));
    }
  }

  async function remove() {
    if (!confirm("¿Enviar esta publicación a la papelera? Podrás restaurarla durante 30 días.")) return;
    try {
      await api(`/api/posts/${post.id}`, { method: "DELETE" });
      toast.success("Publicación enviada a la papelera");
      void qc.invalidateQueries();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const playingHere = isCurrent && playing;

  return (
    <article className="group/card mb-5 break-inside-avoid overflow-hidden rounded-[26px] bg-card ring-1 ring-bone/[0.06] transition duration-300 hover:-translate-y-0.5 hover:ring-bone/[0.12]">
      <div className="relative">
        <Link href={`/p/${post.id}`} aria-label={`Ver ${post.song.title}`} className="block">
          {post.imageUrl ? (
            <img src={post.imageUrl} alt={`Portada de ${post.song.title}`} className="block min-h-48 w-full bg-muted object-cover" loading="lazy" />
          ) : (
            <div className="surcos aspect-square bg-slate [--surcos-x:20%] [--surcos-y:90%]" />
          )}
        </Link>
        {playingHere && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-ink/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-bone backdrop-blur">
            <span className="size-1.5 animate-pulse rounded-full bg-primary" /> sonando
          </span>
        )}
        {mode === "preview" && (
          <Button
            size="icon"
            aria-label={playingHere ? "Pausar" : "Reproducir"}
            onClick={() => void play(post, queue)}
            className="absolute bottom-4 right-4 size-12 rounded-full shadow-[0_8px_24px_-6px_rgb(0_0_0/0.6)] transition group-hover/card:scale-105"
          >
            {isCurrent && loading ? <Loader2Icon className="animate-spin" /> : playingHere ? <PauseIcon className="fill-current" /> : <PlayIcon className="ml-0.5 fill-current" />}
          </Button>
        )}
        {embedUrl && !embedOpen && (
          <Button
            size="icon"
            aria-label="Abrir el reproductor"
            onClick={() => setEmbedOpen(true)}
            className="absolute bottom-4 right-4 size-12 rounded-full shadow-[0_8px_24px_-6px_rgb(0_0_0/0.6)] transition group-hover/card:scale-105"
          >
            <PlayIcon className="ml-0.5 fill-current" />
          </Button>
        )}
      </div>
      {embedUrl && embedOpen && <EmbedPlayer url={embedUrl} title={post.song.title} postId={post.id} compact={!embedOpenByDefault} />}

      <div className="space-y-3.5 p-4">
        <div className="space-y-0.5">
          <Link href={`/song/${post.song.id}`} className="block text-[15px] font-bold leading-snug hover:underline">
            {post.song.title}
          </Link>
          <div className="text-sm text-muted-foreground">
            {post.song.artists.map((a, i) => (
              <span key={a.id}>
                {i > 0 && ", "}
                <Link href={`/artist/${a.id}`} className="hover:text-foreground">
                  {a.name}
                </Link>
              </span>
            ))}
          </div>
        </div>

        {post.description && (
          <div className="relative rounded-xl bg-bone/[0.04] py-2.5 pl-4 pr-3 text-[14px] leading-relaxed">
            <span aria-hidden className="absolute bottom-2.5 left-0 top-2.5 w-[3px] rounded-full bg-primary" />
            <PostText post={post} />
          </div>
        )}

        {post.song.genres.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {post.song.genres.slice(0, 3).map((g) => (
              <Link
                key={g.id}
                href={`/?tab=explore&genre=${g.slug}`}
                className="rounded-full border border-border px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground transition hover:border-bone/30 hover:text-foreground"
              >
                {g.name}
              </Link>
            ))}
          </div>
        )}

        {post.source && (
          <p className="font-mono text-[10.5px] leading-relaxed text-muted-foreground/80">
            {mode === "embed"
              ? post.source.provider === "itunes" ? "Reproductor de Apple Music · " : "Reproductor de Deezer · "
              : post.source.provider === "itunes" ? "Vista previa cortesía de iTunes · " : "Vista previa de Deezer · "}
            {post.source.url && (
              <a href={post.source.url} target="_blank" rel="noopener noreferrer" className="underline decoration-bone/30 underline-offset-2 hover:text-foreground">
                {post.source.provider === "itunes" ? "Escuchar en Apple Music" : "Escuchar en Deezer"}
              </a>
            )}
          </p>
        )}

        <div className="flex items-center gap-1.5 border-t border-border/70 pt-3 text-sm text-muted-foreground">
          <Link href={`/u/${post.author.username}`} className="flex min-w-0 flex-1 items-center gap-2 hover:text-foreground">
            <UserAvatar name={post.author.displayName} url={post.author.avatarUrl} size={26} />
            <span className="truncate">{post.author.displayName}</span>
          </Link>
          <button
            onClick={() => void toggle("like")}
            aria-pressed={post.viewer.liked}
            aria-label="Me gusta"
            className={`flex items-center gap-1 rounded-full px-1.5 py-1 font-mono text-xs transition ${post.viewer.liked ? "text-primary" : "hover:text-foreground"}`}
          >
            <HeartIcon className="size-4" fill={post.viewer.liked ? "currentColor" : "none"} />
            {post.stats.likes}
          </button>
          <button
            onClick={() => void toggle("save")}
            aria-pressed={post.viewer.saved}
            aria-label="Guardar"
            className={`rounded-full p-1.5 transition ${post.viewer.saved ? "text-primary" : "hover:text-foreground"}`}
          >
            <BookmarkIcon className="size-4" fill={post.viewer.saved ? "currentColor" : "none"} />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className="rounded-full p-1.5 hover:text-foreground" aria-label="Más opciones">
              <MoreHorizontalIcon className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {post.viewer.isAuthor ? (
                <>
                  <DropdownMenuItem onClick={() => setEditing(true)}>
                    <PencilIcon /> Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void remove()} className="text-destructive">
                    <Trash2Icon /> Borrar
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onClick={() => setReporting(true)}>
                  <FlagIcon /> Reportar
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <ReportDialog open={reporting} onOpenChange={setReporting} target={{ postId: post.id }} />
      {post.viewer.isAuthor && <EditPostDialog open={editing} onOpenChange={setEditing} post={post} onSaved={setPost} />}
    </article>
  );
}
