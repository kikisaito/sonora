"use client";

import { useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { CollectionItem, Page, PostView } from "@/lib/types";
import { PostCard } from "@/components/post/post-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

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

function Trash() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trash"], queryFn: () => api<{ items: PostView[] }>("/api/me/trash") });
  if (q.isSuccess && !q.data.items.length) return <p className="py-16 text-center text-muted-foreground">La papelera está vacía.</p>;
  return (
    <ul className="space-y-2">
      <p className="mb-4 text-sm text-muted-foreground">Las publicaciones se borran para siempre 30 días después de enviarlas aquí.</p>
      {q.data?.items.map((p) => (
        <li key={p.id} className="flex items-center gap-3 rounded-xl bg-card p-3">
          {p.imageUrl && <img src={p.imageUrl} alt="" className="size-12 rounded-md object-cover" />}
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
  const [tab, setTab] = useState<"likes" | "saves" | "trash">("likes");
  return (
    <div>
      <h1 className="mb-6 font-display text-5xl tracking-tight">Tu biblioteca</h1>
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-6">
        <TabsList>
          <TabsTrigger value="likes">Me gusta</TabsTrigger>
          <TabsTrigger value="saves">Guardados</TabsTrigger>
          <TabsTrigger value="trash">Papelera</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "trash" ? <Trash /> : <Collection key={tab} kind={tab} />}
    </div>
  );
}
