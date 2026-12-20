"use client";

import { SettingsNav } from "@/components/app/settings-nav";
import { SEARCH_KINDS, saveSearchPrefs, useSearchPrefs } from "@/lib/search-prefs";
import { clearRecent } from "@/lib/recent-searches";
import { setSoundsEnabled, soundsEnabled, SOUNDS_EVENT } from "@/lib/sounds";
import { FontPicker } from "@/components/post/post-style";
import { BackdropEditor } from "@/components/profile/backdrop-editor";
import { lazyPart } from "@/lib/lazy-part";
import { DEFAULT_BUTTON, resetButtonPrefs, saveButtonPrefs, useButtonPrefs } from "@/lib/explore-button";
import { ExploreButtonFace } from "@/components/explore/explore-filter";
import { Chapa, useMyBadges } from "@/components/app/badges";

/** El recortador solo se descarga al elegir una foto. */
const ImageCropper = lazyPart(() => import("@/components/profile/image-cropper").then((m) => m.ImageCropper));
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { useGenres, useMe } from "@/lib/hooks";
import type { AudienceGroup, FollowRequest, Page, Profile, UserCard } from "@/lib/types";
import { PrivacySection } from "@/components/app/privacy-settings";
import { UserAvatar } from "@/components/app/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

/** Tono del aura de tu perfil (solo en tu perfil; la app es blanco y negro). */
const ACCENTS = ["#ffffff", "#a3a3a3", "#8fa3bc", "#b59cdb", "#e07a8f", "#ff7a59", "#d9a441", "#6fc2b4"];

function Card({ id, nav, title, children }: { id?: string; nav?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} data-nav={nav} className="scroll-mt-40 space-y-4 rounded-[28px] p-6 glass">
      <h2 className="font-display text-3xl">{title}</h2>
      {children}
    </section>
  );
}

function ProfileSection({ username }: { username: string }) {
  const profile = useQuery({ queryKey: ["profile", username], queryFn: () => api<Profile>(`/api/users/${username}`) });
  if (!profile.data) return null;
  // El formulario se crea con los datos ya cargados (sin copiar estado en un efecto)
  return <ProfileForm key={profile.data.id} p={profile.data} />;
}

function ProfileForm({ p }: { p: Profile }) {
  const qc = useQueryClient();
  const genres = useGenres();
  const [form, setForm] = useState({
    displayName: p.displayName,
    bio: p.bio ?? "",
    location: p.location ?? "",
    accentColor: p.accentColor ?? ACCENTS[0]!,
    nameFont: p.nameFont,
    favoriteGenreIds: p.favoriteGenres.map((g) => g.id),
  });

  async function save() {
    try {
      await api("/api/me", { method: "PATCH", body: { ...form, bio: form.bio || null, location: form.location || null } });
      document.documentElement.style.setProperty("--brand", form.accentColor);
      await qc.invalidateQueries();
      toast.success("Perfil guardado");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  // Antes de subir, se elige qué parte de la foto se ve (ImageCropper)
  const [crop, setCrop] = useState<{ kind: "avatar" | "banner"; file: File } | null>(null);

  async function upload(kind: "avatar" | "banner", file: File | undefined) {
    if (!file) return;
    const fd = new FormData();
    fd.set("image", file);
    try {
      await api(`/api/me/${kind}`, { method: "POST", form: fd });
      await qc.invalidateQueries();
      toast.success(kind === "avatar" ? "Foto actualizada" : "Portada actualizada");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <>
    <Card id="perfil" nav="Perfil" title="Perfil">
      <div className="flex flex-wrap items-center gap-3">
        {<UserAvatar name={p.displayName} url={p.avatarUrl} size={72} />}
        <label className="inline-flex h-9 cursor-pointer items-center rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/15 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white/50">
          Cambiar foto
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setCrop({ kind: "avatar", file: f }); }} />
        </label>
        <label className="inline-flex h-9 cursor-pointer items-center rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/15 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white/50">
          Cambiar portada
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setCrop({ kind: "banner", file: f }); }} />
        </label>
        {p.bannerUrl && (
          <button type="button" className="inline-flex h-9 items-center rounded-full px-3 text-sm text-white/65 hover:bg-white/[0.07] hover:text-white" onClick={() => void api("/api/me/banner", { method: "DELETE" }).then(() => qc.invalidateQueries())}>
            Quitar portada
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="dn">Nombre</Label>
          <Input id="dn" maxLength={50} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="loc">Ubicación</Label>
          <Input id="loc" maxLength={60} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bio">Biografía</Label>
        <Textarea id="bio" maxLength={300} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label>Géneros favoritos</Label>
        <div className="flex flex-wrap gap-1.5">
          {genres.data?.map((g) => {
            const on = form.favoriteGenreIds.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={on}
                onClick={() => setForm({ ...form, favoriteGenreIds: on ? form.favoriteGenreIds.filter((x) => x !== g.id) : [...form.favoriteGenreIds, g.id].slice(0, 10) })}
                className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                {g.name}
              </button>
            );
          })}
        </div>
      </div>
      <div className="space-y-2">
        <Label>Tono del aura de tu perfil</Label>
        <div className="flex items-center gap-2">
          {ACCENTS.map((c) => (
            <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={form.accentColor === c} onClick={() => setForm({ ...form, accentColor: c })} className={`size-8 rounded-full border-2 ${form.accentColor === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />
          ))}
          <input type="color" aria-label="Color personalizado" value={form.accentColor} onChange={(e) => setForm({ ...form, accentColor: e.target.value })} className="size-8 bg-transparent" />
        </div>
      </div>
      {crop && <ImageCropper
        file={crop?.file ?? null}
        shape={crop?.kind === "banner" ? "banner" : "circle"}
        onCancel={() => setCrop(null)}
        onDone={async (f) => {
          await upload(crop!.kind, f);
          setCrop(null);
        }}
      />}
      <FontPicker legend="Letra de tu nombre" value={form.nameFont} onChange={(nameFont) => setForm({ ...form, nameFont })} sample={form.displayName || "Tu nombre"} />
      <Button onClick={() => void save()}>Guardar perfil</Button>
    </Card>
    <BackdropEditor username={p.username} />
    </>
  );
}

function AccountSection() {
  const qc = useQueryClient();
  const me = useMe();
  const [username, setUsername] = useState("");
  if (!me.data) return null;
  return (
    <Card id="cuenta" nav="Cuenta" title="Cuenta y privacidad">
      <div className="space-y-1.5">
        <Label htmlFor="un">@usuario</Label>
        <div className="flex gap-2">
          <Input id="un" placeholder={me.data.username ?? ""} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} />
          <Button
            variant="secondary"
            disabled={!username}
            onClick={() =>
              void api("/api/me/username", { method: "PUT", body: { username } })
                .then(() => {
                  toast.success("@usuario cambiado");
                  setUsername("");
                  return qc.invalidateQueries();
                })
                .catch((e) => toast.error(errorMessage(e)))
            }
          >
            Cambiar
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Puedes cambiarlo una vez cada 30 días; tu @usuario anterior queda reservado para ti 30 días.
          {me.data.nextUsernameChangeAt && ` Próximo cambio: ${new Date(me.data.nextUsernameChangeAt).toLocaleDateString("es")}.`}
        </p>
      </div>
      <label className="flex items-center justify-between gap-4">
        <span>
          <span className="block font-medium">Perfil privado</span>
          <span className="text-sm text-muted-foreground">Solo las personas que apruebes verán tus publicaciones. Nunca aparecerás en Explorar.</span>
        </span>
        <Switch
          checked={me.data.isPrivate}
          onCheckedChange={(v) =>
            void api("/api/me/privacy", { method: "PUT", body: { isPrivate: v } })
              .then(() => qc.invalidateQueries())
              .catch((e) => toast.error(errorMessage(e)))
          }
        />
      </label>
    </Card>
  );
}

function RequestsSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["requests"], queryFn: () => api<Page<FollowRequest>>("/api/me/requests") });
  if (!q.data?.items.length) return null;
  const act = (userId: string, action: "accept" | "reject") =>
    void api(`/api/me/requests/${userId}`, { method: "POST", body: { action } })
      .then(() => qc.invalidateQueries({ queryKey: ["requests"] }))
      .catch((e) => toast.error(errorMessage(e)));
  return (
    <Card id="solicitudes" nav="Solicitudes" title={`Solicitudes de seguimiento (${q.data.items.length})`}>
      <ul className="space-y-2">
        {q.data.items.map((r) => (
          <li key={r.id} className="flex items-center gap-3">
            <UserAvatar name={r.user.displayName} url={r.user.avatarUrl} />
            <span className="flex-1 truncate">
              {r.user.displayName} <span className="text-sm text-muted-foreground">@{r.user.username}</span>
            </span>
            <Button size="sm" onClick={() => act(r.id, "accept")}>
              Aceptar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => act(r.id, "reject")}>
              Rechazar
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function GroupsSection({ username }: { username: string }) {
  const qc = useQueryClient();
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => api<{ groups: AudienceGroup[] }>("/api/me/groups").then((r) => r.groups) });
  const followers = useQuery({ queryKey: ["people", username, "followers"], queryFn: () => api<Page<UserCard>>(`/api/users/${username}/followers?limit=50`) });
  const [open, setOpen] = useState<string | null>(null);
  const members = useQuery({ queryKey: ["members", open], queryFn: () => api<{ members: UserCard[] }>(`/api/me/groups/${open}/members`).then((r) => r.members), enabled: !!open });
  const [name, setName] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["groups"] }).then(() => qc.invalidateQueries({ queryKey: ["members"] }));
  const fail = (e: unknown) => toast.error(errorMessage(e));

  return (
    <Card id="grupos" nav="Grupos" title="Grupos (Amigos cercanos y otros)">
      <p className="text-sm text-muted-foreground">
        Un grupo es una lista de personas para compartir publicaciones solo con ellas: al publicar, elige «Grupo» en la visibilidad. Solo puedes añadir a
        personas que te siguen y nadie sabe que está en un grupo.
      </p>
      <ul className="space-y-2">
        {groups.data?.map((g) => (
          <li key={g.id} className="rounded-xl border">
            <button className="flex w-full items-center justify-between p-3 text-left" onClick={() => setOpen(open === g.id ? null : g.id)} aria-expanded={open === g.id}>
              <span className="font-medium">{g.name}</span>
              <span className="text-sm text-muted-foreground">{g.memberCount} personas</span>
            </button>
            {open === g.id && (
              <div className="space-y-3 border-t p-3">
                <ul className="flex flex-wrap gap-1.5">
                  {members.data?.map((m) => (
                    <li key={m.id} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">
                      @{m.username}
                      <button aria-label={`Quitar a ${m.username}`} onClick={() => void api(`/api/me/groups/${g.id}/members/${m.id}`, { method: "DELETE" }).then(refresh).catch(fail)}>
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
                {followers.data && followers.data.items.length === 0 && (
                  <p className="text-sm text-muted-foreground">Todavía no te sigue nadie. Cuando alguien te siga, podrás añadirlo aquí.</p>
                )}
                <select
                  className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
                  value=""
                  aria-label="Añadir un seguidor"
                  onChange={(e) => e.target.value && void api(`/api/me/groups/${g.id}/members`, { method: "POST", body: { userId: e.target.value } }).then(refresh).catch(fail)}
                >
                  <option value="">Añadir un seguidor…</option>
                  {followers.data?.items
                    .filter((f) => !members.data?.some((m) => m.id === f.id))
                    .map((f) => (
                      <option key={f.id} value={f.id} className="bg-popover">
                        {f.displayName} (@{f.username})
                      </option>
                    ))}
                </select>
                {!g.isCloseFriends && (
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void api(`/api/me/groups/${g.id}`, { method: "DELETE" }).then(refresh).catch(fail)}>
                    Borrar grupo
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void api("/api/me/groups", { method: "POST", body: { name } })
            .then(() => {
              setName("");
              return refresh();
            })
            .catch(fail);
        }}
      >
        <Input placeholder="Crea otro grupo, por ejemplo: Familia" aria-label="Nombre del grupo nuevo" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={!name.trim()}>
          Crear
        </Button>
      </form>
    </Card>
  );
}

function SecuritySection() {
  const qc = useQueryClient();
  const me = useMe();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ qr: string; secret: string; backupCodes: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState({ current: "", next: "" });
  if (!me.data) return null;

  async function enable() {
    const { data, error } = await authClient.twoFactor.enable(me.data?.hasPassword ? { password } : {});
    if (error || !data) return toast.error(authErrorMessage(error));
    const uri = (data as { totpURI: string }).totpURI;
    const QRCode = (await import("qrcode")).default; // solo al activar la verificación en dos pasos
    setSetup({ qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }), secret: new URL(uri).searchParams.get("secret") ?? "", backupCodes: (data as { backupCodes: string[] }).backupCodes });
  }

  async function confirm() {
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, "") });
    if (error) return toast.error(authErrorMessage(error));
    toast.success("Verificación en dos pasos activada");
    setSetup(null);
    setPassword("");
    setCode("");
    await qc.invalidateQueries({ queryKey: ["me"] });
  }

  async function disable() {
    const { error } = await authClient.twoFactor.disable(me.data?.hasPassword ? { password } : {});
    if (error) return toast.error(authErrorMessage(error));
    toast.success("Verificación en dos pasos desactivada");
    setPassword("");
    await qc.invalidateQueries({ queryKey: ["me"] });
  }

  async function changePassword() {
    if (pw.next.length < 12) return toast.error("La contraseña nueva debe tener al menos 12 caracteres");
    const { error } = await authClient.changePassword({ currentPassword: pw.current, newPassword: pw.next, revokeOtherSessions: true });
    if (error) return toast.error(authErrorMessage(error));
    toast.success("Contraseña cambiada. Se cerraron tus otras sesiones.");
    setPw({ current: "", next: "" });
  }

  return (
    <Card id="seguridad" nav="Seguridad" title="Seguridad">
      <div className="space-y-3">
        <h3 className="font-medium">Verificación en dos pasos {me.data.mfaEnabled ? "✅ activada" : "(desactivada)"}</h3>
        <p className="text-sm text-muted-foreground">
          Además de tu contraseña, te pediremos un código de una app autenticadora (Google Authenticator, Authy, 1Password…).
          {me.data.role !== "user" && " Es obligatoria para el staff."}
        </p>
        {!setup ? (
          <div className="space-y-2">
            {!me.data.hasPassword && <p className="text-sm text-white/65">Entras con Google, así que no hace falta contraseña: se usa tu sesión actual.</p>}
            <div className="flex flex-wrap gap-2">
              {me.data.hasPassword && (
                <PasswordInput placeholder="Tu contraseña de Sonora" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} wrapperClassName="max-w-xs" />
              )}
              {me.data.mfaEnabled ? (
                <Button variant="destructive" disabled={me.data.hasPassword && !password} onClick={() => void disable()}>
                  Desactivar
                </Button>
              ) : (
                <Button disabled={me.data.hasPassword && !password} onClick={() => void enable()}>
                  Activar
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border p-4">
            <p className="text-sm">1. Escanea este código con tu app autenticadora:</p>
            <img src={setup.qr} alt="Código QR para la app autenticadora" className="rounded-lg bg-white p-2" width={220} height={220} />
            <p className="text-xs text-muted-foreground">
              ¿No puedes escanearlo? Escribe esta clave: <code className="break-all">{setup.secret}</code>
            </p>
            <p className="text-sm">2. Guarda estos códigos de respaldo en un lugar seguro. Cada uno sirve una vez si pierdes el móvil:</p>
            <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
              {setup.backupCodes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <p className="text-sm">3. Escribe el código que muestra la app para confirmar:</p>
            <div className="flex gap-2">
              <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className="max-w-[10rem] text-center tracking-widest" aria-label="Código de la app" />
              <Button onClick={() => void confirm()} disabled={code.replace(/\s/g, "").length !== 6}>
                Confirmar
              </Button>
            </div>
          </div>
        )}
      </div>
      {me.data.hasPassword && (
      <div className="space-y-2 border-t pt-4">
        <h3 className="font-medium">Cambiar contraseña</h3>
        <div className="grid max-w-md gap-2">
          <PasswordInput placeholder="Contraseña actual" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <PasswordInput placeholder="Contraseña nueva (12+ caracteres)" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <Button variant="secondary" className="justify-self-start" disabled={!pw.current || !pw.next} onClick={() => void changePassword()}>
            Cambiar contraseña
          </Button>
        </div>
      </div>
      )}
    </Card>
  );
}

/** Passkeys: entrar con huella, cara o llave física (WebAuthn). */
function PasskeysSection() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["passkeys"],
    queryFn: async () => {
      const { data, error } = await authClient.passkey.listUserPasskeys();
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  async function add() {
    const res = await authClient.passkey.addPasskey({ name: navigator.platform || "Mi dispositivo" });
    if (res?.error) {
      // Cancelar el diálogo del sistema no es un error
      if ("code" in res.error && res.error.code === "AUTH_CANCELLED") return;
      return toast.error(authErrorMessage(res.error));
    }
    toast.success("Passkey añadida");
    await qc.invalidateQueries({ queryKey: ["passkeys"] });
  }

  async function remove(id: string) {
    const { error } = await authClient.passkey.deletePasskey({ id });
    if (error) return toast.error(authErrorMessage(error));
    toast.success("Passkey eliminada");
    await qc.invalidateQueries({ queryKey: ["passkeys"] });
  }

  return (
    <Card id="passkeys" nav="Passkeys" title="Passkeys">
      <p className="text-sm text-muted-foreground">
        Entra sin contraseña con la huella, la cara o el PIN de tu dispositivo. No se pueden robar con una página falsa.
      </p>
      {list.data && list.data.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {list.data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                {p.name || "Passkey"}
                <span className="ml-2 text-xs text-muted-foreground">desde {new Date(p.createdAt).toLocaleDateString("es")}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => void remove(p.id)}>
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" className="justify-self-start" onClick={() => void add()}>
        Añadir passkey
      </Button>
    </Card>
  );
}

function DangerSection() {
  const router = useRouter();
  return (
    <Card id="borrar" nav="Borrar cuenta" title="Borrar cuenta">
      <p className="text-sm text-muted-foreground">Tu perfil y tus publicaciones desaparecen al momento. Si cambias de idea, entra antes de 30 días para recuperarla; después se borra para siempre.</p>
      <Button
        variant="destructive"
        onClick={() => {
          if (!confirm("¿Seguro que quieres borrar tu cuenta? Tendrás 30 días para recuperarla.")) return;
          void api("/api/me", { method: "DELETE" })
            .then(() => authClient.signOut())
            .then(() => router.replace("/login"))
            .catch((e) => toast.error(errorMessage(e)));
        }}
      >
        Borrar mi cuenta
      </Button>
    </Card>
  );
}

/** Buscador de la cabecera (lib/search-prefs.ts): qué aparece al escribir y si recuerda. */
function SearchSection() {
  const prefs = useSearchPrefs();
  const me = useMe();
  const toggleKind = (k: (typeof SEARCH_KINDS)[number]["kind"]) => {
    const has = prefs.kinds.includes(k);
    if (has && prefs.kinds.length === 1) return toast.error("Deja al menos un tipo de resultado");
    saveSearchPrefs({ ...prefs, kinds: has ? prefs.kinds.filter((x) => x !== k) : [...prefs.kinds, k] });
  };
  return (
    <Card id="busqueda" nav="Búsqueda" title="Búsqueda">
      <div>
        <p className="font-medium">Qué aparece mientras escribes</p>
        <p className="text-sm text-muted-foreground">Elige qué te sugiere la barra de búsqueda. La página de resultados completa sigue buscando en todo.</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Tipos de resultado">
          {SEARCH_KINDS.map(({ kind, label }) => {
            const on = prefs.kinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={on}
                onClick={() => toggleKind(kind)}
                className={`h-9 rounded-full px-4 text-sm font-semibold ${on ? "bg-white text-black" : "bg-white/10 text-white/70 hover:bg-white/15"}`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="flex items-center justify-between gap-4">
        <span>
          <span className="block font-medium">Recordar mis búsquedas recientes</span>
          <span className="text-sm text-muted-foreground">Se guardan solo en este dispositivo y nunca se envían a Sonora.</span>
        </span>
        <Switch checked={prefs.recent} onCheckedChange={(v) => saveSearchPrefs({ ...prefs, recent: v })} />
      </label>
      <Button
        variant="secondary"
        className="rounded-full"
        onClick={() => {
          clearRecent(me.data?.id);
          toast.success("Historial de búsqueda borrado");
        }}
      >
        Borrar historial de búsqueda
      </Button>
    </Card>
  );
}

/** Colores para el botón de Explorar (además de vidrio y el que elijas). */
const BUTTON_COLORS = ["#ffffff", "#000000", "#8fa3bc", "#b59cdb", "#e07a8f", "#ff7a59", "#d9a441", "#6fc2b4"];

/** Botón flotante de Explorar (lib/explore-button.ts): opacidad, color o insignia. En este dispositivo. */
function ExploreSection() {
  const prefs = useButtonPrefs();
  const badges = useMyBadges(true);
  const earned = (badges.data?.badges ?? []).filter((b) => b.earned);
  const ring = (on: boolean) => (on ? "ring-2 ring-white ring-offset-2 ring-offset-black" : "ring-1 ring-white/20");
  const customColor = !!prefs.color && !BUTTON_COLORS.includes(prefs.color);
  return (
    <Card id="explorar" nav="Explorar" title="Explorar">
      <p className="text-sm text-muted-foreground">
        Los filtros de Explorar (género y color) viven en un botón pequeño que flota sobre las portadas. Puedes arrastrarlo a donde te estorbe menos y cambiar cómo se ve. Se recuerda en este dispositivo.
      </p>
      <div className="aurora grid h-28 place-items-center rounded-[22px]" aria-hidden>
        <span style={{ opacity: prefs.opacity }}>
          <ExploreButtonFace prefs={prefs} />
        </span>
      </div>

      <label className="block">
        <span className="flex items-center justify-between font-medium">
          Opacidad <span className="text-sm tabular-nums text-muted-foreground">{Math.round(prefs.opacity * 100)} %</span>
        </span>
        <span className="text-sm text-muted-foreground">Mientras no lo tocas. Al tocarlo o arrastrarlo se ve entero.</span>
        <input
          type="range"
          min={35}
          max={100}
          step={5}
          value={Math.round(prefs.opacity * 100)}
          onChange={(e) => saveButtonPrefs({ opacity: Number(e.target.value) / 100 })}
          className="mt-3 w-full accent-white"
        />
      </label>

      <div>
        <p className="font-medium">Color</p>
        <div role="group" aria-label="Color del botón" className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={!prefs.color} onClick={() => saveButtonPrefs({ color: null })} className={`h-9 rounded-full px-4 text-sm font-semibold glass-strong ${ring(!prefs.color)}`}>
            Vidrio
          </button>
          {BUTTON_COLORS.map((c) => (
            <button key={c} type="button" aria-pressed={prefs.color === c} aria-label={`Color ${c}`} onClick={() => saveButtonPrefs({ color: c })} className={`size-9 rounded-full ${ring(prefs.color === c)}`} style={{ background: c }} />
          ))}
          <label title="Otro color" className={`relative size-9 cursor-pointer overflow-hidden rounded-full ${ring(customColor)}`} style={{ background: customColor ? prefs.color! : "conic-gradient(#e5383b, #ffd60a, #2dc653, #3a86ff, #8338ec, #e5383b)" }}>
            <span className="sr-only">Otro color</span>
            <input type="color" value={prefs.color ?? "#ffffff"} onChange={(e) => saveButtonPrefs({ color: e.target.value.toLowerCase() })} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        </div>
      </div>

      <div>
        <p className="font-medium">Icono</p>
        <p className="text-sm text-muted-foreground">El logo de Sonora o la chapa de una de tus insignias.</p>
        <div role="group" aria-label="Icono del botón" className="mt-3 flex flex-wrap gap-2">
          <button type="button" aria-pressed={!prefs.badge} onClick={() => saveButtonPrefs({ badge: null })} className={`h-10 rounded-full px-4 text-sm font-semibold ${!prefs.badge ? "bg-white text-black" : "bg-white/10 text-white/75 hover:bg-white/15"}`}>
            Logo de Sonora
          </button>
          {earned.map((b) => (
            <button
              key={b.id}
              type="button"
              aria-pressed={prefs.badge === b.art}
              onClick={() => saveButtonPrefs({ badge: b.art })}
              className={`inline-flex h-10 items-center gap-2 rounded-full py-1 pl-1 pr-4 text-sm font-semibold ${prefs.badge === b.art ? "bg-white text-black" : "bg-white/10 text-white/75 hover:bg-white/15"}`}
            >
              <Chapa art={b.art} size={30} />
              {b.label}
            </button>
          ))}
        </div>
        {badges.isSuccess && earned.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Cuando ganes insignias podrás usar sus chapas aquí.</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" className="rounded-full" disabled={!prefs.pos} onClick={() => saveButtonPrefs({ pos: null })}>
          Volver a ponerlo arriba a la izquierda
        </Button>
        <Button
          variant="secondary"
          className="rounded-full"
          disabled={JSON.stringify(prefs) === JSON.stringify(DEFAULT_BUTTON)}
          onClick={() => {
            resetButtonPrefs();
            toast.success("Botón de Explorar como al principio");
          }}
        >
          Restablecer
        </Button>
      </div>
    </Card>
  );
}

/** Sonidos de la interfaz (lib/sounds.ts): se guardan en este dispositivo. */
function SoundsSection() {
  const on = useSyncExternalStore(
    (cb) => {
      window.addEventListener(SOUNDS_EVENT, cb);
      window.addEventListener("storage", cb);
      return () => {
        window.removeEventListener(SOUNDS_EVENT, cb);
        window.removeEventListener("storage", cb);
      };
    },
    soundsEnabled,
    () => true,
  );
  return (
    <Card id="sonidos" nav="Sonidos" title="Sonidos">
      <label className="flex items-center justify-between gap-4">
        <span>
          <span className="block font-medium">Sonidos de la interfaz</span>
          <span className="text-sm text-muted-foreground">Un sonido corto y suave al tocar y al confirmar acciones, como dar me gusta, guardar o compartir. Se recuerda en este dispositivo.</span>
        </span>
        <Switch checked={on} onCheckedChange={setSoundsEnabled} />
      </label>
    </Card>
  );
}

export default function SettingsPage() {
  const me = useMe();
  const username = me.data?.username;
  // El perfil es la primera sección: si aparece cuando ya se ven las demás, las
  // empuja hacia abajo (CLS 0,85). Mientras llega, la página entera es un esqueleto.
  const profile = useQuery({ queryKey: ["profile", username], queryFn: () => api<Profile>(`/api/users/${username}`), enabled: !!username });
  if (!username || profile.isPending)
    return (
      <div className="mx-auto max-w-2xl space-y-6" aria-busy="true" aria-label="Cargando ajustes">
        <h1 className="font-display text-5xl tracking-tight">Ajustes</h1>
        <Skeleton className="h-[720px] rounded-[28px]" />
        <Skeleton className="h-64 rounded-[28px]" />
      </div>
    );
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-5xl tracking-tight">Ajustes</h1>
      <SettingsNav />
      <ProfileSection username={username} />
      <AccountSection />
      <RequestsSection />
      <GroupsSection username={username} />
      <SecuritySection />
      <PasskeysSection />
      <SearchSection />
      <ExploreSection />
      <SoundsSection />
      <PrivacySection />
      <DangerSection />
    </div>
  );
}
