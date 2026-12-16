"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckIcon, DownloadIcon, LinkIcon, MoreHorizontalIcon, SendIcon } from "lucide-react";
import { toast } from "sonner";
import type { Profile } from "@/lib/types";
import { API_URL } from "@/lib/api";
import { arc, LOGO_R, LOGO_W } from "@/components/brand/logo";
import { UserAvatar } from "@/components/app/user-avatar";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Theme = { id: string; label: string; bg: (accent: string) => string; fg: string; muted: string };

/** Fondos de la tarjeta para compartir (como en las historias). */
const THEMES: Theme[] = [
  { id: "tinta", label: "Negro", bg: () => "linear-gradient(160deg, #1c1c1c, #000000)", fg: "#ffffff", muted: "rgba(255,255,255,0.65)" },
  { id: "aura", label: "Tu color", bg: (a) => `linear-gradient(160deg, ${a}, color-mix(in oklab, ${a} 35%, black))`, fg: "#ffffff", muted: "rgba(255,255,255,0.75)" },
  { id: "hueso", label: "Blanco", bg: () => "linear-gradient(160deg, #ffffff, #e9e9e6)", fg: "#0a0a0a", muted: "rgba(10,10,10,0.6)" },
  { id: "aurora", label: "Aurora", bg: () => "linear-gradient(160deg, #ff3d9a, #7b2cff 55%, #1e6bff)", fg: "#ffffff", muted: "rgba(255,255,255,0.8)" },
];

const HEX = /^#[0-9a-f]{6}$/i;

/** Enlace público y limpio del perfil: https://<dominio>/@usuario */
export function profileUrl(username: string): string {
  return `${window.location.origin}/@${encodeURIComponent(username)}`;
}

/**
 * Compartir un perfil: una tarjeta con tu foto y tu nombre (con varios fondos)
 * y los sitios donde mandarla. «Historias» comparte la imagen (en el móvil abre
 * Instagram, WhatsApp, etc.); en el ordenador, la descarga.
 */
export function ShareProfileDialog({ profile, open, onOpenChange }: { profile: Profile; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [theme, setTheme] = useState(THEMES[0]!);
  const [copied, setCopied] = useState(false);
  const accent = profile.accentColor && HEX.test(profile.accentColor) ? profile.accentColor : "#7b2cff";
  const url = useMemo(() => (open && profile.username ? profileUrl(profile.username) : ""), [open, profile.username]);
  const text = `Mira el perfil de ${profile.displayName} en Sonora`;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  // «Copiado» vuelve a «Copiar enlace» al poco
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      toast.error("No se pudo copiar. Mantén pulsado el enlace para copiarlo.");
    }
  }

  async function shareImage() {
    try {
      const blob = await cardImage(profile, theme, accent, url);
      const file = new File([blob], `sonora-${profile.username}.png`, { type: "image/png" });
      // Al compartir una imagen, WhatsApp e Instagram suelen descartar el texto:
      // el enlace va también impreso en la imagen y copiado, listo para pegar
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      if (canShare && navigator.canShare?.({ files: [file] })) {
        // Solo la imagen: en iPhone, si va con un enlace (en el texto o aparte),
        // Instagram se queda con el enlace y descarta la imagen. El enlace va
        // impreso en la imagen, copiado, y se ofrece mandarlo después: al
        // pegarlo, su vista previa ya muestra la foto y el nombre.
        await navigator.share({ files: [file] });
        toast("¿Mandas también el enlace?", { action: { label: "Compartir enlace", onClick: () => void navigator.share({ url }).catch(() => undefined) }, duration: 10_000 });
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast.success("Imagen descargada y enlace copiado: súbela a tus historias y pega el enlace");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("No se pudo preparar la imagen");
    }
  }

  async function more() {
    try {
      await navigator.share({ title: `${profile.displayName} en Sonora`, text, url });
    } catch {
      // cancelado
    }
  }

  const enc = encodeURIComponent;
  const targets: { label: string; icon: React.ReactNode; href?: string; onClick?: () => void; color: string }[] = [
    { label: copied ? "Copiado" : "Copiar enlace", icon: copied ? <CheckIcon className="size-5" /> : <LinkIcon className="size-5" />, onClick: () => void copy(), color: "bg-white/10" },
    { label: "WhatsApp", icon: <WhatsAppIcon />, href: `https://wa.me/?text=${enc(`${text} ${url}`)}`, color: "bg-[#25d366]" },
    { label: "Historias", icon: canShare ? <InstagramIcon /> : <DownloadIcon className="size-5" />, onClick: () => void shareImage(), color: "bg-[radial-gradient(circle_at_30%_110%,#ffd600,#ff0169_50%,#7a00ff)]" },
    { label: "Telegram", icon: <SendIcon className="size-5 -translate-x-px" />, href: `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`, color: "bg-[#229ed9]" },
    { label: "X", icon: <span className="text-lg font-bold leading-none">𝕏</span>, href: `https://x.com/intent/post?text=${enc(text)}&url=${enc(url)}`, color: "bg-black ring-1 ring-white/20" },
    ...(canShare ? [{ label: "Más", icon: <MoreHorizontalIcon className="size-5" />, onClick: () => void more(), color: "bg-white/10" }] : []),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-5 p-5">
        <DialogTitle className="text-center font-display text-2xl">Compartir perfil</DialogTitle>
        <DialogDescription className="sr-only">Elige un fondo para la tarjeta y dónde compartirla</DialogDescription>

        {/* La tarjeta (lo mismo que se dibuja en la imagen) */}
        <div className="mx-auto flex aspect-[4/5] w-56 flex-col items-center justify-center gap-3 rounded-[26px] p-6 text-center shadow-2xl transition-[background] duration-300" style={{ background: theme.bg(accent), color: theme.fg }}>
          <UserAvatar name={profile.displayName} url={profile.avatarUrl} size={96} className="ring-4 ring-white/80" />
          <div className={`font-display text-2xl leading-tight [overflow-wrap:anywhere]`}>{profile.displayName}</div>
          <div className="text-sm" style={{ color: theme.muted }}>
            @{profile.username}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: theme.muted }}>
            <svg viewBox="0 0 48 48" className="size-4" aria-hidden>
              {LOGO_R.map((r, i) => (
                <path key={r} d={arc(r)} fill="none" stroke="currentColor" strokeWidth={LOGO_W[i]} strokeLinecap="round" />
              ))}
              <circle cx="24" cy="24" r="3.6" fill="currentColor" />
            </svg>
            Perfil en Sonora
          </div>
        </div>

        <div className="flex justify-center gap-3" role="radiogroup" aria-label="Fondo de la tarjeta">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={theme.id === t.id}
              aria-label={t.label}
              onClick={() => setTheme(t)}
              className={`size-8 rounded-full ring-2 ring-offset-2 ring-offset-black ${theme.id === t.id ? "ring-white" : "ring-transparent"}`}
              style={{ background: t.bg(accent) }}
            />
          ))}
        </div>

        <ul className="grid grid-cols-3 gap-y-4 sm:grid-cols-6" aria-label="Compartir en">
          {targets.map((t) => (
            <li key={t.label} className="flex justify-center">
              {t.href ? (
                <a href={t.href} target="_blank" rel="noopener noreferrer" className="flex w-16 flex-col items-center gap-1.5 text-[11px] text-white/80">
                  <span className={`grid size-12 place-items-center rounded-full text-white ${t.color}`}>{t.icon}</span>
                  {t.label}
                </a>
              ) : (
                <button type="button" onClick={t.onClick} className="flex w-16 flex-col items-center gap-1.5 text-[11px] text-white/80">
                  <span className={`grid size-12 place-items-center rounded-full text-white ${t.color}`}>{t.icon}</span>
                  {t.label}
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="truncate rounded-full bg-white/[0.04] px-4 py-2 text-center font-mono text-xs text-white/65" title={url}>
          {url.replace(/^https?:\/\//, "")}
        </p>
      </DialogContent>
    </Dialog>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.6 11.6 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

// ───────────── La imagen (1080 × 1920, formato de historias) ─────────────

/**
 * La foto de perfil se pide a Sonora (que la lee del almacenamiento): con la
 * URL firmada de otro dominio el lienzo quedaría «manchado» y no se podría
 * exportar. Si no hay foto, o falla, se intenta la URL directa y si no, la inicial.
 */
async function loadAvatar(username: string, fallback: string | null): Promise<CanvasImageSource | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`${API_URL}/api/users/${encodeURIComponent(username)}/avatar`, { credentials: "include", signal: ctrl.signal });
    clearTimeout(t);
    if (res.status === 200) return await createImageBitmap(await res.blob());
  } catch {
    // seguimos con el plan B
  }
  return fallback ? loadImage(fallback) : null;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // Sin CORS la foto «mancharía» el lienzo y no se podría exportar: se usa la inicial
    img.crossOrigin = "anonymous";
    // Si la foto tarda, la tarjeta sale igual con la inicial
    const t = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(t);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(t);
      resolve(null);
    };
    img.src = src;
  });
}

function gradientFor(ctx: CanvasRenderingContext2D, theme: Theme, accent: string, w: number, h: number): CanvasGradient {
  const g = ctx.createLinearGradient(0, 0, w * 0.5, h);
  const stops: Record<string, string[]> = {
    tinta: ["#1c1c1c", "#000000"],
    aura: [accent, "#000000"],
    hueso: ["#ffffff", "#e9e9e6"],
    aurora: ["#ff3d9a", "#7b2cff", "#1e6bff"],
  };
  const cs = stops[theme.id] ?? stops.tinta!;
  cs.forEach((c, i) => g.addColorStop(i / (cs.length - 1), c));
  return g;
}

async function cardImage(profile: Profile, theme: Theme, accent: string, url: string): Promise<Blob> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const family = getComputedStyle(document.body).fontFamily;
  await document.fonts.ready;

  ctx.fillStyle = gradientFor(ctx, theme, accent, W, H);
  ctx.fillRect(0, 0, W, H);

  // Foto redonda con aro blanco
  const cx = W / 2;
  const cy = 760;
  const r = 230;
  const img = profile.username ? await loadAvatar(profile.username, profile.avatarUrl) : null;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (img) {
    const iw = (img as { width: number }).width;
    const ih = (img as { height: number }).height;
    const s = Math.max((2 * r) / iw, (2 * r) / ih);
    ctx.drawImage(img, cx - (iw * s) / 2, cy - (ih * s) / 2, iw * s, ih * s);
  } else {
    ctx.fillStyle = "#2a2a2a";
    ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 200px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((profile.displayName.trim()[0] ?? "S").toUpperCase(), cx, cy + 8);
  }
  ctx.restore();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = theme.fg;
  let size = 110;
  ctx.font = `700 ${size}px ${family}`;
  while (ctx.measureText(profile.displayName).width > W - 160 && size > 50) {
    size -= 6;
    ctx.font = `700 ${size}px ${family}`;
  }
  ctx.fillText(profile.displayName, cx, cy + r + 170);
  ctx.fillStyle = theme.muted;
  ctx.font = `500 52px ${family}`;
  ctx.fillText(`@${profile.username}`, cx, cy + r + 250);

  // El enlace, en una píldora, para que llegue aunque la app quite el texto
  const link = url.replace(/^https?:\/\//, "");
  ctx.font = `600 40px ${family}`;
  const lw = Math.min(W - 120, ctx.measureText(link).width + 90);
  const ly = cy + r + 330;
  ctx.fillStyle = theme.id === "hueso" ? "rgba(10,10,10,0.08)" : "rgba(255,255,255,0.16)";
  ctx.beginPath();
  ctx.roundRect(cx - lw / 2, ly, lw, 84, 42);
  ctx.fill();
  ctx.fillStyle = theme.fg;
  ctx.textBaseline = "middle";
  ctx.fillText(link, cx, ly + 44, W - 180);
  ctx.textBaseline = "alphabetic";

  // Marca abajo: logo y «Perfil en Sonora»
  ctx.save();
  ctx.translate(cx - 230, H - 250);
  ctx.scale(2, 2);
  ctx.strokeStyle = theme.muted;
  ctx.fillStyle = theme.muted;
  ctx.lineCap = "round";
  LOGO_R.forEach((lr, i) => {
    ctx.lineWidth = LOGO_W[i]!;
    ctx.stroke(new Path2D(arc(lr)));
  });
  ctx.beginPath();
  ctx.arc(24, 24, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = theme.muted;
  ctx.font = `600 48px ${family}`;
  ctx.textAlign = "left";
  ctx.fillText("Perfil en Sonora", cx - 230 + 120, H - 186);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"));
}
