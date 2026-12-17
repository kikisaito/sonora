import type { CSSProperties } from "react";
import type { PostStyle } from "@/lib/types";
import { prefersDarkText, safeHex } from "@/lib/colors";

/**
 * Aspecto de una tarjeta según su estilo. Va aparte del selector de estilo
 * (post-style.tsx) para que el muro no descargue el selector, el desplegable de
 * letras ni Radix Select: solo los necesita quien publica o edita.
 */
export const DEFAULT_STYLE: PostStyle = { theme: "glass", color: null, layout: "stack", textStyle: "normal", font: "sonora", sticker: null, badge: null };

/**
 * Variables de color de la tarjeta según su tema. Toda la tarjeta las usa
 * (--card-fg, --card-muted, --card-line, --card-soft), así un tema claro no
 * deja texto blanco sobre blanco.
 */
export function cardLook(style: PostStyle): { className: string; style: CSSProperties } {
  const color = safeHex(style.color);
  if (style.theme === "light") {
    return {
      className: "bg-[#f4f4f2] ring-black/10",
      style: vars("#0a0a0a", "rgb(10 10 10 / 0.6)", "rgb(10 10 10 / 0.12)", "rgb(10 10 10 / 0.06)"),
    };
  }
  if (style.theme === "dark") {
    return { className: "bg-black ring-white/15", style: vars("#ffffff", "rgb(255 255 255 / 0.6)", "rgb(255 255 255 / 0.12)", "rgb(255 255 255 / 0.06)") };
  }
  if (style.theme === "color" && color) {
    const dark = prefersDarkText(color);
    return {
      className: "ring-white/10",
      style: {
        ...vars(
          dark ? "#0a0a0a" : "#ffffff",
          dark ? "rgb(10 10 10 / 0.65)" : "rgb(255 255 255 / 0.72)",
          dark ? "rgb(10 10 10 / 0.15)" : "rgb(255 255 255 / 0.2)",
          dark ? "rgb(10 10 10 / 0.08)" : "rgb(255 255 255 / 0.1)",
        ),
        // Degradado suave del mismo color: más vivo arriba, más hondo abajo
        backgroundImage: `linear-gradient(160deg, ${color} 0%, color-mix(in oklab, ${color} 70%, black) 100%)`,
      },
    };
  }
  return {
    className: "bg-white/[0.04] ring-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
    style: vars("#ffffff", "rgb(255 255 255 / 0.6)", "rgb(255 255 255 / 0.1)", "rgb(255 255 255 / 0.05)"),
  };
}

function vars(fg: string, muted: string, line: string, soft: string): CSSProperties {
  return { "--card-fg": fg, "--card-muted": muted, "--card-line": line, "--card-soft": soft, color: fg } as CSSProperties;
}

export const TEXT_CLASS: Record<PostStyle["textStyle"], string> = {
  normal: "text-[14px] leading-relaxed",
  headline: "font-display text-[26px] leading-[1.05]",
  quiet: "text-[13px] leading-relaxed opacity-80",
};
