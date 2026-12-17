"use client";

import { useEffect, useState } from "react";
import { Loader2Icon, SearchIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { TrackSearchResult } from "@/lib/types";
import { cover } from "@/lib/cover";

/** Buscador de canciones del proveedor (para fichas del Space y el estado). */
export function TrackPicker({ onPick, placeholder = "Busca una canción o un artista" }: { onPick: (t: TrackSearchResult) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<TrackSearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const query = q.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setBusy(true);
      api<{ results: TrackSearchResult[] }>(`/api/catalog/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
        .then((r) => setResults(r.results))
        .catch(() => undefined)
        .finally(() => setBusy(false));
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const shown = query.length >= 2 ? results : [];
  return (
    <div className="space-y-3">
      <div className="relative">
        <SearchIcon className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/55" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          aria-label="Buscar canción"
          className="h-12 w-full rounded-2xl bg-white/[0.07] pl-11 pr-10 outline-none placeholder:text-white/55 focus-visible:ring-2 focus-visible:ring-white/50"
        />
        {busy && <Loader2Icon className="absolute right-4 top-1/2 size-4 -translate-y-1/2 animate-spin text-white/55" />}
      </div>
      <ul className="max-h-80 space-y-1 overflow-y-auto">
        {shown.map((r) => (
          <li key={`${r.provider}:${r.providerTrackId}`}>
            <button type="button" onClick={() => onPick(r)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-white/10 focus-visible:bg-white/[0.07] focus-visible:outline-none">
              {r.coverUrl ? <img src={cover(r.coverUrl, 250)} alt="" className="size-12 rounded-xl object-cover" /> : <span className="aurora size-12 rounded-xl" />}
              <span className="min-w-0">
                <span className="block truncate font-semibold">{r.title}</span>
                <span className="block truncate text-sm text-white/65">{r.artistNames.join(", ")}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
