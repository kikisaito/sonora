import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { publicCard, SITE_URL } from "@/lib/server-api";

type Props = { params: Promise<{ username: string }>; children: React.ReactNode };

/**
 * Metadatos del perfil para la vista previa al compartir /@usuario (Instagram,
 * WhatsApp, X…): nombre, @usuario y la imagen de opengraph-image. Un perfil
 * privado solo muestra la tarjeta genérica de Sonora.
 */
export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const card = await publicCard(decodeURIComponent(username));
  const url = `${SITE_URL}/@${username}`;
  if (!card) return { title: "Perfil", metadataBase: new URL(SITE_URL), openGraph: { title: "Perfil en Sonora", url, siteName: "Sonora" } };
  const title = `${card.displayName} (@${card.username})`;
  const description = `Mira el perfil de ${card.displayName} en Sonora: la música que comparte y su Space.`;
  return {
    title,
    description,
    metadataBase: new URL(SITE_URL),
    alternates: { canonical: url },
    openGraph: { title: `${title} en Sonora`, description, url, siteName: "Sonora", type: "profile", locale: "es_MX" },
    twitter: { card: "summary_large_image", title: `${title} en Sonora`, description },
  };
}

/** Marca de contenido dinámico (guía de generateMetadata con Cache Components): no pinta nada. */
async function Connection() {
  await connection();
  return null;
}

export default function ProfileLayout({ children }: Props) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <Connection />
      </Suspense>
    </>
  );
}
