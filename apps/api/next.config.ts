import path from "node:path";
import type { NextConfig } from "next";

/**
 * La API solo devuelve JSON: CSP que no permite cargar ni ejecutar nada, y
 * cabeceras de seguridad estándar. CORS lo pone src/proxy.ts.
 */
const securityHeaders = [
  { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  // Servidor autocontenido para la imagen Docker (apps/api/Dockerfile)
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  cacheComponents: true,
  poweredByHeader: false,
  experimental: {
    // Next guarda en memoria el cuerpo de cada petición que pasa por el proxy:
    // se acota (imágenes de 10 MB + margen). Los cuerpos lentos los corta nginx.
    proxyClientMaxBodySize: "21mb",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
