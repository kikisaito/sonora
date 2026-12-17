import path from "node:path";
import type { NextConfig } from "next";

/** La Content-Security-Policy la pone src/proxy.ts (nonce por petición). */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Nada de la web se puede incrustar desde otros sitios (imágenes, scripts, fuentes)
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  // Servidor autocontenido para la imagen Docker (apps/web/Dockerfile)
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false, // no anunciar el framework
  /**
   * Metadatos siempre en el <head> (sin streaming) para cualquier visitante:
   * el lector de enlaces de Instagram no está en la lista de bots de Next y
   * recibía og:image dentro del <body>, así que no mostraba la vista previa.
   * Solo los perfiles calculan metadatos y su tarjeta está en caché.
   */
  htmlLimitedBots: /.*/,
  experimental: {
    /**
     * Todo /api/* pasa por src/proxy.ts y Next guarda el cuerpo en memoria solo
     * hasta 10 MB por defecto: un vídeo de más de 10 MB llegaba CORTADO a la API
     * (el multipart quedaba roto y la subida fallaba). 25 MB > 21 MB, el mayor
     * cuerpo que acepta la API (vídeo de 20 MB + margen del multipart).
     */
    proxyClientMaxBodySize: "25mb",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  /**
   * Modo mismo origen (docs/ARQUITECTURA.md §5): con API_PROXY_URL, /api/* se
   * reenvía a la API. El navegador solo ve la web: la cookie de sesión es de
   * primera parte. Sin la variable, la web llama a la API directamente (CORS).
   */
  async rewrites() {
    const target = process.env.API_PROXY_URL?.replace(/\/$/, "");
    // Enlaces limpios de perfil: /@usuario es la página /u/usuario
    const profiles = [{ source: "/@:username", destination: "/u/:username" }];
    return target ? [...profiles, { source: "/api/:path*", destination: `${target}/api/:path*` }] : profiles;
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
