import { cn } from "@/lib/utils";

/** Avatar con iniciales de respaldo (color derivado del nombre). */
const PALETTE = [
  { bg: "#d9a441", fg: "#0f0e13" },
  { bg: "#5b6b7f", fg: "#ede6d8" },
  { bg: "#ff5a36", fg: "#0f0e13" },
  { bg: "#a3896a", fg: "#0f0e13" },
  { bg: "#2f3b4a", fg: "#ede6d8" },
  { bg: "#ede6d8", fg: "#0f0e13" },
];

export function UserAvatar({ name, url, size = 36, className }: { name: string; url?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  // Sin foto: un color de la paleta de la identidad, estable por nombre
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
