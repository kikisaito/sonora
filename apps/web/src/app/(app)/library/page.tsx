"use client";

import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { CollectionItem, Discovery, Page, PostView } from "@/lib/types";
import { PostCard } from "@/components/post/post-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cover } from "@/lib/cover";

function Collection({ kind }: { kind: "likes" | "saves" }) {
  const q = useInfiniteQuery({
    queryKey: ["collection", kind],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Page<CollectionItem>>(`/api/me/${kind}${pageParam ? `?cursor=${pageParam}` : ""}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isError) return <p className="text-muted-foreground">{errorMessage(q.error)}</p>;
  if (q.isSuccess && !items.length) return <p className="py-16 text-center text-muted-foreground">Aquí aparecerá lo que marques.</p>;
  const posts = items.flatMap((i) => (i.available ? [i.post] : []));
  return (
    <>
      <div className="columns-[240px] gap-4">
        {items.map((i) =>
          i.available ? (
            <PostCard key={i.postId} post={i.post} queue={posts} />
          ) : (
            <div key={i.postId} className="mb-4 break-inside-avoid rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Esta publicación ya no está disponible
            </div>
          ),
        )}
      </div>
      {q.hasNextPage && (
        <div className="text-center">
          <Button variant="secondary" onClick={() => void q.fetchNextPage()}>
            Cargar más
          </Button>
        </div>
      )}
    </>
  );
}

/** Canciones que te gustaron en publicaciones de otras personas, una vez cada una. */
function Discoveries() {
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: ["discoveries"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Page<Discovery>>(`/api/me/discoveries${pageParam ? `?cursor=${pageParam}` : ""}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isError) return <p className="text-muted-foreground">{errorMessage(q.error)}</p>;
  if (q.isPending) return <p className="text-muted-foreground">Cargando…</p>;
  if (!items.length)
    return (
      <p className="py-16 text-center text-muted-foreground">
        Cuando te guste una canción que compartió otra persona, aparecerá aquí para que no se te pierda.
      </p>
    );
  const posts = items.flatMap((d) => (d.post ? [d.post] : []));

  async function forget(d: Discovery) {
    try {
      await api(`/api/me/discoveries/${d.song.id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["discoveries"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <>
      <p className="mb-6 text-sm text-muted-foreground">
        Canciones que te gustaron en publicaciones de otras personas, una vez cada una. Se quedan aquí aunque quites el me gusta.
      </p>
      <div className="columns-[240px] gap-4">
        {items.map((d) => (
          <div key={d.song.id} className="mb-5 break-inside-avoid">
            <div className="mb-2 flex items-center gap-2 px-1 text-sm text-white/65">
              <span className="min-w-0 flex-1 truncate">
                {d.from ? (
                  <>
                    Gracias a{" "}
                    <Link href={`/@${d.from.username}`} className="font-semibold text-white/85 hover:underline">
                      @{d.from.username}
                    </Link>
                  </>
                ) : (
                  "Descubierta en Sonora"
                )}
              </span>
              <button type="button" aria-label={`Quitar ${d.song.title} de tus descubrimientos`} onClick={() => void forget(d)} className="grid size-7 place-items-center rounded-full hover:bg-white/10">
                <XIcon className="size-3.5" />
              </button>
            </div>
            {d.post ? (
              <PostCard post={d.post} queue={posts} />
            ) : (
              <Link href={`/song/${d.song.id}`} className="glass block overflow-hidden rounded-[28px]">
                {d.song.coverUrl ? <img src={cover(d.song.coverUrl, 500)} alt="" className="aspect-square w-full object-cover" /> : <div className="aurora aspect-square w-full" />}
                <div className="p-4">
                  <div className="truncate font-semibold">{d.song.title}</div>
                  <div className="truncate text-sm text-white/65">{d.song.artists.join(", ")}</div>
                  <div className="mt-2 text-xs text-white/55">La publicación ya no está disponible. Ver la canción</div>
                </div>
              </Link>
            )}
          </div>
        ))}
      </div>
      {q.hasNextPage && (
        <div className="text-center">
          <Button variant="secondary" onClick={() => void q.fetchNextPage()}>
            Cargar más
          </Button>
        </div>
      )}
    </>
  );
}

function Trash() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trash"], queryFn: () => api<{ items: PostView[] }>("/api/me/trash") });
  if (q.isSuccess && !q.data.items.length) return <p className="py-16 text-center text-muted-foreground">La papelera está vacía.</p>;
  return (
    <ul className="space-y-2">
      <p className="mb-4 text-sm text-muted-foreground">Las publicaciones se borran para siempre 30 días después de enviarlas aquí.</p>
      {q.data?.items.map((p) => (
        <li key={p.id} className="flex items-center gap-3 rounded-xl bg-card p-3">
          {p.imageUrl && <img src={cover(p.imageUrl, 250)} alt="" className="size-12 rounded-md object-cover" />}
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{p.song.title}</div>
            <div className="truncate text-sm text-muted-foreground">{p.description}</div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void api(`/api/posts/${p.id}/restore`, { method: "POST" })
                .then(() => {
                  toast.success("Restaurada");
                  void qc.invalidateQueries();
                })
                .catch((e) => toast.error(errorMessage(e)))
            }
          >
            Restaurar
          </Button>
        </li>
      ))}
    </ul>
  );
}

export default function LibraryPage() {
  const [tab, setTab] = useState<"discoveries" | "likes" | "saves" | "trash">("discoveries");
  return (
    <div>
      <h1 className="mb-6 font-display text-5xl tracking-tight">Tu biblioteca</h1>
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-6 max-w-full overflow-x-auto">
        <TabsList>
          <TabsTrigger value="discoveries">Nuevos descubrimientos</TabsTrigger>
          <TabsTrigger value="likes">Me gusta</TabsTrigger>
          <TabsTrigger value="saves">Guardados</TabsTrigger>
          <TabsTrigger value="trash">Papelera</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "discoveries" ? <Discoveries /> : tab === "trash" ? <Trash /> : <Collection key={tab} kind={tab} />}
    </div>
  );
}
