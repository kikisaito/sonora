import type { FontId } from "@/lib/types";

/**
 * Catálogo de tipografías que cada persona puede elegir. La clase .font-u-<id>
 * (globals.css) aplica la familia y un pequeño ajuste de tamaño o tracking
 * para que todas se lean parecido de grandes. Los ids son los de la API.
 */
export const FONTS: { id: FontId; label: string; hint: string }[] = [
  { id: "sonora", label: "Sonora", hint: "La de siempre" },
  { id: "revista", label: "Revista", hint: "Serif elegante" },
  { id: "poster", label: "Póster", hint: "Alta y condensada" },
  { id: "clasica", label: "Clásica", hint: "Serif con contraste" },
  { id: "manuscrita", label: "Manuscrita", hint: "Escrita a mano" },
  { id: "maquina", label: "Máquina", hint: "Máquina de escribir" },
  { id: "redonda", label: "Redonda", hint: "Suave y amable" },
  { id: "artistica", label: "Artística", hint: "Ancha, de galería" },
];

/** Clase de la letra elegida ("" = la de Sonora, sin tocar nada). */
export function fontClass(id: FontId | null | undefined): string {
  return id && id !== "sonora" ? `font-u-${id}` : "";
}
