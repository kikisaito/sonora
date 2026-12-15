"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { api } from "@/lib/api";
import type { SearchResults, UserCard } from "@/lib/types";
import { UserAvatar } from "./user-avatar";

/**
 * Campo para elegir a una persona: mientras escribes (nombre o @usuario)
 * despliega las coincidencias. Enter sin elegir nada usa lo escrito.
 */
export function UserPicker({
  value,
  onChange,
  onPick,
  placeholder = "Nombre o @usuario",
  label = "Buscar personas",
}: {
  value: string;
  onChange: (text: string) => void;
  onPick: (user: UserCard) => void;
  placeholder?: string;
  label?: string;
}) {
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const text = value.trim().replace(/^@/, "");
  const [term, setTerm] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setTerm(text), 250);
    return () => clearTimeout(t);
  }, [text]);
  const r = useQuery({
    queryKey: ["user-picker", term],
    queryFn: ({ signal }) => api<SearchResults>(`/api/search?q=${encodeURIComponent(term)}&types=users&limit=8`, { signal }).then((x) => x.users),
    enabled: term.length >= 2,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const users = text.length >= 2 ? (r.data ?? []) : [];
  const show = open && users.length > 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function pick(u: UserCard) {
    setOpen(false);
    setActive(-1);
    onPick(u);
  }

  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (!show) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % users.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? users.length - 1 : i - 1));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(users[active]);
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className="h-10 w-full rounded-full border border-white/15 bg-transparent px-4 pr-9 text-sm outline-none placeholder:text-white/55 focus-visible:border-white/40"
      />
      {r.isFetching && term.length >= 2 && <Loader2Icon className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-white/55" />}
      {show && (
        <ul id={listId} role="listbox" aria-label="Personas" className="glass-strong absolute inset-x-0 top-12 z-50 max-h-72 overflow-y-auto rounded-[22px] p-1.5 shadow-2xl">
          {users.map((u, i) => (
            <li
              key={u.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={active === i}
              onPointerEnter={() => setActive(i)}
              onClick={() => pick(u)}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 ${active === i ? "bg-white text-black" : ""}`}
            >
              <UserAvatar name={u.displayName} url={u.avatarUrl} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{u.displayName}</span>
                <span className={`block truncate text-xs ${active === i ? "text-black/60" : "text-white/65"}`}>@{u.username}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
