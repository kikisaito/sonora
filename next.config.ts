import type { NextConfig } from "next";

/**
 * La Content-Security-Policy de las PÁGINAS la genera src/proxy.ts con un
 * nonce por petición (scripts sin 'unsafe-inline'). Aquí solo se fija una CSP
 * mínima para la API (respuestas JSON, nada que ejecutar).
 */
const apiCsp = "default-src 'none'; frame-ancestors 'none'";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // Servidor autocontenido para la imagen Docker (deploy/Dockerfile)
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false, // no anunciar el framework
  experimental: {
    // Next guarda en memoria el cuerpo de cada petición que pasa por el proxy:
    // se acota (imágenes de 10 MB + margen). Los cuerpos lentos los corta nginx.
    proxyClientMaxBodySize: "11mb",
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: apiCsp }] },
    ];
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
