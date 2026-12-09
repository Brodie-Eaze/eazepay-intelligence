'use client';

import Link from 'next/link';

/**
 * Persistent platform-health badge.
 *
 * Surfaces overall system status as a small pill that lives in the
 * sidebar footer. Clicks through to /status for the per-subsystem
 * breakdown.
 *
 * TODO(eaze-trust): wire `status` to a real /health probe. Today the
 * value is hard-coded to "operational" so the chrome is in place; the
 * /status page itself owns the per-subsystem mock data.
 */

export type SystemStatus = 'operational' | 'degraded' | 'outage';

interface StatusBadgeProps {
  status?: SystemStatus;
  className?: string;
}

const LABEL: Record<SystemStatus, string> = {
  operational: 'All systems operational',
  degraded: 'Degraded performance',
  outage: 'Service disruption',
};

// Health colours intentionally use literal Tailwind palette values
// (emerald / amber / rose) — the project's `success`/`warn`/`danger`
// tokens are repurposed onto a navy + slate scale and would read as
// neutral, not as health signal. This mirrors PageHeader's status pill
// and PulseDot's literal hex usage.
const DOT: Record<SystemStatus, string> = {
  operational: 'bg-emerald-500',
  degraded: 'bg-amber-500',
  outage: 'bg-rose-500',
};

const PING: Record<SystemStatus, string> = {
  operational: 'bg-emerald-500/60',
  degraded: 'bg-amber-500/60',
  outage: 'bg-rose-500/60',
};

const TEXT: Record<SystemStatus, string> = {
  operational: 'text-emerald-700',
  degraded: 'text-amber-700',
  outage: 'text-rose-700',
};

const RING: Record<SystemStatus, string> = {
  operational: 'ring-emerald-500/20',
  degraded: 'ring-amber-500/25',
  outage: 'ring-rose-500/25',
};

export function StatusBadge({ status = 'operational', className }: StatusBadgeProps): JSX.Element {
  const label = LABEL[status];
  return (
    <Link
      href="/status"
      aria-label={`Platform status: ${label}. View status page.`}
      className={`group inline-flex items-center gap-2 rounded-md bg-surface px-2 py-1 text-[11px] font-medium tracking-tight ring-1 transition hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${RING[status]} ${className ?? ''}`}
    >
      <span className="relative inline-flex h-2 w-2" aria-hidden="true">
        {status === 'operational' && (
          <span
            className={`absolute inset-0 inline-flex animate-ping rounded-full ${PING[status]}`}
          />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${DOT[status]}`} />
      </span>
      <span className={TEXT[status]}>{label}</span>
    </Link>
  );
}
