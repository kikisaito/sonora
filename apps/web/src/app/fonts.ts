import { Anton, Bricolage_Grotesque, Caveat, Fredoka, Instrument_Serif, Playfair_Display, Special_Elite, Syne } from "next/font/google";

/**
 * Bricolage Grotesque es la letra de Sonora: variable en peso, anchura y
 * tamaño óptico. Compacta y pesada en títulos (.font-display), neutra en el texto.
 *
 * Las demás son las que cada persona puede elegir (publicaciones, notas del
 * Space y su nombre) y la serif de la presentación. next/font las descarga AL
 * COMPILAR y las sirve desde la propia web: el navegador nunca llama a Google y
 * la CSP sigue con font-src 'self'. Sin precarga: un archivo solo se descarga
 * cuando algo en pantalla usa esa letra.
 */
export const sans = Bricolage_Grotesque({ subsets: ["latin"], axes: ["opsz", "wdth"], variable: "--font-sans-face", display: "swap" });

// next/font exige las opciones escritas literalmente en cada llamada (sin spread)
export const revista = Instrument_Serif({ subsets: ["latin"], display: "swap", preload: false, weight: "400", style: ["normal", "italic"], variable: "--font-revista" });
export const poster = Anton({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-poster" });
export const clasica = Playfair_Display({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-clasica" });
export const manuscrita = Caveat({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-manuscrita" });
export const maquina = Special_Elite({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--font-maquina" });
export const redonda = Fredoka({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-redonda" });
export const artistica = Syne({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-artistica" });

/** Las variables de todas las letras, para el <html>. */
export const fontVariables = [sans, revista, poster, clasica, manuscrita, maquina, redonda, artistica].map((f) => f.variable).join(" ");
