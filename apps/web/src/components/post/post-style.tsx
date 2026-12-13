"use client";

import type { CSSProperties } from "react";
import type { PostStyle } from "@/lib/types";
import { prefersDarkText, safeHex, SWATCHES } from "@/lib/colors";

export const DEFAULT_STYLE: PostStyle = { theme: "glass", color: null, layout: "stack", textStyle: "normal", sticker: null };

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
    className: "bg-white/[0.045] ring-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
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

const THEMES: { value: PostStyle["theme"]; label: string; preview: string }[] = [
  { value: "glass", label: "Vidrio", preview: "bg-white/10 ring-white/25" },
  { value: "light", label: "Claro", preview: "bg-[#f4f4f2] ring-black/10" },
  { value: "dark", label: "Tinta", preview: "bg-black ring-white/25" },
  { value: "color", label: "Color", preview: "bg-[conic-gradient(#ff4d2e,#ffb800,#2bd67b,#1e6bff,#7b2cff,#ff3d9a,#ff4d2e)] ring-white/25" },
];
const LAYOUTS: { value: PostStyle["layout"]; label: string; hint: string }[] = [
  { value: "stack", label: "Foto arriba", hint: "La foto y debajo el texto" },
  { value: "overlay", label: "Texto encima", hint: "El texto va sobre la foto" },
  { value: "quote", label: "Cita", hint: "Tu texto en grande y la portada pequeña" },
];
const TEXTS: { value: PostStyle["textStyle"]; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "headline", label: "Titular" },
  { value: "quiet", label: "Susurro" },
];
const STICKERS = ["🎧", "🔥", "💿", "🌙", "✨", "💔", "🕺", "🌧️", "🚗", "🎸"];

/** Selector del estilo de una publicación (al publicar y al editar). */
export function PostStylePicker({ value, onChange }: { value: PostStyle; onChange: (s: PostStyle) => void }) {
  const set = (patch: Partial<PostStyle>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Tarjeta</legend>
        <div className="flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={value.theme === t.value}
              onClick={() => set({ theme: t.value, color: t.value === "color" ? (value.color ?? SWATCHES[2]!) : value.color })}
              className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-sm ring-1 transition-colors ${value.theme === t.value ? "bg-white text-black ring-white" : "bg-white/[0.05] ring-white/10 hover:bg-white/10"}`}
            >
              <span className={`size-6 rounded-full ring-1 ${t.preview}`} />
              {t.label}
            </button>
          ))}
        </div>
        {value.theme === "color" && <ColorRow value={value.color} onChange={(color) => set({ color })} />}
      </fieldset>

      <Segmented legend="Composición" options={LAYOUTS} value={value.layout} onChange={(layout) => set({ layout })} />
      <Segmented legend="Texto" options={TEXTS} value={value.textStyle} onChange={(textStyle) => set({ textStyle })} />

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Sticker</legend>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={!value.sticker}
            onClick={() => set({ sticker: null })}
            className={`h-10 rounded-full px-3.5 text-sm ring-1 ${!value.sticker ? "bg-white text-black ring-white" : "bg-white/[0.05] ring-white/10 hover:bg-white/10"}`}
          >
            Ninguno
          </button>
          {STICKERS.map((s) => (
            <button
              key={s}
              type="button"
              aria-label={`Sticker ${s}`}
              aria-pressed={value.sticker === s}
              onClick={() => set({ sticker: s })}
              className={`grid size-10 place-items-center rounded-full text-xl ring-1 ${value.sticker === s ? "bg-white ring-white" : "bg-white/[0.05] ring-white/10 hover:bg-white/10"}`}
            >
              {s}
            </button>
          ))}
          <input
            aria-label="Otro emoji"
            placeholder="Otro"
            maxLength={16}
            value={value.sticker && !STICKERS.includes(value.sticker) ? value.sticker : ""}
            onChange={(e) => set({ sticker: e.target.value.trim() || null })}
            className="h-10 w-20 rounded-full bg-white/[0.05] px-3 text-center text-lg ring-1 ring-white/10 outline-none placeholder:text-sm placeholder:text-white/40 focus-visible:ring-white/50"
          />
        </div>
      </fieldset>
    </div>
  );
}

function Segmented<T extends string>({ legend, options, value, onChange }: { legend: string; options: { value: T; label: string; hint?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1 rounded-full bg-white/[0.05] p-1 ring-1 ring-white/10">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            title={o.hint}
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${value === o.value ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Muestras rápidas + selector libre. */
export function ColorRow({ value, onChange, allowNone }: { value: string | null; onChange: (c: string | null) => void; allowNone?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {allowNone && (
        <button
          type="button"
          aria-label="Sin color"
          aria-pressed={!value}
          onClick={() => onChange(null)}
          className={`size-8 rounded-full bg-[linear-gradient(135deg,transparent_45%,#ff4d2e_45%,#ff4d2e_55%,transparent_55%)] ring-1 ${!value ? "ring-2 ring-white" : "ring-white/25"}`}
        />
      )}
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Color ${c}`}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          style={{ background: c }}
          className={`size-8 rounded-full ring-1 ${value === c ? "ring-2 ring-white ring-offset-2 ring-offset-black" : "ring-white/25"}`}
        />
      ))}
      <label className="relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full bg-[conic-gradient(#ff4d2e,#ffb800,#2bd67b,#1e6bff,#7b2cff,#ff3d9a,#ff4d2e)] ring-1 ring-white/25" title="Elegir otro color">
        <span className="sr-only">Elegir otro color</span>
        <input type="color" value={value ?? "#ffffff"} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}
