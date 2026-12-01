import type { NextConfig } from "next";

// Sent with every page (OWASP Top 10 audit, SEC-09): no MIME sniffing, no framing by other
// sites (clickjacking), no full URLs in the Referer, no camera/microphone/location. HSTS and
// TLS come from the reverse proxy (deploy/caddy/Caddyfile).
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  // No "X-Powered-By: Next.js" banner.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return [
      {
        source: "/backend/:path*",
        destination: "http://api:8000/:path*",
      },
    ];
  },
};

export default nextConfig;
