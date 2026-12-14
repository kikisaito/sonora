"use client";

import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { CommentView, Page } from "@/lib/types";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const MAX = 500;

function when(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "ahora";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

/** Conversación de una publicación: lista (de la más antigua a la más nueva) y caja para comentar. */
export function Comments({ postId }: { postId: string }) {
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useInfiniteQuery({
    queryKey: ["comments", postId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Page<CommentView>>(`/api/posts/${postId}/comments${pageParam ? `?cursor=${pageParam}` : ""}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  async function refresh() {
    await Promise.all([qc.invalidateQueries({ queryKey: ["comments", postId] }), qc.invalidateQueries({ queryKey: ["post", postId] })]);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api(`/api/posts/${postId}/comments`, { method: "POST", body: { body } });
      setBody("");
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

  return (
    <section id="comentarios" aria-labelledby="comentarios-titulo" className="scroll-mt-24 space-y-4">
      <h2 id="comentarios-titulo" className="font-display text-2xl">
        Comentarios
      </h2>
      {q.isError && <p role="alert">{errorMessage(q.error)}</p>}
      {q.isSuccess && !items.length && <p className="text-sm text-white/65">Todavía no hay comentarios. Sé la primera persona en opinar.</p>}
      <ul className="space-y-3">
        {items.map((c) => (
          <li key={c.id} className="flex gap-3">
            <Link href={`/u/${c.author.username}`} aria-label={`Perfil de ${c.author.displayName}`} className="shrink-0">
              <UserAvatar name={c.author.displayName} url={c.author.avatarUrl} size={34} />
            </Link>
            <div className="min-w-0 flex-1 rounded-2xl bg-white/[0.06] px-3 py-2">
              <div className="flex items-baseline gap-2 text-sm">
                <Link href={`/u/${c.author.username}`} className="truncate font-semibold hover:underline">
                  {c.author.displayName}
                </Link>
                <span className="shrink-0 text-xs text-white/60">{when(c.createdAt)}</span>
                {c.canDelete && (
                  <button type="button" onClick={() => void remove(c)} aria-label="Borrar comentario" className="ml-auto rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white">
                    <Trash2Icon className="size-3.5" />
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap break-words text-sm">{c.body}</p>
            </div>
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
        <Textarea id="nuevo-comentario" value={body} onChange={(e) => setBody(e.target.value)} maxLength={MAX} rows={2} placeholder="Escribe un comentario…" />
        <div className="flex items-center justify-between">
          <span className="text-xs text-white/60">
            {body.length}/{MAX}
          </span>
          <Button type="submit" size="sm" disabled={busy || !body.trim()}>
            Comentar
          </Button>
        </div>
      </form>
    </section>
  );
}
