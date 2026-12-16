import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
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

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  return (
    <html lang="es" className={`dark h-full antialiased ${fontVariables}`}>
      <body className="min-h-full bg-background font-sans text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
