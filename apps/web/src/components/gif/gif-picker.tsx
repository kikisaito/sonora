"use client";

import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Loader2Icon, SearchIcon } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { GifPage, GifView } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/**
 * Buscador de GIF de GIPHY. La búsqueda la hace la API (la clave nunca llega
 * al navegador); aquí solo se muestran los resultados y se devuelve el elegido.
 * Las condiciones de GIPHY piden mostrar «Powered by GIPHY».
 */
export function GifPicker({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (gif: GifView) => void;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  // Espera a que se deje de escribir para no gastar búsquedas
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 450);
    return () => clearTimeout(t);
  }, [q]);

  const results = useInfiniteQuery({
    queryKey: ["gifs", term],
    queryFn: ({ pageParam }) =>
      api<GifPage>(
        `/api/gifs?q=${encodeURIComponent(term)}&offset=${pageParam}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const gifs = results.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Elegir un GIF</DialogTitle>
          <DialogDescription>
            Busca en GIPHY. Sin texto, ves los más populares.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/65"
            aria-hidden
          />
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar GIF"
            aria-label="Buscar GIF"
            className="pl-9"
            maxLength={50}
          />
        </div>

        <div className="min-h-40 flex-1 overflow-y-auto">
          {results.isError && (
            <p className="py-8 text-center text-sm text-white/65">
              {errorMessage(results.error)}
            </p>
          )}
          {results.isPending && (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-white/65">
              <Loader2Icon className="size-4 animate-spin" /> Buscando
            </p>
          )}
          {results.isSuccess && !gifs.length && (
            <p className="py-8 text-center text-sm text-white/65">
              No hay GIF para «{term}».
            </p>
          )}
          <ul className="columns-2 gap-2 sm:columns-3">
            {gifs.map((g) => (
              <li key={g.id} className="mb-2 break-inside-avoid">
                <button
                  type="button"
                  onClick={() => {
                    onPick(g);
                    onOpenChange(false);
                  }}
                  className="block w-full overflow-hidden rounded-xl bg-white/[0.04] outline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
                  aria-label={
                    g.title ? `Elegir: ${g.title}` : "Elegir este GIF"
                  }
                >
                  <img
                    src={g.previewUrl}
                    alt=""
                    width={g.width}
                    height={g.height}
                    loading="lazy"
                    className="block h-auto w-full"
                  />
                </button>
              </li>
            ))}
          </ul>
          {results.hasNextPage && (
            <div className="flex justify-center py-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void results.fetchNextPage()}
                disabled={results.isFetchingNextPage}
              >
                {results.isFetchingNextPage ? "Cargando" : "Ver más"}
              </Button>
            </div>
          )}
        </div>

        <p className="text-right text-xs font-semibold text-white/70">
          Powered by GIPHY
        </p>
      </DialogContent>
    </Dialog>
  );
}
