"use client";

import { play } from "@/lib/sounds";
import { timeAgo } from "@/lib/time";
import { useRef, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { CornerDownRightIcon, SmileIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { CommentView, GifView, Page } from "@/lib/types";
import { useGifsEnabled } from "@/lib/hooks";
import { GifPicker } from "@/components/gif/gif-picker";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { MentionTextarea } from "./mention-textarea";
import { PostText } from "./post-text";
import { NoteLike } from "./note-like";

const MAX = 500;


/** Conversación de una publicación: lista (de la más antigua a la más nueva) y caja para comentar. */
export function Comments({ postId }: { postId: string }) {
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [gif, setGif] = useState<GifView | null>(null);
  // Respuesta: siempre al comentario principal (un solo nivel)
  const [replyTo, setReplyTo] = useState<CommentView | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const gifsEnabled = useGifsEnabled();
  const [busy, setBusy] = useState(false);
  const q = useInfiniteQuery({
    queryKey: ["comments", postId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Page<CommentView>>(`/api/posts/${postId}/comments${pageParam ? `?cursor=${pageParam}` : ""}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  // Las respuestas siempre llegan después de su comentario (orden de llegada)
  const top = items.filter((c) => !c.parentId);
  const replies = new Map<string, CommentView[]>();
  for (const c of items) if (c.parentId) replies.set(c.parentId, [...(replies.get(c.parentId) ?? []), c]);

  function reply(c: CommentView, isReply: boolean) {
    const parent = isReply ? items.find((x) => x.id === c.parentId) ?? c : c;
    setReplyTo(parent);
    // Al responder a una respuesta se nombra a su autor
    if (isReply && c.author.username && !body.includes(`@${c.author.username}`)) setBody(`@${c.author.username} ${body}`);
    box.current?.focus();
  }

  async function refresh() {
    await Promise.all([qc.invalidateQueries({ queryKey: ["comments", postId] }), qc.invalidateQueries({ queryKey: ["post"] })]);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() && !gif) return;
    setBusy(true);
    try {
      await api(`/api/posts/${postId}/comments`, { method: "POST", body: { body, gifId: gif?.id ?? null, parentId: replyTo?.id ?? null } });
      play("send");
      setBody("");
      setGif(null);
      setReplyTo(null);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(c: CommentView) {
    try {
      await api(`/api/comments/${c.id}`, { method: "DELETE" });
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function item(c: CommentView, isReply: boolean) {
    return (
      <div className="flex gap-3">
        <Link href={`/@${c.author.username}`} aria-label={`Perfil de ${c.author.displayName}`} className="shrink-0">
          <UserAvatar name={c.author.displayName} url={c.author.avatarUrl} size={isReply ? 28 : 34} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="rounded-2xl bg-white/[0.07] px-3 py-2">
            <div className="flex items-baseline gap-2 text-sm">
              <Link href={`/@${c.author.username}`} className="truncate font-semibold hover:underline">
                {c.author.displayName}
              </Link>
              <span className="shrink-0 text-xs text-white/65">{timeAgo(c.createdAt)}</span>
              {c.canDelete && (
                <button type="button" onClick={() => void remove(c)} aria-label="Borrar comentario" className="ml-auto rounded-full p-1 text-white/65 hover:bg-white/10 hover:text-white">
                  <Trash2Icon className="size-3.5" />
                </button>
              )}
            </div>
            {c.body && (
              <div className="text-sm">
                <PostText post={{ description: c.body, mentions: c.mentions }} />
              </div>
            )}
            {c.gif && (
              <img src={c.gif.url} alt="GIF del comentario" width={c.gif.width} height={c.gif.height} loading="lazy" className="mt-1.5 block h-auto max-h-56 w-auto max-w-full rounded-xl" />
            )}
          </div>
          <div className="ml-3 mt-1 flex items-center gap-4">
            <NoteLike key={`${c.id}-${c.likedByMe}-${c.likes}`} comment={c} />
            <button type="button" onClick={() => reply(c, isReply)} className="text-xs font-semibold text-white/65 hover:text-white">
              Responder
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section id="comentarios" aria-labelledby="comentarios-titulo" className="scroll-mt-24 space-y-4">
      <h2 id="comentarios-titulo" className="font-display text-2xl">
        Comentarios
      </h2>
      {q.isError && <p role="alert">{errorMessage(q.error)}</p>}
      {q.isSuccess && !items.length && <p className="text-sm text-white/65">Todavía no hay comentarios. Sé la primera persona en opinar.</p>}
      <ul className="space-y-3">
        {top.map((c) => (
          <li key={c.id} className="space-y-2">
            {item(c, false)}
            {(replies.get(c.id) ?? []).length > 0 && (
              <ul className="ml-11 space-y-2" aria-label={`Respuestas a ${c.author.displayName}`}>
                {replies.get(c.id)!.map((r) => (
                  <li key={r.id}>{item(r, true)}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {q.hasNextPage && (
        <Button variant="secondary" size="sm" onClick={() => void q.fetchNextPage()}>
          Ver más comentarios
        </Button>
      )}
      <form onSubmit={(e) => void send(e)} className="space-y-2">
        <label htmlFor="nuevo-comentario" className="sr-only">
          Escribe un comentario
        </label>
        {replyTo && (
          <p className="flex items-center gap-2 text-xs text-white/70">
            <CornerDownRightIcon className="size-3.5" /> Respondiendo a {replyTo.author.displayName}
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Dejar de responder" className="rounded-full p-0.5 hover:bg-white/10">
              <XIcon className="size-3.5" />
            </button>
          </p>
        )}
        <MentionTextarea textareaRef={box} id="nuevo-comentario" value={body} onChange={setBody} maxLength={MAX} rows={2} placeholder={replyTo ? "Escribe tu respuesta…" : "Escribe un comentario…"} />
        {gif && (
          <div className="relative inline-block">
            <img src={gif.previewUrl} alt="GIF elegido" className="block h-28 w-auto rounded-xl" />
            <button type="button" onClick={() => setGif(null)} aria-label="Quitar el GIF" className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white">
              <XIcon className="size-3.5" />
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-white/65">
            {body.length}/{MAX}
          </span>
          <div className="flex items-center gap-2">
            {gifsEnabled && (
              <Button type="button" variant="secondary" size="sm" onClick={() => setGifOpen(true)}>
                <SmileIcon /> GIF
              </Button>
            )}
            <Button type="submit" size="sm" disabled={busy || (!body.trim() && !gif)}>
              Comentar
            </Button>
          </div>
        </div>
        <GifPicker open={gifOpen} onOpenChange={setGifOpen} onPick={setGif} />
      </form>
    </section>
  );
}
