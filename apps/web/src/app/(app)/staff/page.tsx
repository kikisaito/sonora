"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { isStaff, useMe } from "@/lib/hooks";
import type { LogEntry, Page, ReportItem } from "@/lib/types";
import { PostCard } from "@/components/post/post-card";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const REASON: Record<string, string> = { spam: "Spam", offensive: "Contenido ofensivo", impersonation: "Suplantación" };

function Reports() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["staff-reports"], queryFn: () => api<Page<ReportItem>>("/api/staff/reports") });
  const act = async (body: Record<string, unknown>, ok: string) => {
    const note = prompt("Nota para el registro (opcional)") ?? undefined;
    try {
      await api("/api/staff/actions", { method: "POST", body: { ...body, note } });
      toast.success(ok);
      await qc.invalidateQueries({ queryKey: ["staff-reports"] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  if (q.isError) return <p className="text-muted-foreground">{errorMessage(q.error)}</p>;
  if (q.isSuccess && !q.data.items.length) return <p className="py-16 text-center text-muted-foreground">No hay reportes pendientes. 🎉</p>;
  return (
    <ul className="space-y-4">
      {q.data?.items.map((r) => (
        <li key={r.id} className="grid gap-4 rounded-[22px] bg-card p-5 ring-1 ring-bone/[0.06] md:grid-cols-[260px_1fr]">
          <div>{r.post ? <PostCard post={r.post} /> : r.user && (
            <Link href={`/u/${r.user.username}`} className="flex items-center gap-3">
              <UserAvatar name={r.user.displayName} url={r.user.avatarUrl} size={56} />
              <span className="font-medium">{r.user.displayName} <span className="text-muted-foreground">@{r.user.username}</span></span>
            </Link>
          )}</div>
          <div className="space-y-3">
            <div>
              <span className="rounded-full bg-destructive/20 px-2.5 py-0.5 text-sm text-destructive">{REASON[r.reason]}</span>
              <p className="mt-2 text-sm text-muted-foreground">
                Reportado por {r.reporter ? `@${r.reporter.username}` : "una cuenta borrada"} el {new Date(r.createdAt).toLocaleString("es")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {r.post && (
                <>
                  <Button size="sm" onClick={() => void act({ action: "hide_post", postId: r.post!.id, reportId: r.id }, "Publicación ocultada")}>Ocultar publicación</Button>
                  <Button size="sm" variant="destructive" onClick={() => void act({ action: "delete_post", postId: r.post!.id, reportId: r.id }, "Publicación borrada")}>Borrar publicación</Button>
                </>
              )}
              {(r.user || r.post) && (
                <Button size="sm" variant="destructive" onClick={() => void act({ action: "suspend_user", userId: r.user?.id ?? r.post!.author.id, reportId: r.id }, "Cuenta suspendida")}>
                  Suspender cuenta
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => void act({ action: "dismiss_report", reportId: r.id }, "Reporte descartado")}>Descartar</Button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Log() {
  const q = useQuery({ queryKey: ["staff-log"], queryFn: () => api<{ entries: LogEntry[] }>("/api/staff/log?limit=50") });
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-muted-foreground">
        <tr><th className="py-2">Fecha</th><th>Quién</th><th>Acción</th><th>Sobre</th><th>Nota</th></tr>
      </thead>
      <tbody>
        {q.data?.entries.map((e) => (
          <tr key={e.id} className="border-t">
            <td className="py-2 pr-3 whitespace-nowrap">{new Date(e.createdAt).toLocaleString("es")}</td>
            <td className="pr-3">@{e.actorUsername}</td>
            <td className="pr-3">{e.action}</td>
            <td className="pr-3">{e.targetUsername ? `@${e.targetUsername}` : e.targetPostId ? "publicación" : "—"}</td>
            <td className="text-muted-foreground">{e.note}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function StaffPage() {
  const me = useMe();
  const [tab, setTab] = useState<"reports" | "log">("reports");
  if (!isStaff(me.data)) return <p className="py-16 text-center text-muted-foreground">Solo para el equipo de moderación.</p>;
  if (me.data?.mustEnableMfa) {
    return (
      <p className="py-16 text-center text-muted-foreground">
        Activa la <Link href="/settings#seguridad" className="text-primary underline">verificación en dos pasos</Link> para usar las herramientas de moderación.
      </p>
    );
  }
  return (
    <div>
      <h1 className="mb-6 font-serif text-5xl tracking-tight">Moderación</h1>
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-6">
        <TabsList>
          <TabsTrigger value="reports">Reportes pendientes</TabsTrigger>
          <TabsTrigger value="log">Registro de auditoría</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "reports" ? <Reports /> : <Log />}
    </div>
  );
}
