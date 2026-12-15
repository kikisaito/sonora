"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { HashIcon, Loader2Icon, MicIcon, SearchIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { SearchResults } from "@/lib/types";
import { UserAvatar } from "./user-avatar";

interface Suggestion {
  key: string;
  href: string;
  label: string;
  detail: string;
  icon: React.ReactNode;
}

/** Espera a que dejes de escribir un momento antes de buscar. */
function useDebounced(value: string, ms: number): string {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Convierte los resultados en una lista plana: personas, canciones, artistas y hashtags. */
function toSuggestions(r: SearchResults): Suggestion[] {
  return [
    ...r.users.map((u) => ({
      key: `u:${u.id}`,
      href: `/u/${u.username}`,
      label: u.displayName,
      detail: `@${u.username}`,
      icon: <UserAvatar name={u.displayName} url={u.avatarUrl} size={36} />,
    })),
    ...r.songs.map((s) => ({
      key: `s:${s.id}`,
      href: `/song/${s.id}`,
      label: s.title,
      detail: s.artists.join(", ") || "Canción",
      icon: s.coverUrl ? <img src={s.coverUrl} alt="" className="size-9 rounded-lg object-cover" /> : <div className="aurora size-9 rounded-lg" />,
    })),
    ...r.artists.map((a) => ({
      key: `a:${a.id}`,
      href: `/artist/${a.id}`,
      label: a.name,
      detail: `Artista, ${plural(a.postCount, "publicación", "publicaciones")}`,
      icon: a.imageUrl ? (
        <img src={a.imageUrl} alt="" className="size-9 rounded-full object-cover" />
      ) : (
        <span className="grid size-9 place-items-center rounded-full bg-white/10">
          <MicIcon className="size-4" />
        </span>
      ),
    })),
    ...r.hashtags.map((h) => ({
      key: `h:${h.tag}`,
      href: `/tag/${encodeURIComponent(h.tag)}`,
      label: `#${h.tag}`,
      detail: plural(h.postCount, "publicación", "publicaciones"),
      icon: (
        <span className="grid size-9 place-items-center rounded-full bg-white/10">
          <HashIcon className="size-4" />
        </span>
      ),
    })),
  ];
}

/**
 * Buscador de la cabecera: mientras escribes despliega las coincidencias
 * (personas, canciones, artistas y hashtags). Enter sin elegir nada abre la
 * página de resultados completa.
 */
export function SearchSuggest({
  enabled,
  className = "relative hidden max-w-md flex-1 md:block",
  inputClassName = "h-10 w-full rounded-full border border-transparent bg-white/[0.07] pl-9 pr-9 text-sm outline-none placeholder:text-white/55 focus-visible:border-white/30",
  placeholder = "Canciones, artistas, personas, #hashtags…",
  above = false,
}: {
  enabled: boolean;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  /** El menú se abre hacia arriba (para barras pegadas abajo, como la de Explorar). */
  above?: boolean;
}) {
  const router = useRouter();
  const listId = useId();
  const box = useRef<HTMLFormElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = useDebounced(q.trim(), 250);
  const r = useQuery({
    queryKey: ["search-suggest", term],
    queryFn: ({ signal }) => api<SearchResults>(`/api/search?q=${encodeURIComponent(term)}&types=users,songs,artists,hashtags&limit=4`, { signal }),
    enabled: enabled && term.length >= 2,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const items = term.length >= 2 && r.data ? toSuggestions(r.data) : [];
  const all = { key: "all", href: `/search?q=${encodeURIComponent(q.trim())}` };
  // La última opción siempre es «ver todos los resultados»
  const count = items.length + 1;
  const show = open && q.trim().length >= 2;

  // Cerrar al hacer clic fuera
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function go(href: string) {
    setOpen(false);
    setActive(-1);
    setQ("");
    router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!show) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % count);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? count - 1 : i - 1));
    }
  }

  const loading = r.isFetching && term.length >= 2;

  return (
    <form
      ref={box}
      className={className}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim().length < 2) return;
        go(active >= 0 && active < items.length ? items[active].href : all.href);
      }}
    >
      <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label="Buscar"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className={inputClassName}
      />
      {loading && <Loader2Icon className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-white/55" />}
      {show && (
        <ul id={listId} role="listbox" aria-label="Coincidencias" className={`glass-strong absolute inset-x-0 z-50 ${above ? "bottom-full mb-2 max-h-[55vh]" : "top-12 max-h-[70vh]"} overflow-y-auto rounded-[22px] p-1.5 shadow-2xl`}>
          {items.map((s, i) => (
            <li
              key={s.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={active === i}
              onPointerEnter={() => setActive(i)}
              onClick={() => go(s.href)}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 ${active === i ? "bg-white text-black" : ""}`}
            >
              <span className="shrink-0">{s.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{s.label}</span>
                <span className={`block truncate text-xs ${active === i ? "text-black/60" : "text-white/60"}`}>{s.detail}</span>
              </span>
            </li>
          ))}
          {term.length >= 2 && r.isSuccess && !items.length && !loading && <li className="px-3 py-2 text-sm text-white/60">Sin coincidencias todavía</li>}
          <li
            id={`${listId}-${items.length}`}
            role="option"
            aria-selected={active === items.length}
            onPointerEnter={() => setActive(items.length)}
            onClick={() => go(all.href)}
            className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-sm ${active === items.length ? "bg-white text-black" : "text-white/80"}`}
          >
            <SearchIcon className="size-4 shrink-0" />
            <span className="min-w-0 truncate">
              Ver todos los resultados de «{q.trim()}»
            </span>
          </li>
        </ul>
      )}
    </form>
  );
}
