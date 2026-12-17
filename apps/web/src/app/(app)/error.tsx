"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * Si una pantalla de la app falla al pintarse, se ve esto en lugar de una
 * página en blanco (antes no había ninguna protección: cualquier error tumbaba
 * la app entera). No se muestra el mensaje del error: puede traer detalles
 * internos. La referencia (digest) solo existe para errores del servidor.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const ref = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <div role="alert" className="mx-auto my-16 max-w-md space-y-5 rounded-[28px] p-8 text-center glass">
      <h1 className="font-display text-4xl">Algo salió mal</h1>
      <p className="text-white/70">No pudimos mostrar esta pantalla. Puede ser la conexión: vuelve a intentarlo.</p>
      <div className="flex justify-center gap-2">
        <button type="button" onClick={() => retry()} className="h-11 rounded-full bg-white px-5 font-semibold text-black">
          Reintentar
        </button>
        <Link href="/" className="grid h-11 place-items-center rounded-full px-5 ring-1 ring-white/20 hover:bg-white/10">
          Ir al inicio
        </Link>
      </div>
      {ref && <p className="text-xs text-white/40">Referencia: {ref}</p>}
    </div>
  );
}
