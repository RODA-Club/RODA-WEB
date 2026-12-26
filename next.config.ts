import type { NextConfig } from "next";

// PostHog pasa por nuestro dominio (rodaclub.ar/ingest) en vez de ir directo a
// posthog.com: así no lo frenan los bloqueadores de anuncios y medimos a más
// gente. Es la configuración que recomienda PostHog para Next.js.
const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const POSTHOG_ASSETS = POSTHOG_HOST.replace("://us.i.", "://us-assets.i.").replace("://eu.i.", "://eu-assets.i.");

// Qué puede cargar la página. Todo sale de rodaclub.ar (PostHog también, por /ingest),
// así que si alguien lograra meter código, no puede traer ni mandar nada a otro sitio.
// Si algún día se suma un servicio externo (un video, un mapa), hay que agregarlo acá.
// 'unsafe-inline' en scripts lo necesita Next para que la home siga siendo estática.
// blob: es la grabación de visitas de PostHog.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // PostHog usa rutas con barra final; Next no tiene que redirigirlas.
  skipTrailingSlashRedirect: true,
  async headers() {
    // En desarrollo no va: Next usa eval y conexiones propias para recargar.
    if (process.env.NODE_ENV !== "production") return [];
    return [
      {
        source: "/((?!ingest/).*)",
        headers: [
          { key: "Content-Security-Policy", value: CSP },
          // Nadie puede mostrar la web adentro de otra página.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: `${POSTHOG_ASSETS}/static/:path*` },
      { source: "/ingest/array/:path*", destination: `${POSTHOG_ASSETS}/array/:path*` },
      { source: "/ingest/:path*", destination: `${POSTHOG_HOST}/:path*` },
    ];
  },
  async redirects() {
    return [
      // El dominio viejo de Vercel lleva al oficial, conservando ruta y
      // parámetros (UTM, ref). Va primero para que /ig también pase por acá.
      {
        source: "/:path*",
        has: [{ type: "host", value: "roda-web.vercel.app" }],
        destination: "https://rodaclub.ar/:path*",
        permanent: true,
      },
      // Links cortos para compartir. Redirigen a la home con la UTM, así en la
      // bio de Instagram se ve un link limpio y el lead igual queda atribuido.
      // Temporales (307) para poder cambiarles el destino sin que quede cacheado.
      { source: "/ig", destination: "/?utm_source=instagram&utm_medium=bio", permanent: false },
    ];
  },
};

export default nextConfig;
