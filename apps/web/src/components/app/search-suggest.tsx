"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ClockIcon, HashIcon, Loader2Icon, MicIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { SearchResults } from "@/lib/types";
import { useMe } from "@/lib/hooks";
import { addRecent, clearRecent, readRecent, removeRecent, type RecentSearch } from "@/lib/recent-searches";
import { useSearchPrefs } from "@/lib/search-prefs";
import Link from "next/link";
import { UserAvatar } from "./user-avatar";
import { cover } from "@/lib/cover";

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
      href: `/@${u.username}`,
      label: u.displayName,
      detail: `@${u.username}`,
      icon: <UserAvatar name={u.displayName} url={u.avatarUrl} size={36} />,
    })),
    ...r.songs.map((s) => ({
      key: `s:${s.id}`,
      href: `/song/${s.id}`,
      label: s.title,
      detail: s.artists.join(", ") || "Canción",
      icon: s.coverUrl ? <img src={cover(s.coverUrl, 250)} alt="" className="size-9 rounded-lg object-cover" /> : <div className="aurora size-9 rounded-lg" />,
    })),
    ...r.artists.map((a) => ({
      key: `a:${a.id}`,
      href: `/artist/${a.id}`,
      label: a.name,
      detail: `Artista, ${plural(a.postCount, "publicación", "publicaciones")}`,
      icon: a.imageUrl ? (
        <img src={cover(a.imageUrl, 250)} alt="" className="size-9 rounded-full object-cover" />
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
  const userId = useMe().data?.id;
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const listId = useId();
  const box = useRef<HTMLFormElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = useDebounced(q.trim(), 250);
  // Qué buscar y si recordar: lo elige cada persona en Ajustes (lib/search-prefs.ts)
  const prefs = useSearchPrefs();
  const types = prefs.kinds.join(",");
  const r = useQuery({
    queryKey: ["search-suggest", term, types],
    queryFn: ({ signal }) => api<SearchResults>(`/api/search?q=${encodeURIComponent(term)}&types=${types}&limit=4`, { signal }),
    enabled: enabled && term.length >= 2,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const items = term.length >= 2 && r.data ? toSuggestions(r.data) : [];
  const all = { key: "all", href: `/search?q=${encodeURIComponent(q.trim())}` };
  const typing = q.trim().length >= 2;
  // Sin escribir nada: las búsquedas recientes de este dispositivo
  const showRecent = open && !q.trim() && prefs.recent && recent.length > 0;
  // Escribiendo: la última opción siempre es «ver todos los resultados»
  const count = showRecent ? recent.length : items.length + 1;
  const show = (open && typing) || showRecent;

  // Cerrar al hacer clic fuera
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function go(href: string, remember?: RecentSearch) {
    if (remember && prefs.recent) addRecent(userId, remember);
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
        if (showRecent && active >= 0) return go(recent[active]!.href, recent[active]);
        if (q.trim().length < 2) return;
        const s = active >= 0 && active < items.length ? items[active]! : null;
        go(s ? s.href : all.href, s ? { label: s.label, detail: s.detail, href: s.href } : { label: q.trim(), detail: "Búsqueda", href: all.href });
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
        onFocus={() => {
          setRecent(readRecent(userId));
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label="Buscar"
        role="combobox"
        aria-haspopup="listbox"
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
          {showRecent && (
            <>
              <li role="presentation" className="flex items-center justify-between px-3 pb-1 pt-1.5 text-xs font-semibold text-white/65">
                Búsquedas recientes
                <button
                  type="button"
                  onClick={() => {
                    clearRecent(userId);
                    setRecent([]);
                  }}
                  className="rounded-full px-2 py-0.5 hover:bg-white/10 hover:text-white"
                >
                  Borrar
                </button>
              </li>
              {recent.map((s, i) => (
                <li
                  key={s.href}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={active === i}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => go(s.href, s)}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 ${active === i ? "bg-white text-black" : ""}`}
                >
                  <ClockIcon className="size-4 shrink-0 opacity-70" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{s.label}</span>
                    <span className={`block truncate text-xs ${active === i ? "text-black/60" : "text-white/65"}`}>{s.detail}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Quitar «${s.label}» de recientes`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRecent(removeRecent(userId, s.href));
                      setActive(-1);
                    }}
                    className="rounded-full p-1 opacity-70 hover:bg-black/10 hover:opacity-100"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </li>
              ))}
            </>
          )}
          {typing && items.map((s, i) => (
            <li
              key={s.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={active === i}
              onPointerEnter={() => setActive(i)}
              onClick={() => go(s.href, { label: s.label, detail: s.detail, href: s.href })}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 ${active === i ? "bg-white text-black" : ""}`}
            >
              <span className="shrink-0">{s.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{s.label}</span>
                <span className={`block truncate text-xs ${active === i ? "text-black/60" : "text-white/65"}`}>{s.detail}</span>
              </span>
            </li>
          ))}
          {typing && term.length >= 2 && r.isSuccess && !items.length && !loading && <li className="px-3 py-2 text-sm text-white/65">Sin coincidencias todavía</li>}
          {typing && <li
            id={`${listId}-${items.length}`}
            role="option"
            aria-selected={active === items.length}
            onPointerEnter={() => setActive(items.length)}
            onClick={() => go(all.href, { label: q.trim(), detail: "Búsqueda", href: all.href })}
            className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-sm ${active === items.length ? "bg-white text-black" : "text-white/85"}`}
          >
            <SearchIcon className="size-4 shrink-0" />
            <span className="min-w-0 truncate">
              Ver todos los resultados de «{q.trim()}»
            </span>
          </li>}
          <li role="presentation" className="mt-1 border-t border-white/10 px-1 pt-1">
            <Link
              href="/settings#busqueda"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-white/60 hover:bg-white/10 hover:text-white"
            >
              <SlidersHorizontalIcon className="size-3.5" /> Personalizar búsqueda
            </Link>
          </li>
        </ul>
      )}
    </form>
  );
}
