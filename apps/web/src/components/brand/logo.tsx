/**
 * Logotipo de Sonora: un disco de aurora con una muesca (por donde entra el
 * oído) y el punto de acento que marca lo que suena. Ver docs/identidad.
 */
export const LOGO_R = [21, 15.5, 10] as const;
export const LOGO_W = [2.4, 1.8, 1.8] as const;
const R = LOGO_R;
const W = LOGO_W;
const GAP = (24 * Math.PI) / 180;

export function arc(r: number) {
  const x = 24 + r * Math.cos(GAP);
  const y = r * Math.sin(GAP);
  return `M ${x.toFixed(3)} ${(24 + y).toFixed(3)} A ${r} ${r} 0 1 1 ${x.toFixed(3)} ${(24 - y).toFixed(3)}`;
}

export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {R.map((r, i) => (
        <path key={r} d={arc(r)} fill="none" stroke="currentColor" strokeWidth={W[i]} strokeLinecap="round" />
      ))}
      <circle cx="24" cy="24" r="3.6" fill="currentColor" />
    </svg>
  );
}

/** Logotipo con el nombre en Instrument Serif. */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-3 text-foreground ${className ?? ""}`}>
      <LogoMark className="size-8 shrink-0" />
      {!compact && <span className="font-display text-[1.6rem] leading-none">sonora</span>}
    </span>
  );
}
