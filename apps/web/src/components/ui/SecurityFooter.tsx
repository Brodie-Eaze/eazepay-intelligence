import Link from 'next/link';

/**
 * Persistent trust-signal footer for the authenticated shell.
 *
 * One quiet line on every page that surfaces the security posture a
 * reviewer / lender would otherwise have to take on faith. Pairs with
 * StatusBadge in the sidebar and the /security overview page.
 *
 * Sentence case, no exclamation, no "please" — matches the Sprint D
 * copy voice.
 */
export function SecurityFooter(): JSX.Element {
  return (
    <footer
      role="contentinfo"
      className="mt-10 border-t border-line2 pt-4 pb-2 text-center text-[11px] text-soft"
    >
      <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <span>SOC 2 Type II in progress</span>
        <span aria-hidden="true">·</span>
        <span>AES-256 encryption at rest</span>
        <span aria-hidden="true">·</span>
        <span>TLS 1.3 in transit</span>
        <span aria-hidden="true">·</span>
        <span>AU + US data residency</span>
        <span aria-hidden="true">·</span>
        <Link
          href="/security"
          className="text-ink2 hover:text-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
        >
          Security details →
        </Link>
      </span>
    </footer>
  );
}
