import type { NextConfig } from "next";

const desarrollo = process.env.NODE_ENV !== "production";

function origenDeLaApi(): string {
  const url = process.env.NEXT_PUBLIC_API_URL ?? (desarrollo ? "http://localhost:8000" : "");
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
}

// Next.js inserta scripts y estilos en línea al hidratar: sin nonce hay que permitir 'unsafe-inline'.
// 'unsafe-eval' y ws: solo los necesita el servidor de desarrollo (recarga en caliente).
const politicaDeContenido = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${desarrollo ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${origenDeLaApi()}${desarrollo ? " ws:" : ""}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: politicaDeContenido },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
        ],
      },
      {
        // Pantalla interna: ni buscadores ni cachés intermedias
        source: "/admin",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
