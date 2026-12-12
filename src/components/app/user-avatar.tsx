import { cn } from "@/lib/utils";

/** Avatar con iniciales de respaldo (color derivado del nombre). */
export function UserAvatar({ name, url, size = 36, className }: { name: string; url?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: url ? undefined : `hsl(${hue} 55% 40%)` }}
      aria-hidden
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : initials}
    </span>
  );
}
