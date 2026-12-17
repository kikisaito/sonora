"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ProfileBackdrop } from "@/lib/types";

const HEX = /^#[0-9a-f]{6}$/i;
const safe = (c: string) => (HEX.test(c) ? c : "#000000");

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

