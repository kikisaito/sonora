"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useGifsEnabled } from "@/lib/hooks";
import type { BackdropInput, GifView, ProfileBackdrop, ProfileSpace, SpaceMedia } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { GifPicker } from "@/components/gif/gif-picker";

const HEX = /^#[0-9a-f]{6}$/i;
const safe = (c: string) => (HEX.test(c) ? c : "#000000");

/** Degradados listos para elegir (rompen el blanco y negro solo en tu perfil). */
const PRESETS: string[][] = [
  ["#ff3d9a", "#7b2cff", "#1e6bff"],
  ["#ff4d2e", "#ffb800"],
  ["#00c2a8", "#1e6bff"],
  ["#2bd67b", "#0a3d2a"],
  ["#ffd1dc", "#b5a6ff", "#7fd1ff"],
  ["#1a1a2e", "#e94560"],
];

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
const noop = () => () => {};

/**
 * Fondo del perfil, detrás de la tarjeta de vidrio. Foto, vídeo y GIF van
 * difuminados y oscurecidos para que el texto se lea; el vídeo no suena y se
 * queda quieto con «reducir movimiento».
 */
export function ProfileBackdropLayer({ backdrop }: { backdrop: ProfileBackdrop }) {
  const still = useSyncExternalStore(noop, reducedMotion, () => false);
  const video = useRef<HTMLVideoElement>(null);
  // El vídeo solo corre con la pestaña a la vista, sin «reducir movimiento» y sin ahorro de datos
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const sync = () => {
      if (still || saveData || document.hidden) v.pause();
      else void v.play().catch(() => {});
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [still, backdrop.media?.url]);
  const veil = <div className="absolute inset-0 bg-black" style={{ opacity: backdrop.dim / 100 }} />;
  // Difuminar a pantalla completa en cada fotograma es caro: se pinta a 1/4 de
  // tamaño y se amplía ×4 (la ampliación ya suaviza), con un blur 4 veces menor.
  const small = {
    width: "25%",
    height: "25%",
    transform: "scale(4)",
    transformOrigin: "0 0",
    filter: backdrop.blur ? `blur(${Math.max(1, Math.round(backdrop.blur / 4))}px)` : undefined,
  } as const;

  if (backdrop.kind === "gradient" && backdrop.colors?.length) {
    const colors = backdrop.colors.map(safe);
    return (
      <div className="absolute inset-0">
        <div className="absolute inset-0" style={{ backgroundImage: `linear-gradient(${backdrop.angle}deg, ${colors.join(", ")})` }} />
        {/* Un poco de profundidad: más oscuro abajo, donde va el texto */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/10 to-black/45" />
      </div>
    );
  }
  if (backdrop.kind === "gif" && backdrop.gif) {
    return (
      <div className="absolute inset-0 overflow-hidden">
        <img src={backdrop.gif.url} alt="" decoding="async" className="absolute left-0 top-0 object-cover" style={small} />
        {veil}
      </div>
    );
  }
  if (backdrop.kind === "media" && backdrop.media?.url) {
    return (
      <div className="absolute inset-0 overflow-hidden">
        {backdrop.media.kind === "video" ? (
          <video ref={video} src={backdrop.media.url} muted loop playsInline preload="metadata" disablePictureInPicture className="absolute left-0 top-0 object-cover" style={small} />
        ) : (
          <img src={backdrop.media.url} alt="" decoding="async" className="absolute left-0 top-0 object-cover" style={small} />
        )}
        {veil}
      </div>
    );
  }
  return null;
}

type Mode = "none" | "gradient" | "media" | "gif";

/** En Ajustes: elegir el fondo de mi perfil, con vista previa. */
export function BackdropEditor({ username }: { username: string | null }) {
  const qc = useQueryClient();
  const space = useQuery({
    queryKey: ["space", username],
    queryFn: () => api<ProfileSpace>(`/api/users/${username}/space`),
    enabled: !!username,
  });
  if (!username) return null;
  if (space.isPending) return null;
  return <BackdropForm key={JSON.stringify(space.data?.backdrop ?? null)} current={space.data?.backdrop ?? null} onSaved={() => void qc.invalidateQueries({ queryKey: ["space", username] })} />;
}

function BackdropForm({ current, onSaved }: { current: ProfileBackdrop | null; onSaved: () => void }) {
  const [mode, setMode] = useState<Mode>(current?.kind ?? "none");
  const [colors, setColors] = useState<string[]>(current?.colors ?? PRESETS[0]!);
  const [angle, setAngle] = useState(current?.angle ?? 160);
  const [media, setMedia] = useState<SpaceMedia | null>(current?.media ?? null);
  const [gif, setGif] = useState<ProfileBackdrop["gif"]>(current?.gif ?? null);
  const [blur, setBlur] = useState(current?.blur || 24);
  const [dim, setDim] = useState(current?.dim || 45);
  const [gifOpen, setGifOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const gifsEnabled = useGifsEnabled();

  const preview: ProfileBackdrop | null =
    mode === "gradient"
      ? { kind: "gradient", colors, angle, media: null, gif: null, blur: 0, dim: 0 }
      : mode === "media" && media
        ? { kind: "media", colors: null, angle, media, gif: null, blur, dim }
        : mode === "gif" && gif
          ? { kind: "gif", colors: null, angle, media: null, gif, blur, dim }
          : null;

  async function upload(f: File | undefined) {
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    setBusy(true);
    try {
      setMedia(await api<SpaceMedia>("/api/me/space/media", { method: "POST", form }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    let body: BackdropInput;
    if (mode === "gradient") body = { kind: "gradient", colors, angle };
    else if (mode === "media") {
      if (!media) return void toast.error("Sube primero una foto o un vídeo");
      body = { kind: "media", mediaId: media.id, blur, dim };
    } else if (mode === "gif") {
      if (!gif) return void toast.error("Elige primero un GIF");
      body = { kind: "gif", gifId: gif.id, blur, dim };
    } else body = { kind: "none" };
    setBusy(true);
    try {
      await api("/api/me/backdrop", { method: "PUT", body });
      toast.success(mode === "none" ? "Fondo quitado" : "Fondo guardado");
      onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const MODES: { v: Mode; label: string }[] = [
    { v: "none", label: "Ninguno" },
    { v: "gradient", label: "Degradado" },
    { v: "media", label: "Foto o vídeo" },
    ...(gifsEnabled ? [{ v: "gif" as const, label: "GIF" }] : []),
  ];

  return (
    <section className="scroll-mt-24 space-y-4 rounded-[28px] p-6 glass">
      <h2 className="font-display text-3xl">Fondo de tu perfil</h2>
      <p className="text-sm text-white/65">Lo que se ve alrededor de tu perfil, detrás de todo: un degradado de tus colores, o una foto, un vídeo o un GIF difuminados. Tu tarjeta se queda como está.</p>

      <div className="relative isolate h-40 overflow-hidden rounded-[22px] bg-black ring-1 ring-white/10">
        <div className="absolute inset-0 -z-10">{preview && <ProfileBackdropLayer backdrop={preview} />}</div>
        <div className="absolute inset-x-16 bottom-4 top-6 grid place-items-center rounded-[18px] bg-[#0d0d0d] text-sm text-white/70 ring-1 ring-white/10">Tu tarjeta</div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-full bg-white/[0.04] p-1 ring-1 ring-white/10" role="group" aria-label="Tipo de fondo">
        {MODES.map((m) => (
          <button
            key={m.v}
            type="button"
            aria-pressed={mode === m.v}
            onClick={() => setMode(m.v)}
            className={`h-9 flex-1 rounded-full px-3 text-sm ${mode === m.v ? "bg-white text-black" : "hover:bg-white/10"}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === "gradient" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.join()}
                type="button"
                aria-label={`Degradado ${p.join(", ")}`}
                onClick={() => setColors(p)}
                className="size-9 rounded-full ring-1 ring-white/20"
                style={{ backgroundImage: `linear-gradient(135deg, ${p.join(", ")})` }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {colors.map((c, i) => (
              <input
                key={i}
                type="color"
                aria-label={`Color ${i + 1}`}
                value={c}
                onChange={(e) => setColors(colors.map((x, j) => (j === i ? e.target.value.toLowerCase() : x)))}
                className="size-9 bg-transparent"
              />
            ))}
            {colors.length < 3 ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => setColors([...colors, "#ffffff"])}>
                Añadir color
              </Button>
            ) : (
              <Button type="button" size="sm" variant="secondary" onClick={() => setColors(colors.slice(0, 2))}>
                Quitar uno
              </Button>
            )}
          </div>
          <label className="block space-y-1 text-sm">
            <span className="text-white/70">Dirección</span>
            <input type="range" min={0} max={359} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="w-full accent-white" />
          </label>
        </div>
      )}

      {mode === "media" && (
        <div className="space-y-2">
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} />
          <Button type="button" variant="secondary" disabled={busy} onClick={() => file.current?.click()}>
            {busy ? <Loader2Icon className="animate-spin" /> : <ImageIcon />} {media ? "Cambiar archivo" : "Subir foto o vídeo"}
          </Button>
          <p className="text-xs text-white/55">JPG, PNG, WebP, GIF animado o un vídeo corto (MP4, MOV o WebM). Se ve sin sonido.</p>
        </div>
      )}

      {mode === "gif" && (
        <div className="space-y-2">
          <Button type="button" variant="secondary" onClick={() => setGifOpen(true)}>
            <SparklesIcon /> {gif ? "Cambiar GIF" : "Elegir un GIF"}
          </Button>
          <GifPicker open={gifOpen} onOpenChange={setGifOpen} onPick={(g: GifView) => { setGif({ id: g.id, url: g.url, width: g.width, height: g.height }); setGifOpen(false); }} />
        </div>
      )}

      {(mode === "media" || mode === "gif") && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="text-white/70">Difuminado</span>
            <input type="range" min={0} max={60} value={blur} onChange={(e) => setBlur(Number(e.target.value))} className="w-full accent-white" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-white/70">Oscurecer</span>
            <input type="range" min={0} max={90} value={dim} onChange={(e) => setDim(Number(e.target.value))} className="w-full accent-white" />
          </label>
        </div>
      )}

      <Button onClick={() => void save()} disabled={busy}>
        Guardar fondo
      </Button>
    </section>
  );
}
