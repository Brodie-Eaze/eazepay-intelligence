/**
 * SEC-131 follow-up — nonce-based Content-Security-Policy.
 *
 * The original SEC-131 hardening set `script-src 'self'` as a static header
 * in next.config.mjs. That blocked ALL inline scripts — including the
 * inline bootstrap scripts the Next.js App Router emits to stream the RSC
 * payload (`self.__next_f.push(...)`). With those blocked the client never
 * hydrates, so every interactive route (login, dashboard) is stuck on the
 * server-rendered "Loading…" shell forever. Static pages (/platform,
 * /engineering-reference) still rendered because they don't require
 * hydration to show content.
 *
 * The correct fix is a per-request nonce. Next.js App Router automatically
 * reads the nonce from the `Content-Security-Policy` value on the *request*
 * headers and stamps it onto every script tag it emits — so we keep a
 * strict `script-src` (NO `'unsafe-inline'`) while letting the framework's
 * own scripts run. `'strict-dynamic'` lets those nonced bootstrap scripts
 * load the hashed `/_next/static/chunks/*` bundles.
 *
 * This supersedes the static CSP header in next.config.mjs (removed there to
 * avoid a conflicting second CSP). All other security headers (HSTS,
 * Referrer-Policy, Permissions-Policy, etc.) stay in next.config.mjs.
 */
import { NextRequest, NextResponse } from 'next/server';

function buildCsp(nonce: string): string {
  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3010';
  let apiHttp = apiBase;
  let apiWs = apiBase.replace(/^https?:/, (m) => (m === 'https:' ? 'wss:' : 'ws:'));
  try {
    const u = new URL(apiBase);
    apiHttp = `${u.protocol}//${u.host}`;
    apiWs = `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`;
  } catch {
    /* fall through to defaults */
  }

  const directives = {
    'default-src': ["'self'"],
    // Nonce + strict-dynamic: the framework's inline bootstrap scripts carry
    // the nonce and are trusted to load the hashed chunk bundles. No
    // 'unsafe-inline' — arbitrary injected inline scripts stay blocked.
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"],
    // Next injects inline critical CSS without a nonce hook; unsafe-inline
    // scoped to styles only is the standard mitigation and does not weaken
    // script protection.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", apiHttp, apiWs],
    'frame-ancestors': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'object-src': ["'none'"],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
  };

  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');
}

export function middleware(request: NextRequest): NextResponse {
  // base64 random nonce, fresh per request.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp(nonce);

  // Next reads the nonce off the REQUEST header CSP and applies it to the
  // scripts it renders.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // And the browser enforces it via the RESPONSE header.
  response.headers.set('content-security-policy', csp);
  return response;
}

export const config = {
  // Run on every HTML document route. Skip Next static assets, the image
  // optimiser, the favicon, and any /proxy rewrite so we don't double-process
  // non-document responses.
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|proxy/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
