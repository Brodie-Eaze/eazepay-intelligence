/** @type {import('next').NextConfig} */

/**
 * SEC-131 — security headers.
 *
 * The web tier owns the auth cookies; a React-side XSS would otherwise drain
 * HttpOnly cookies via a token-stealing redirect. These headers harden it.
 *
 * - HSTS: 1-year max-age with includeSubDomains + preload.
 * - CSP: set PER-REQUEST with a fresh nonce in `src/middleware.ts` (NOT here)
 *   so the Next.js App Router can stamp the nonce onto its inline bootstrap
 *   scripts and hydrate. A static `script-src 'self'` here blocked those
 *   inline scripts and left every interactive route on the "Loading…" shell.
 * - Referrer-Policy: strict-origin-when-cross-origin.
 * - Permissions-Policy: deny every feature the dashboard doesn't use.
 * - X-Content-Type-Options nosniff + X-Frame-Options DENY + COOP same-origin.
 */
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
  // NOTE: Content-Security-Policy is intentionally NOT set here. It is set
  // per-request (with a fresh nonce) by src/middleware.ts so the Next.js App
  // Router can stamp the nonce onto its inline bootstrap scripts and hydrate.
  // A static `script-src 'self'` here blocked those inline scripts entirely,
  // which left every interactive route stuck on the "Loading…" shell.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value:
      'accelerometer=(), camera=(), display-capture=(), document-domain=(), encrypted-media=(), fullscreen=(self), geolocation=(), gyroscope=(), keyboard-map=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), sync-xhr=(), usb=(), web-share=(), xr-spatial-tracking=()',
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Standalone output bundles a minimal server.js + tracing-determined
  // node_modules into .next/standalone. Required for the Docker runner
  // image to stay small without copying the full monorepo.
  output: 'standalone',
  // typedRoutes off — we drive nav from a config table where Route literals
  // can't be statically inferred. Re-enable when the navigation table is
  // generated rather than hand-authored.
  experimental: { typedRoutes: false },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  async rewrites() {
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3010';
    return [{ source: '/proxy/api/:path*', destination: `${apiBase}/api/v1/:path*` }];
  },
};

export default nextConfig;
