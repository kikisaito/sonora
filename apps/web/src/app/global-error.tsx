"use client";

/**
 * Último recurso: un error en el layout raíz. Reemplaza el documento entero
 * (sin los estilos globales), así que lleva su propio estilo mínimo en línea
 * de React (style=, no <style> ni <script>: la CSP no se ve afectada).
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#050505", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
        <title>Sonora</title>
        <main role="alert" style={{ textAlign: "center", padding: 32, maxWidth: 420 }}>
          <h1 style={{ fontSize: 32, margin: "0 0 12px" }}>Algo salió mal</h1>
          <p style={{ opacity: 0.7, margin: "0 0 24px" }}>No pudimos cargar Sonora. Puede ser la conexión: vuelve a intentarlo.</p>
          <button type="button" onClick={() => retry()} style={{ height: 44, padding: "0 20px", borderRadius: 999, border: 0, background: "#fff", color: "#000", fontWeight: 600, cursor: "pointer" }}>
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
