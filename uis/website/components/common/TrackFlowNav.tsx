import Image from "next/image";
import Link from "next/link";

/**
 * The internal backoffice is a separate app (uis/backoffice, port 3001 locally). Staff reach
 * it from here; it lists no destination until a staff member has signed in.
 */
const BACKOFFICE_URL = (process.env.NEXT_PUBLIC_BACKOFFICE_URL?.trim() || "http://localhost:3001").replace(/\/+$/, "");

type TrackFlowNavProps = {
  subtitle?: string;
};

/**
 * Header for the public site. It stays a server component with static links
 * only: no token read and no redirect, so the corporate page is untouched by
 * authentication. Session controls live in `SessionBar`, inside the protected
 * route group.
 */
export function TrackFlowNav({ subtitle = "Faster routes, smarter deliveries" }: TrackFlowNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[color:var(--border-soft)] bg-[color:var(--surface)/0.9] backdrop-blur-md">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6"
      >
        <Link href="/" className="flex items-center gap-3">
          <Image
            src="/trackflow-logo.png"
            alt="TrackFlow company logo"
            width={40}
            height={40}
            className="h-10 w-10 rounded-xl object-cover ring-1 ring-[color:var(--flow-blue)]/25"
            priority
          />
          <div>
            <p className="font-brand-display text-lg font-bold leading-none text-[color:var(--text-strong)]">TrackFlow</p>
            <p className="text-xs text-[color:var(--text-muted)]">{subtitle}</p>
          </div>
        </Link>

        <div className="hidden items-center gap-6 sm:flex">
          <Link
            href="/"
            className="text-sm font-semibold text-[color:var(--text-muted)] transition hover:text-[color:var(--flow-blue)]"
          >
            Home
          </Link>
          <Link
            href="/candidates"
            className="text-sm font-semibold text-[color:var(--text-muted)] transition hover:text-[color:var(--flow-blue)]"
          >
            Candidates
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-[color:var(--border-soft)] px-3 py-1.5 text-sm font-semibold text-[color:var(--text-muted)] transition hover:border-[color:var(--flow-blue)] hover:text-[color:var(--flow-blue)]"
          >
            Sign in
          </Link>
          <a
            href={`${BACKOFFICE_URL}/login`}
            className="text-sm font-semibold text-[color:var(--text-muted)] transition hover:text-[color:var(--flow-blue)]"
          >
            Staff backoffice
          </a>
        </div>
      </nav>
    </header>
  );
}
