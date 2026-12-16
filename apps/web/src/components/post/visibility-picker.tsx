"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { XIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { AudienceGroup, UserCard } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface Audience {
  visibility: "public" | "followers" | "group" | "custom" | "private";
  audienceGroupId?: string | null;
  audienceMode?: "include" | "exclude" | null;
  audienceUsers?: UserCard[];
}

const OPTIONS = [
  { value: "public", label: "Público", hint: "Cualquiera (si tu perfil es público)" },
  { value: "followers", label: "Seguidores", hint: "Solo quien te sigue" },
  { value: "group", label: "Un grupo", hint: "Por ejemplo, Amigos cercanos" },
  { value: "custom", label: "Personalizado", hint: "Elige personas concretas" },
  { value: "private", label: "Solo yo", hint: "Privada: nadie más la ve, ni aparece en Explorar" },
] as const;

/** Elegir quién ve una publicación (DISENO_BD.md §5.2). */
export function VisibilityPicker({ value, onChange }: { value: Audience; onChange: (a: Audience) => void }) {
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => api<{ groups: AudienceGroup[] }>("/api/me/groups").then((r) => r.groups) });
  const [q, setQ] = useState("");
  const [found, setFound] = useState<UserCard[]>([]);

  const searching = value.visibility === "custom" && q.trim().length >= 2;
  useEffect(() => {
    if (!searching) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<{ users: UserCard[] }>(`/api/search?types=users&q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => setFound(r.users))
        .catch(() => undefined);
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, searching]);
  const shown = searching ? found : [];

  const selected = value.audienceUsers ?? [];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Quién puede verlo">
        {OPTIONS.map((o) => (
          <button
            type="button"
            key={o.value}
            role="radio"
            aria-checked={value.visibility === o.value}
            onClick={() =>
              onChange({
                visibility: o.value,
                audienceGroupId: o.value === "group" ? (value.audienceGroupId ?? groups.data?.[0]?.id ?? null) : null,
                audienceMode: o.value === "custom" ? (value.audienceMode ?? "include") : null,
                audienceUsers: o.value === "custom" ? selected : [],
              })
            }
            className={`rounded-xl border p-3 text-left text-sm ${o.value === "private" ? "col-span-2 " : ""}${value.visibility === o.value ? "border-primary bg-primary/10" : "hover:bg-accent"}`}
          >
            <div className="font-medium">{o.label}</div>
            <div className="text-xs text-muted-foreground">{o.hint}</div>
          </button>
        ))}
      </div>

      {value.visibility === "group" && (
        <div className="space-y-1.5">
          <Label htmlFor="group">Grupo</Label>
          <select
            id="group"
            className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
            value={value.audienceGroupId ?? ""}
            onChange={(e) => onChange({ ...value, audienceGroupId: e.target.value })}
          >
            {groups.data?.map((g) => (
              <option key={g.id} value={g.id} className="bg-popover">
                {g.name} ({g.memberCount})
              </option>
            ))}
          </select>
        </div>
      )}

      {value.visibility === "custom" && (
        <div className="space-y-2">
          <div className="flex gap-2 text-sm">
            {(["include", "exclude"] as const).map((m) => (
              <label key={m} className="flex items-center gap-2">
                <input type="radio" checked={value.audienceMode === m} onChange={() => onChange({ ...value, audienceMode: m })} className="accent-[var(--brand)]" />
                {m === "include" ? "Solo estas personas" : "Todos excepto estas personas"}
              </label>
            ))}
          </div>
          <Input placeholder="Buscar personas…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar personas" />
          {shown.length > 0 && (
            <ul className="max-h-40 overflow-auto rounded-md border">
              {shown
                .filter((u) => !selected.some((s) => s.id === u.id))
                .map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left text-sm hover:bg-accent"
                      onClick={() => {
                        onChange({ ...value, audienceUsers: [...selected, u] });
                        setQ("");
                      }}
                    >
                      {u.displayName} <span className="text-muted-foreground">@{u.username}</span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-1.5">
            {selected.map((u) => (
              <span key={u.id} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">
                @{u.username}
                <button type="button" aria-label={`Quitar a ${u.username}`} onClick={() => onChange({ ...value, audienceUsers: selected.filter((s) => s.id !== u.id) })}>
                  <XIcon className="size-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Convierte el estado del selector en los campos que espera la API. */
export function audiencePayload(a: Audience) {
  return {
    visibility: a.visibility,
    audienceGroupId: a.visibility === "group" ? a.audienceGroupId : null,
    audienceMode: a.visibility === "custom" ? a.audienceMode : null,
    audienceUserIds: a.visibility === "custom" ? (a.audienceUsers ?? []).map((u) => u.id) : null,
  };
}
