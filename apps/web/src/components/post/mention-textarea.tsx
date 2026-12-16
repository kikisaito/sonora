"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { UserCard } from "@/lib/types";
import { UserAvatar } from "@/components/app/user-avatar";
import { Textarea } from "@/components/ui/textarea";

/** «@algo» justo antes del cursor (el inicio de una mención que se está escribiendo). */
const TOKEN = /(^|[^\p{L}\p{N}_.@])@([a-zA-Z0-9_.]{0,30})$/u;

/**
 * Caja de texto con menciones: al escribir «@» se despliegan las personas que
 * se pueden mencionar (las que se siguen mutuamente contigo) y al elegir una se
 * escribe su @usuario. La regla la aplica la API: a nadie más se enlaza.
 */
export function MentionTextarea({
  value,
  onChange,
  textareaRef,
  ...props
}: Omit<React.ComponentProps<typeof Textarea>, "value" | "onChange"> & {
  value: string;
  onChange: (v: string) => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = textareaRef ?? own;
  const listId = useId();
  const [token, setToken] = useState<{ q: string; start: number } | null>(null);
  const [active, setActive] = useState(0);
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(token?.q ?? ""), 150);
    return () => clearTimeout(t);
  }, [token?.q]);
  const q = useQuery({
    queryKey: ["mentionable", term],
    queryFn: ({ signal }) => api<{ users: UserCard[] }>(`/api/me/mentionable?q=${encodeURIComponent(term)}`, { signal }).then((r) => r.users),
    enabled: token !== null,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const users = token ? (q.data ?? []) : [];
  const open = token !== null;

  function detect(text: string, caret: number) {
    const m = TOKEN.exec(text.slice(0, caret));
    if (!m) return setToken(null);
    setToken({ q: m[2]!, start: caret - m[2]!.length - 1 });
    setActive(0);
  }

  function pick(u: UserCard) {
    if (!token) return;
    const el = ref.current;
    const caret = el?.selectionStart ?? value.length;
    const insert = `@${u.username} `;
    const next = value.slice(0, token.start) + insert + value.slice(caret);
    onChange(next);
    setToken(null);
    // Cursor justo después de la mención
    requestAnimationFrame(() => {
      const pos = token.start + insert.length;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  }

  return (
    <div className="relative">
      <Textarea
        {...props}
        ref={ref}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          detect(e.target.value, e.target.selectionStart ?? e.target.value.length);
        }}
        onClick={(e) => detect(e.currentTarget.value, e.currentTarget.selectionStart ?? 0)}
        onBlur={() => setTimeout(() => setToken(null), 150)}
        onKeyDown={(e) => {
          if (open && users.length) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              return setActive((i) => (i + 1) % users.length);
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              return setActive((i) => (i <= 0 ? users.length - 1 : i - 1));
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              return pick(users[active]!);
            }
          }
          if (e.key === "Escape" && open) {
            e.preventDefault();
            setToken(null);
          }
          props.onKeyDown?.(e);
        }}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && users.length ? `${listId}-${active}` : undefined}
      />
      {open && (
        <div className="glass-strong absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-[22px] p-1.5 shadow-2xl">
          <ul id={listId} role="listbox" aria-label="Personas que puedes mencionar" className="max-h-64 overflow-y-auto">
            {users.map((u, i) => (
              <li
                key={u.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onPointerEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault(); // que la caja no pierda el foco
                  pick(u);
                }}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 ${i === active ? "bg-white text-black" : ""}`}
              >
                <UserAvatar name={u.displayName} url={u.avatarUrl} size={30} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{u.displayName}</span>
                  <span className={`block truncate text-xs ${i === active ? "text-black/60" : "text-white/55"}`}>@{u.username}</span>
                </span>
              </li>
            ))}
            {q.isSuccess && !users.length && (
              <li className="px-3 py-2 text-sm text-white/65">{term ? "Nadie con ese nombre entre las personas que se siguen contigo." : "Todavía no hay nadie que te siga y a quien sigas."}</li>
            )}
          </ul>
          <p className="px-3 pb-1 pt-1.5 text-[11px] text-white/55">Solo puedes mencionar a personas que te siguen y a las que sigues.</p>
        </div>
      )}
    </div>
  );
}
