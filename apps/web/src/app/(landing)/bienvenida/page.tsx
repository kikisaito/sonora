import type { Metadata } from "next";
import { Bebas_Neue } from "next/font/google";
import { Landing } from "@/components/landing/landing";

export const metadata: Metadata = {
  title: "Sonora: descubre música a través de lo que comparte la gente",
  description:
    "Comparte una canción con una foto y lo que sabes de ella. Explora un lienzo infinito de música, sigue la letra al ritmo y arma tu propio Space.",
};

/** Títulos de la presentación: Bebas Neue (solo se carga en esta página; servida desde la propia web). */
const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", variable: "--font-bebas", display: "swap" });

/** Presentación de Sonora para quien todavía no tiene sesión (también se ve en «/»). */
export default function BienvenidaPage() {
  return (
    <div className={bebas.variable}>
      <Landing />
    </div>
  );
}
