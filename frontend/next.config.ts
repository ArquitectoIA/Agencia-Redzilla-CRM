import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // La app tras el inicio de sesión es interactiva (client components + TanStack Query):
  // no usamos Cache Components ni prerender de datos.
  cacheComponents: false,
  // El circulito "N" de Next que solo sale al desarrollar se pone abajo a la izquierda y, en el móvil, tapa botones de esa esquina (p. ej. «Cancelar» al reenviar).
  devIndicators: false,
  // Reenviar un video pesado lo comprime en el servidor y puede tardar minutos: por defecto Next corta la espera a los 30 s y la persona vería un error aunque el envío siga.
  experimental: { proxyTimeout: 12 * 60 * 1000 },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // El service worker nunca se cachea (si no, una versión vieja se queda pegada) y solo puede cargar código propio.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  // Mismo origen para la API: las cookies de sesión (refresh token) funcionan sin CORS.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
