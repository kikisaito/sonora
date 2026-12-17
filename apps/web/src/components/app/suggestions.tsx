"use client";

import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { Suggestion } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "./user-avatar";
import { useMe } from "@/lib/hooks";

function useSuggestionsQuery() {
  const me = useMe();
  const enabled = !!me.data?.onboarded;
  const q = useQuery({
    queryKey: ["suggestions"],
    queryFn: () => api<{ suggestions: Suggestion[] }>("/api/suggestions").then((r) => r.suggestions),
    enabled,
  });
  return { q, settled: !me.isPending && (!enabled || q.isFetched) };
}

/** Las sugerencias ya se saben (o no tocan): el inicio espera a esto para no saltar. */
export function useSuggestionsSettled(): boolean {
  return useSuggestionsQuery().settled;
}

/** "Personas que quizá conozcas". */
export function Suggestions() {
  const qc = useQueryClient();
  const { q } = useSuggestionsQuery();
  if (!q.data?.length) return null;

  async function act(s: Suggestion, kind: "follow" | "dismiss") {
    try {
      if (kind === "follow") {
        const r = await api<{ status: string }>(`/api/users/${s.user.username}/follow`, { method: "POST" });
        toast.success(r.status === "pending" ? "Solicitud enviada" : `Ahora sigues a ${s.user.displayName}`);
      } else {
        await api(`/api/suggestions/${s.user.id}`, { method: "DELETE" });
      }
      qc.setQueryData<Suggestion[]>(["suggestions"], (old) => old?.filter((x) => x.user.id !== s.user.id));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <section aria-labelledby="pymk" className="mb-9">
      <h2 id="pymk" className="mb-4 font-display text-2xl">
        Personas que quizá conozcas
      </h2>
      <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none]">
        {q.data.map((s) => (
          <div key={s.user.id} className="relative flex w-44 shrink-0 flex-col items-center gap-2 rounded-[22px] p-4 text-center glass">
            <button onClick={() => void act(s, "dismiss")} className="absolute right-2 top-2 text-muted-foreground hover:text-foreground" aria-label={`Descartar a ${s.user.displayName}`}>
              <XIcon className="size-4" />
            </button>
            <Link href={`/@${s.user.username}`} className="flex flex-col items-center gap-2">
              <UserAvatar name={s.user.displayName} url={s.user.avatarUrl} size={56} />
              <span className="line-clamp-1 font-bold">{s.user.displayName}</span>
            </Link>
            <span className="line-clamp-2 text-xs text-muted-foreground">
              {s.mutualCount > 0
                ? `${s.mutualCount} ${s.mutualCount === 1 ? "persona en común" : "personas en común"}`
                : s.sharedGenres.length
                  ? `También le gusta ${s.sharedGenres.map((g) => g.name).join(", ")}`
                  : "Gustos parecidos"}
            </span>
            <Button size="sm" className="mt-auto w-full rounded-full font-semibold" onClick={() => void act(s, "follow")}>
              Seguir
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}
