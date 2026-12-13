import { cn } from "@/lib/utils";

/** Avatar con iniciales de respaldo (color derivado del nombre). */
const PALETTE = [
  { bg: "#fafafa", fg: "#0a0a0a" },
  { bg: "#d4d4d4", fg: "#0a0a0a" },
  { bg: "#737373", fg: "#fafafa" },
  { bg: "#404040", fg: "#fafafa" },
  { bg: "#262626", fg: "#fafafa" },
];

export function UserAvatar({ name, url, size = 36, className }: { name: string; url?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  // Sin foto: un gris de la paleta, estable por nombre
  const tone = PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length]!;
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-bold", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: url ? undefined : tone.bg, color: tone.fg }}
      aria-hidden
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : initials}
    </span>
  );
}
