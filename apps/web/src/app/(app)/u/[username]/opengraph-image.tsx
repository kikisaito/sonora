import { ImageResponse } from "next/og";
import { publicCard, serverApi } from "@/lib/server-api";

export const alt = "Perfil en Sonora";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Los tres arcos y el punto del logo (mismos trazos que components/brand/logo.tsx). */
function arc(r: number) {
  const g = (24 * Math.PI) / 180;
  const x = 24 + r * Math.cos(g);
  const y = r * Math.sin(g);
  return `M ${x.toFixed(3)} ${(24 + y).toFixed(3)} A ${r} ${r} 0 1 1 ${x.toFixed(3)} ${(24 - y).toFixed(3)}`;
}

/**
 * Vista previa de /@usuario: foto, nombre y @usuario sobre negro, con el logo.
 * Solo perfiles públicos; los demás reciben la tarjeta genérica de Sonora.
 */
export default async function Image({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const card = await publicCard(decodeURIComponent(username));
  let avatar: string | null = null;
  if (card?.hasAvatar) {
    try {
      const res = await serverApi(`/api/public/card/${encodeURIComponent(card.username)}/avatar`);
      if (res.status === 200) avatar = `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
    } catch {
      avatar = null;
    }
  }
  const name = card?.displayName ?? "Sonora";
  const initial = (name.trim()[0] ?? "S").toUpperCase();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", padding: "0 96px", gap: 64, color: "white", background: "radial-gradient(120% 120% at 85% 10%, #3a3a3a 0%, #0a0a0a 55%, #000 100%)" }}>
        <div style={{ width: 300, height: 300, borderRadius: 300, border: "8px solid rgba(255,255,255,0.9)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: "#2a2a2a", flexShrink: 0 }}>
          {avatar ? <img src={avatar} width={300} height={300} style={{ objectFit: "cover" }} alt="" /> : <span style={{ fontSize: 140, fontWeight: 700 }}>{initial}</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <div style={{ display: "flex", fontSize: name.length > 18 ? 64 : 84, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>{name}</div>
          {card && <div style={{ display: "flex", fontSize: 40, color: "rgba(255,255,255,0.65)", marginTop: 12 }}>{`@${card.username}`}</div>}
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 56, fontSize: 32, color: "rgba(255,255,255,0.8)" }}>
            <svg width="56" height="56" viewBox="0 0 48 48">
              {[21, 15.5, 10].map((r, i) => (
                <path key={r} d={arc(r)} fill="none" stroke="white" strokeWidth={[2.4, 1.8, 1.8][i]} strokeLinecap="round" />
              ))}
              <circle cx="24" cy="24" r="3.6" fill="white" />
            </svg>
            {card ? "Perfil en Sonora" : "Descubre música en Sonora"}
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
