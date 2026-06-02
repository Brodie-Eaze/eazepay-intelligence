import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Providers } from '@/lib/providers';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'EazePay Intelligence',
  description: 'Data warehouse for the EazePay group of businesses.',
};

/**
 * Force dynamic rendering app-wide so the per-request CSP nonce (set in
 * src/middleware.ts) is actually applied to Next's inline bootstrap scripts.
 * Statically-prerendered routes bake their scripts at build time with no
 * nonce, so the per-request nonce in the header never matches them and they
 * stay blocked — leaving the client unhydrated ("Loading…" forever).
 * Dynamic rendering lets Next stamp the live nonce onto every script tag.
 * The dashboard is auth-gated and runtime-driven anyway, so there is no
 * meaningful loss of static optimisation here.
 */
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
