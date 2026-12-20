"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fullDate, timeAgo } from "@/lib/time";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { isStaff, useMe } from "@/lib/hooks";
import type { LogEntry, Page, ReportItem, StaffArcoRequest } from "@/lib/types";
import { ARCO_LABELS, ARCO_STATUS } from "@/components/app/privacy-settings";
import { PostCard } from "@/components/post/post-card";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { BadgeGrants, MetricsPanel, TeamPanel } from "@/components/staff/owner-panel";

const REASON: Record<string, string> = { spam: "Spam", offensive: "Contenido ofensivo", impersonation: "Suplantación", copyright: "Derechos de autor", underage: "Menor de edad" };

type Pending = { body: Record<string, unknown>; ok: string; title: string; danger: boolean } | null;

/**
 * Confirmar una acción de moderación, con una nota opcional para el registro.
 * Sustituye al prompt() del navegador: se ve qué se va a hacer y las
 * peligrosas (borrar, suspender) piden confirmarse en rojo.
 */
function ConfirmAction({ pending, onClose, onDone }: { pending: Pending; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!pending) return null;
  async function confirm() {
    setBusy(true);
    try {
      await api("/api/staff/actions", { method: "POST", body: { ...pending!.body, note: note.trim() || undefined } });
      toast.success(pending!.ok);
      setNote("");
      onDone();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pending.title}</DialogTitle>
          <DialogDescription>Queda en el registro de auditoría con tu @usuario. Puedes añadir una nota para el resto del equipo.</DialogDescription>
        </DialogHeader>
        <textarea
          aria-label="Nota para el registro (opcional)"
          placeholder="Nota (opcional)"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="min-h-20 w-full rounded-2xl border border-white/15 bg-transparent p-3 text-sm"
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant={pending.danger ? "destructive" : "default"} onClick={() => void confirm()} disabled={busy}>
            {busy ? "Aplicando…" : "Confirmar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Reports() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["staff-reports"], queryFn: () => api<Page<ReportItem>>("/api/staff/reports") });
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState<string | null>(null);
  if (q.isError) return <p className="text-muted-foreground">{errorMessage(q.error)}</p>;
  if (q.isPending) return <p className="text-white/65">Cargando reportes…</p>;
  if (!q.data.items.length) return <p className="py-16 text-center text-muted-foreground">No hay reportes pendientes.</p>;
  const counts = q.data.items.reduce<Record<string, number>>((acc, r) => ((acc[r.reason] = (acc[r.reason] ?? 0) + 1), acc), {});
  const items = reason ? q.data.items.filter((r) => r.reason === reason) : q.data.items;
  return (
    <>
      <div role="group" aria-label="Filtrar por motivo" className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {[[null, `Todos (${q.data.items.length})`] as const, ...Object.entries(counts).map(([k, n]) => [k, `${REASON[k] ?? k} (${n})`] as const)].map(([k, label]) => (
          <button
            key={k ?? "todos"}
            type="button"
            aria-pressed={reason === k}
            onClick={() => setReason(k)}
            className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold ${reason === k ? "bg-white text-black" : "bg-white/[0.07] text-white/70 hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="space-y-4">
        {items.map((r) => (
          <li key={r.id} className="grid grid-cols-1 gap-4 rounded-[22px] p-4 glass sm:p-5 md:grid-cols-[260px_1fr]">
            <div>
              {r.post ? (
                <PostCard post={r.post} />
              ) : (
                r.user && (
                  <Link href={`/@${r.user.username}`} className="flex items-center gap-3">
                    <UserAvatar name={r.user.displayName} url={r.user.avatarUrl} size={56} />
                    <span className="font-medium">
                      {r.user.displayName} <span className="text-muted-foreground">@{r.user.username}</span>
                    </span>
                  </Link>
                )
              )}
            </div>
            <div className="space-y-3">
              <div>
                <span className="rounded-full bg-destructive/20 px-2.5 py-0.5 text-sm text-destructive">{REASON[r.reason]}</span>
                <p className="mt-2 text-sm text-muted-foreground">
                  {r.post ? "Publicación" : "Perfil"} reportado por {r.reporter ? `@${r.reporter.username}` : "una cuenta borrada"},{" "}
                  <time dateTime={r.createdAt} title={fullDate(r.createdAt)}>
                    {timeAgo(r.createdAt)}
                  </time>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {r.post && (
                  <>
                    <Button size="sm" onClick={() => setPending({ body: { action: "hide_post", postId: r.post!.id, reportId: r.id }, ok: "Publicación ocultada", title: "¿Ocultar esta publicación?", danger: false })}>
                      Ocultar publicación
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => setPending({ body: { action: "delete_post", postId: r.post!.id, reportId: r.id }, ok: "Publicación borrada", title: "¿Borrar esta publicación?", danger: true })}>
                      Borrar publicación
                    </Button>
                  </>
                )}
                {(r.user || r.post) && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() =>
                      setPending({
                        body: { action: "suspend_user", userId: r.user?.id ?? r.post!.author.id, reportId: r.id },
                        ok: "Cuenta suspendida",
                        title: `¿Suspender a @${r.user?.username ?? r.post!.author.username}?`,
                        danger: true,
                      })
                    }
                  >
                    Suspender cuenta
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setPending({ body: { action: "dismiss_report", reportId: r.id }, ok: "Reporte descartado", title: "¿Descartar el reporte?", danger: false })}>
                  Descartar
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmAction
        pending={pending}
        onClose={() => setPending(null)}
        onDone={() => {
          setPending(null);
          void qc.invalidateQueries({ queryKey: ["staff-reports"] });
          void qc.invalidateQueries({ queryKey: ["staff-log"] });
        }}
      />
    </>
  );
}

const ACCION: Record<string, string> = {
  hide_post: "Ocultó una publicación",
  unhide_post: "Volvió a mostrar una publicación",
  delete_post: "Borró una publicación",
  suspend_user: "Suspendió una cuenta",
  reactivate_user: "Reactivó una cuenta",
  resolve_report: "Resolvió un reporte",
  dismiss_report: "Descartó un reporte",
  change_role: "Cambió un rol",
  merge_songs: "Unió canciones duplicadas",
  merge_artists: "Unió artistas duplicados",
};

/** Registro de auditoría: tabla en el escritorio y tarjetas en el móvil, con las acciones en palabras. */
function Log() {
  const q = useQuery({ queryKey: ["staff-log"], queryFn: () => api<{ entries: LogEntry[] }>("/api/staff/log?limit=50") });
  if (q.isError) return <p className="text-muted-foreground">{errorMessage(q.error)}</p>;
  if (q.isPending) return <p className="text-white/65">Cargando registro…</p>;
  if (!q.data.entries.length) return <p className="py-16 text-center text-muted-foreground">Todavía no hay acciones registradas.</p>;
  const sobre = (e: LogEntry) => (e.targetUsername ? `@${e.targetUsername}` : e.targetPostId ? "una publicación" : "");
  return (
    <>
      <ul className="space-y-2 md:hidden">
        {q.data.entries.map((e) => (
          <li key={e.id} className="rounded-2xl p-4 glass text-sm">
            <p>
              <span className="font-semibold">@{e.actorUsername}</span> {ACCION[e.action]?.toLowerCase() ?? e.action}
              {sobre(e) && <span className="text-white/70"> ({sobre(e)})</span>}
            </p>
            {e.note && <p className="mt-1 text-white/70">«{e.note}»</p>}
            <p className="mt-1 text-xs text-white/55" title={fullDate(e.createdAt)}>
              {timeAgo(e.createdAt)}
            </p>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-hidden rounded-[22px] glass md:block">
        <table className="w-full text-left text-sm">
          <thead className="text-white/60">
            <tr>
              <th className="px-4 py-3 font-medium">Cuándo</th>
              <th className="px-4 py-3 font-medium">Quién</th>
              <th className="px-4 py-3 font-medium">Acción</th>
              <th className="px-4 py-3 font-medium">Sobre</th>
              <th className="px-4 py-3 font-medium">Nota</th>
            </tr>
          </thead>
          <tbody>
            {q.data.entries.map((e) => (
              <tr key={e.id} className="border-t border-white/10">
                <td className="whitespace-nowrap px-4 py-3 text-white/70" title={fullDate(e.createdAt)}>
                  {timeAgo(e.createdAt)}
                </td>
                <td className="px-4 py-3 font-medium">@{e.actorUsername}</td>
                <td className="px-4 py-3">{ACCION[e.action] ?? e.action}</td>
                <td className="px-4 py-3 text-white/70">{sobre(e) || "Sin objetivo"}</td>
                <td className="px-4 py-3 text-white/70">{e.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** «quedan 3 días», «vence hoy» */
function diasHasta(iso: string): string {
  const d = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  return d <= 0 ? "vence hoy" : d === 1 ? "queda 1 día" : `quedan ${d} días`;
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
              {ARCO_STATUS[r.status]}, {r.overdue ? "vencida el " : "vence el "}
              {new Date(r.dueAt).toLocaleDateString("es-MX")}
              {!r.overdue && ` (${diasHasta(r.dueAt)})`}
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
            <Button size="sm" disabled={!answers[r.id]?.trim()} onClick={() => void update(r.id, "resolved")}>
              Resolver
            </Button>
            <Button size="sm" variant="ghost" disabled={!answers[r.id]?.trim()} onClick={() => void update(r.id, "rejected")}>
              Rechazar
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

type StaffTab = "metrics" | "badges" | "team" | "reports" | "arco" | "log";
const TAB_IDS: StaffTab[] = ["metrics", "badges", "team", "reports", "arco", "log"];

export default function StaffPage() {
  return (
    <Suspense fallback={<p className="text-white/65">Cargando…</p>}>
      <StaffContent />
    </Suspense>
  );
}

function StaffContent() {
  const me = useMe();
  // Métricas e insignias: solo la cuenta dueña (rol dev); la API lo vuelve a comprobar
  const owner = me.data?.role === "dev";
  const router = useRouter();
  const search = useSearchParams();
  const fromUrl = search.get("seccion") as StaffTab | null;
  const allowed = TAB_IDS.filter((t) => owner || !["metrics", "badges", "team"].includes(t));
  const current: StaffTab = fromUrl && allowed.includes(fromUrl) ? fromUrl : owner ? "metrics" : "reports";
  const setTab = (v: StaffTab) => router.replace(`/staff?seccion=${v}`, { scroll: false });
  const staffOk = isStaff(me.data) && !me.data?.mustEnableMfa;
  // Cuentas en las pestañas (las mismas consultas que usan las secciones: no se pide nada de más)
  const reports = useQuery({ queryKey: ["staff-reports"], queryFn: () => api<Page<ReportItem>>("/api/staff/reports"), enabled: staffOk });
  const arco = useQuery({ queryKey: ["staff-arco"], queryFn: () => api<Page<StaffArcoRequest>>("/api/staff/arco"), enabled: staffOk });
  if (!isStaff(me.data)) return <p className="py-16 text-center text-muted-foreground">Solo para el equipo de moderación.</p>;
  if (me.data?.mustEnableMfa) {
    return (
      <p className="py-16 text-center text-muted-foreground">
        Activa la <Link href="/settings#seguridad" className="text-primary underline">verificación en dos pasos</Link> para usar las herramientas de moderación.
      </p>
    );
  }
  const nReports = reports.data?.items.length ?? 0;
  const nArco = arco.data?.items.length ?? 0;
  const vencidas = arco.data?.items.filter((r) => r.overdue).length ?? 0;
  const TABS: { id: StaffTab; label: string; badge?: number; alert?: boolean }[] = [
    ...(owner
      ? [
          { id: "metrics" as const, label: "Métricas" },
          { id: "badges" as const, label: "Insignias" },
          { id: "team" as const, label: "Equipo" },
        ]
      : []),
    { id: "reports", label: "Reportes", badge: nReports },
    { id: "arco", label: "Solicitudes ARCO", badge: nArco, alert: vencidas > 0 },
    { id: "log", label: "Registro" },
  ];
  return (
    <div>
      <h1 className="mb-2 font-display text-5xl tracking-tight">{owner ? "Panel de Sonora" : "Moderación"}</h1>
      <p className="mb-6 text-sm text-white/65">
        {nReports ? `${nReports} ${nReports === 1 ? "reporte pendiente" : "reportes pendientes"}` : "Sin reportes pendientes"}
        {nArco ? `, ${nArco} ${nArco === 1 ? "solicitud ARCO abierta" : "solicitudes ARCO abiertas"}` : ""}
        {vencidas ? ` (${vencidas} ${vencidas === 1 ? "vencida" : "vencidas"})` : ""}.
      </p>
      <div role="tablist" aria-label="Secciones del panel" className="-mx-4 mb-6 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={current === t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-(--dur-base) ${current === t.id ? "bg-white text-black" : "bg-white/[0.07] text-white/70 hover:text-white"}`}
          >
            {t.label}
            {t.badge ? (
              <span
                className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold ${t.alert ? "bg-red-400 text-black" : current === t.id ? "bg-black text-white" : "bg-white text-black"}`}
              >
                {t.badge > 99 ? "99+" : t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>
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
