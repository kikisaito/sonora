import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const s3Origin = (() => {
  try {
    return new URL(process.env.S3_ENDPOINT ?? "").origin;
  } catch {
    return "";
  }
})();

/**
 * Content-Security-Policy (OWASP A05). Imágenes y audio solo de nuestro
 * almacenamiento y de los proveedores conocidos; nada de iframes ni plugins.
 * 'unsafe-inline' en scripts lo exige Next.js sin nonces; 'unsafe-eval' solo
 * en desarrollo (recarga en caliente).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${s3Origin} https://*.dzcdn.net https://*.mzstatic.com https://*.googleusercontent.com`.trim(),
  "media-src 'self' https://*.dzcdn.net https://*.apple.com",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false, // no anunciar el framework
  experimental: {
    // Next guarda en memoria el cuerpo de cada petición que pasa por el proxy:
    // se acota (imágenes de 10 MB + margen). Los cuerpos lentos los corta nginx.
    proxyClientMaxBodySize: "11mb",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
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
