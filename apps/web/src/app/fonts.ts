import { Bricolage_Grotesque } from "next/font/google";

/**
 * Una sola familia: Bricolage Grotesque, variable en peso, anchura y tamaño
 * óptico. Compacta y pesada en títulos (.font-display), neutra en el texto.
 * next/font la descarga AL COMPILAR y la sirve desde la propia web: el
 * navegador nunca llama a Google y la CSP sigue con font-src 'self'.
 */
export const sans = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
  variable: "--font-sans-face",
  display: "swap",
});
