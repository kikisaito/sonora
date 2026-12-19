import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { preconnect } from "react-dom";
import { Providers } from "@/components/app/providers";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Sonora", template: "%s | Sonora" },
  description: "Descubre música en un muro infinito: canciones, fotos y datos compartidos por la gente.",
};

/** viewport-fit=cover: la barra inferior del móvil puede respetar la zona del iPhone (safe-area). */
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#050505" };

/**
 * Con CSP por nonce, el HTML se genera en cada petición (el nonce cambia
 * siempre). Las páginas son de la app con sesión: no se pierde nada al no
 * precompilarlas.
 */
export const instant = false;

/** Origen (esquema + host) de una URL de configuración; null si no es https válida. */
function httpsOrigin(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  // Conexión anticipada (DNS + TLS) con los orígenes de las imágenes que casi
  // siempre se piden: las portadas de Deezer y los archivos subidos. Solo
  // orígenes que la CSP ya permite (lib/csp.ts); no se descarga nada.
  preconnect("https://cdn-images.dzcdn.net");
  const media = httpsOrigin(process.env.MEDIA_ORIGIN);
  if (media) preconnect(media);
  return (
    <html lang="es" data-scroll-behavior="smooth" className={`dark h-full antialiased ${fontVariables}`}>
      <body className="min-h-full bg-background font-sans text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
