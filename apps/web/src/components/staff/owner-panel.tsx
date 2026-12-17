"use client";

import Link from "next/link";
import { useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { DayCount, GrantedBadge, GrantedBadges, NewMember, Page, StaffMetrics, StaffTeam } from "@/lib/types";
import { UserAvatar } from "@/components/app/user-avatar";
import { UserPicker } from "@/components/app/user-picker";
import { Button } from "@/components/ui/button";
import { cover } from "@/lib/cover";

const n = (x: number) => x.toLocaleString("es-MX");

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="glass rounded-[22px] p-4">
      <div className="font-display text-4xl leading-none">{n(value)}</div>
      <div className="mt-1 text-sm text-white/70">{label}</div>
      {note && <div className="text-xs text-white/55">{note}</div>}
    </div>
  );
}

/** Barras por día (30 días). Cada barra lleva su valor para lectores de pantalla. */
function Bars({ title, data }: { title: string; data: DayCount[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((a, d) => a + d.count, 0);
  const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
  return (
    <figure className="glass rounded-[22px] p-4">
      <figcaption className="mb-3 flex items-baseline justify-between gap-2">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-white/65">{n(total)} en 30 días</span>
      </figcaption>
      <ol className="flex h-32 items-end gap-[3px]" aria-label={title}>
        {data.map((d) => (
          <li key={d.day} className="flex h-full flex-1 items-end" title={`${label(d.day)}: ${d.count}`}>
            <span className="block w-full rounded-t-sm bg-white/85" style={{ height: `${d.count ? Math.max(4, (d.count / max) * 100) : 1}%`, opacity: d.count ? 1 : 0.25 }} />
            <span className="sr-only">
              {label(d.day)}: {d.count}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-1 flex justify-between text-[11px] text-white/55">
        <span>{data[0] && label(data[0].day)}</span>
        <span>Hoy</span>
      </div>
    </figure>
  );
}

export function MetricsPanel() {
  const q = useQuery({ queryKey: ["staff-metrics"], queryFn: () => api<StaffMetrics>("/api/staff/metrics"), refetchInterval: 5 * 60_000 });
  const members = useInfiniteQuery({
    queryKey: ["staff-members"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<Page<NewMember>>(`/api/staff/members${pageParam ? `?cursor=${pageParam}` : ""}`),
    getNextPageParam: (p) => p.nextCursor,
  });
  if (q.isError) return <p className="text-white/70">{errorMessage(q.error)}</p>;
  if (!q.data) return <p className="text-white/65">Cargando métricas…</p>;
  const m = q.data;
  const people = members.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="space-y-6">
      <p className="text-sm text-white/65">
        Solo conteos y datos que ya son públicos en cada perfil (nombre, @usuario y fecha de alta). Sin correos, IP ni contenido privado. Cada consulta queda registrada.
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Personas" value={m.totals.users} note={`${n(m.totals.onboarded)} terminaron el alta`} />
        <Stat label="Nuevas esta semana" value={m.totals.newLast7Days} note={`${n(m.totals.newLast30Days)} en 30 días`} />
        <Stat label="Activas esta semana" value={m.totals.activeLast7Days} />
        <Stat label="Publicaciones" value={m.totals.posts} />
        <Stat label="Comentarios" value={m.totals.comments} />
        <Stat label="Me gusta" value={m.totals.likes} />
        <Stat label="Reproducciones" value={m.totals.plays} />
        <Stat label="Seguimientos" value={m.totals.follows} />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Bars title="Altas por día" data={m.signupsByDay} />
        <Bars title="Publicaciones por día" data={m.postsByDay} />
      </div>

      {m.topSongs.length > 0 && (
        <section className="glass rounded-[22px] p-4">
          <h2 className="mb-3 font-semibold">Canciones más compartidas (30 días, solo publicaciones públicas)</h2>
          <ol className="space-y-2">
            {m.topSongs.map((s, i) => (
              <li key={s.id} className="flex items-center gap-3">
                <span className="w-5 text-right text-sm text-white/65">{i + 1}</span>
                {s.coverUrl ? <img src={cover(s.coverUrl, 250)} alt="" className="size-10 rounded-md object-cover" /> : <span className="aurora size-10 rounded-md" />}
                <Link href={`/song/${s.id}`} className="min-w-0 flex-1 hover:underline">
                  <div className="truncate font-medium">{s.title}</div>
                  <div className="truncate text-sm text-white/65">{s.artists}</div>
                </Link>
                <span className="text-sm text-white/70">{n(s.posts)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="glass rounded-[22px] p-4">
        <h2 className="mb-3 font-semibold">Quién se ha unido</h2>
        {members.isError && <p className="text-white/70">{errorMessage(members.error)}</p>}
        <ul className="divide-y divide-white/10">
          {people.map((p) => (
            <li key={p.user.id} className="flex items-center gap-3 py-2">
              <UserAvatar name={p.user.displayName} url={p.user.avatarUrl} size={36} />
              <Link href={`/@${p.user.username}`} className="min-w-0 flex-1 hover:underline">
                <div className="truncate font-medium">{p.user.displayName}</div>
                <div className="truncate text-sm text-white/65">{p.user.username ? `@${p.user.username}` : "Sin terminar el alta"}</div>
              </Link>
              <div className="text-right text-sm">
                <div>{new Date(p.joinedAt).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" })}</div>
                <div className="text-white/65">{p.posts === 1 ? "1 publicación" : `${n(p.posts)} publicaciones`}</div>
              </div>
            </li>
          ))}
        </ul>
        {members.hasNextPage && (
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => void members.fetchNextPage()} disabled={members.isFetchingNextPage}>
            Ver más
          </Button>
        )}
      </section>
    </div>
  );
}

const GRANTS: { id: GrantedBadge; label: string; description: string }[] = [
  { id: "socio", label: "Socio", description: "Forma parte del equipo de Sonora" },
  { id: "fundador", label: "Fundador", description: "Estuvo desde el principio" },
  { id: "artista", label: "Artista", description: "Hace música" },
  { id: "colaborador", label: "Colaborador", description: "Ayudó a mejorar Sonora" },
];

export function BadgeGrants() {
  const [username, setUsername] = useState("");
  const [person, setPerson] = useState<GrantedBadges | null>(null);
  const [busy, setBusy] = useState(false);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    await load(username);
  }

  async function load(name: string) {
    const u = name.trim().replace(/^@/, "");
    if (!u) return;
    try {
      setPerson(await api<GrantedBadges>(`/api/staff/badges?username=${encodeURIComponent(u)}`));
    } catch (err) {
      setPerson(null);
      toast.error(errorMessage(err));
    }
  }

  async function toggle(badge: GrantedBadge, granted: boolean) {
    if (!person) return;
    setBusy(true);
    try {
      setPerson(await api<GrantedBadges>("/api/staff/badges", { method: "POST", body: { username: person.username, badge, granted } }));
      toast.success(granted ? "Insignia otorgada" : "Insignia retirada");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-white/65">
        Las insignias de rol (Dev, Moderación) y las que se ganan personalizando el perfil se asignan solas. Aquí das o quitas las especiales.
      </p>
      <form onSubmit={(e) => void find(e)} className="flex max-w-md gap-2">
        <UserPicker
          value={username}
          onChange={setUsername}
          onPick={(u) => {
            setUsername(`@${u.username}`);
            void load(u.username);
          }}
          label="Usuario"
        />
        <Button type="submit">Buscar</Button>
      </form>
      {person && (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {GRANTS.map((g) => {
            const has = person.badges.includes(g.id);
            return (
              <li key={g.id} className="glass flex items-center gap-3 rounded-[22px] p-4">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{g.label}</div>
                  <div className="text-sm text-white/65">{g.description}</div>
                </div>
                <Button size="sm" variant={has ? "secondary" : "default"} disabled={busy} onClick={() => void toggle(g.id, !has)}>
                  {has ? "Quitar" : `Dar a @${person.username}`}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const INVITE_STATUS: Record<StaffTeam["invitations"][number]["status"], string> = {
  pending: "Esperando respuesta",
  declined: "Rechazó la invitación",
  accepted: "Aceptó",
  revoked: "Retirada",
};

/**
 * Equipo de moderación: invitar a alguien (le llega un aviso para aceptar o
 * rechazar) y quitar a quien ya está. Moderación revisa reportes y ARCO.
 */
export function TeamPanel() {
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["staff-team"], queryFn: () => api<StaffTeam>("/api/staff/team") });

  async function run(p: Promise<StaffTeam>, ok: string) {
    setBusy(true);
    try {
      qc.setQueryData(["staff-team"], await p);
      toast.success(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const invite = (name: string) =>
    void run(api<StaffTeam>("/api/staff/team", { method: "POST", body: { username: name.trim().replace(/^@/, "") } }), "Invitación enviada: le llegará un aviso para aceptar o rechazar").then(() => setUsername(""));
  const remove = (id: string, ok: string) => void run(api<StaffTeam>(`/api/staff/team?userId=${encodeURIComponent(id)}`, { method: "DELETE" }), ok);

  return (
    <div className="space-y-6">
      <p className="text-sm text-white/65">
        Quien esté en Moderación puede revisar reportes y solicitudes ARCO. No es una insignia: es un permiso. La persona decide si acepta y necesita la verificación en dos pasos para usar el panel.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (username.trim()) invite(username);
        }}
        className="flex max-w-md gap-2"
      >
        <UserPicker value={username} onChange={setUsername} onPick={(u) => invite(u.username)} label="Invitar a moderar" placeholder="@usuario a invitar" />
        <Button type="submit" disabled={busy || !username.trim()}>
          Invitar
        </Button>
      </form>
      {q.isError && <p role="alert">{errorMessage(q.error)}</p>}
      {q.data && (
        <>
          <section className="space-y-2">
            <h3 className="font-display text-xl">Equipo</h3>
            <ul className="space-y-2">
              {q.data.members.map((m) => (
                <li key={m.user.id} className="glass flex items-center gap-3 rounded-[22px] p-3">
                  <UserAvatar name={m.user.displayName} url={m.user.avatarUrl} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{m.user.displayName}</div>
                    <div className="text-xs text-white/65">
                      @{m.user.username}. {m.role === "dev" ? "Cuenta dueña" : "Moderación"}
                      {!m.mfa && ". Le falta activar la verificación en dos pasos"}
                    </div>
                  </div>
                  {m.role === "admin" && (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => remove(m.user.id, `${m.user.displayName} ya no está en Moderación`)}>
                      Quitar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {q.data.invitations.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-display text-xl">Invitaciones</h3>
              <ul className="space-y-2">
                {q.data.invitations.map((i) => (
                  <li key={i.user.id} className="glass flex items-center gap-3 rounded-[22px] p-3">
                    <UserAvatar name={i.user.displayName} url={i.user.avatarUrl} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{i.user.displayName}</div>
                      <div className="text-xs text-white/65">
                        @{i.user.username}. {INVITE_STATUS[i.status]}
                      </div>
                    </div>
                    {i.status === "pending" ? (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => remove(i.user.id, "Invitación retirada")}>
                        Retirar
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => invite(i.user.username)}>
                        Invitar otra vez
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
