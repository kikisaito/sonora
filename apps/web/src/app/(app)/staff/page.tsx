"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { isStaff, useMe } from "@/lib/hooks";
import type { LogEntry, Page, ReportItem, StaffArcoRequest } from "@/lib/types";
import { ARCO_LABELS, ARCO_STATUS } from "@/components/app/privacy-settings";
import { PostCard } from "@/components/post/post-card";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BadgeGrants, MetricsPanel, TeamPanel } from "@/components/staff/owner-panel";

const REASON: Record<string, string> = { spam: "Spam", offensive: "Contenido ofensivo", impersonation: "Suplantación", copyright: "Derechos de autor", underage: "Menor de edad" };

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
        <li key={r.id} className="grid grid-cols-1 gap-4 rounded-[22px] p-5 glass md:grid-cols-[260px_1fr]">
          <div>{r.post ? <PostCard post={r.post} /> : r.user && (
            <Link href={`/@${r.user.username}`} className="flex items-center gap-3">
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

/** Solicitudes de derechos ARCO: la que vence antes, primero (plazo de 20 días hábiles). */
function ArcoRequests() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["staff-arco"], queryFn: () => api<Page<StaffArcoRequest>>("/api/staff/arco") });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  async function update(id: string, status: "in_progress" | "resolved" | "rejected") {
    try {
      await api(`/api/staff/arco/${id}`, { method: "PATCH", body: { status, response: answers[id] || null } });
      await qc.invalidateQueries({ queryKey: ["staff-arco"] });
      toast.success("Solicitud actualizada");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  if (q.isError) return <p>{errorMessage(q.error)}</p>;
  if (q.isSuccess && !q.data.items.length) return <p className="py-16 text-center text-muted-foreground">No hay solicitudes ARCO abiertas.</p>;
  return (
    <ul className="space-y-3">
      {q.data?.items.map((r) => (
        <li key={r.id} className="space-y-2 rounded-2xl p-4 glass">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="font-semibold">{ARCO_LABELS[r.right]}</span>
            <span className={r.overdue ? "font-semibold text-red-300" : "text-white/70"}>
              {ARCO_STATUS[r.status]}, vence el {new Date(r.dueAt).toLocaleDateString("es-MX")}
              {r.overdue ? " (vencida)" : ""}
            </span>
          </div>
          <p className="text-sm text-white/70">
            @{r.user.username ?? "sin usuario"} ({r.user.email})
          </p>
          <p className="whitespace-pre-wrap text-sm">{r.details}</p>
          <textarea
            aria-label="Respuesta para la persona"
            className="w-full rounded-xl border border-white/15 bg-transparent p-2 text-sm"
            placeholder="Respuesta (obligatoria para resolver o rechazar)"
            maxLength={2000}
            value={answers[r.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [r.id]: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            {r.status === "pending" && (
              <Button size="sm" variant="secondary" onClick={() => void update(r.id, "in_progress")}>
                En revisión
              </Button>
            )}
            <Button size="sm" onClick={() => void update(r.id, "resolved")}>
              Resolver
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void update(r.id, "rejected")}>
              Rechazar
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function StaffPage() {
  const me = useMe();
  // Métricas e insignias: solo la cuenta dueña (rol dev); la API lo vuelve a comprobar
  const owner = me.data?.role === "dev";
  const [tab, setTab] = useState<"metrics" | "badges" | "team" | "reports" | "arco" | "log" | null>(null);
  const current = tab ?? (owner ? "metrics" : "reports");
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
      <h1 className="mb-6 font-display text-5xl tracking-tight">{owner ? "Panel de Sonora" : "Moderación"}</h1>
      <Tabs value={current} onValueChange={(v) => setTab(v as typeof tab)} className="mb-6">
        <TabsList className="flex-wrap">
          {owner && <TabsTrigger value="metrics">Métricas</TabsTrigger>}
          {owner && <TabsTrigger value="badges">Insignias</TabsTrigger>}
          {owner && <TabsTrigger value="team">Equipo</TabsTrigger>}
          <TabsTrigger value="reports">Reportes pendientes</TabsTrigger>
          <TabsTrigger value="arco">Solicitudes ARCO</TabsTrigger>
          <TabsTrigger value="log">Registro de auditoría</TabsTrigger>
        </TabsList>
      </Tabs>
      {current === "metrics" ? (
        <MetricsPanel />
      ) : current === "badges" ? (
        <BadgeGrants />
      ) : current === "team" ? (
        <TeamPanel />
      ) : current === "reports" ? (
        <Reports />
      ) : current === "arco" ? (
        <ArcoRequests />
      ) : (
        <Log />
      )}
    </div>
  );
}
