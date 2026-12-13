import localFont from "next/font/local";

/**
 * Tipografías de la identidad «Surco Cartográfico» (docs/identidad).
 * Servidas desde la propia app (licencia SIL OFL 1.1, ver fonts/LICENCIAS.md):
 * sin peticiones a terceros y la CSP sigue con font-src 'self'.
 */
export const serif = localFont({
  src: [
    { path: "./fonts/InstrumentSerif-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/InstrumentSerif-Italic.ttf", weight: "400", style: "italic" },
  ],
  variable: "--font-serif-face",
  display: "swap",
});

export const sans = localFont({
  src: [
    { path: "./fonts/InstrumentSans-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/InstrumentSans-Italic.ttf", weight: "400", style: "italic" },
    { path: "./fonts/InstrumentSans-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-sans-face",
  display: "swap",
});

export const mono = localFont({
  src: [
    { path: "./fonts/GeistMono-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/GeistMono-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-mono-face",
  display: "swap",
});
