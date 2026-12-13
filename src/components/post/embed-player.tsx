"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";

/** Mismos orígenes que EMBED_ORIGINS del servidor (y que la CSP frame-src). */
const ALLOWED = ["https://widget.deezer.com/", "https://embed.music.apple.com/"];
/** Igual que MIN_LISTEN_MS de playback. */
const MIN_OPEN_MS = 5000;

/**
 * Reproductor oficial del proveedor en un iframe (PLAYER_MODE=embed).
 * - Solo acepta URLs de los dos orígenes oficiales (el servidor ya las
 *   construye con piezas validadas; esto es defensa en profundidad).
 * - sandbox: el iframe puede ejecutar SUS scripts y abrir el proveedor en
 *   otra pestaña, pero no navegar nuestra página.
 * - No sabemos si el iframe está sonando: si queda abierto 5 s se cuenta
 *   como reproducción (aproximación documentada en PROVEEDORES.md).
 */
export function EmbedPlayer({ url, title, postId, compact }: { url: string; title: string; postId?: string; compact?: boolean }) {
  const safe = ALLOWED.some((o) => url.startsWith(o));
  const apple = url.startsWith("https://embed.music.apple.com/");

  useEffect(() => {
    if (!safe || !postId) return;
    const t = setTimeout(() => {
      void api(`/api/posts/${postId}/play`, { method: "POST", body: { listenedMs: MIN_OPEN_MS } }).catch(() => undefined);
    }, MIN_OPEN_MS);
    return () => clearTimeout(t);
  }, [safe, postId]);

  if (!safe) return null;
  return (
    <iframe
      src={url}
      title={`Reproductor de ${title}`}
      className="block w-full border-0 bg-transparent"
      height={apple ? 175 : compact ? 150 : 300}
      loading="lazy"
      allow="autoplay; encrypted-media; clipboard-write"
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
