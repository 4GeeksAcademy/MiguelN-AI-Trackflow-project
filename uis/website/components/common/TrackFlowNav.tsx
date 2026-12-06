import Image from "next/image";
import Link from "next/link";
import { NavMenu } from "@/components/common/NavMenu";

/**
 * The internal backoffice is a separate app (uis/backoffice, port 3001 locally). Staff reach
 * it from here; it lists no destination until a staff member has signed in.
 */
const BACKOFFICE_URL = (process.env.NEXT_PUBLIC_BACKOFFICE_URL?.trim() || "http://localhost:3001").replace(/\/+$/, "");

type TrackFlowNavProps = {
  subtitle?: string;
};

const LINKS = [
  { href: "/", label: "Home", external: false },
  { href: "/candidates", label: "Candidates", external: false },
  { href: "/login", label: "Sign in", external: false },
  { href: `${BACKOFFICE_URL}/login`, label: "Staff backoffice", external: true },
] as const;

/**
 * Header for the public site: the board's blue band, carried on every page.
 * It stays a server component with static links only: no token read and no
 * redirect, so the corporate page is untouched by authentication. Session
 * controls live in `SessionBar`, inside the protected route group.
 */
export function TrackFlowNav({ subtitle = "Faster routes, smarter deliveries" }: TrackFlowNavProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[color:var(--board-deep)] bg-[color:var(--board)] text-white [--focus-ring:#ffffff]">
      <nav
        aria-label="Primary"
        className="mx-auto flex h-[var(--nav-h)] w-full max-w-[90rem] items-center justify-between gap-3 px-4 sm:px-8 md:px-10"
      >
        <Link href="/" className="flex min-w-0 items-center gap-3 rounded-[var(--radius-control)]">
          <Image
            src="/trackflow-logo.png"
            alt="TrackFlow company logo"
            width={40}
            height={40}
            className="h-9 w-9 shrink-0 rounded-[var(--radius-control)] bg-white object-cover sm:h-10 sm:w-10"
            priority
          />
          <span className="min-w-0">
            <span className="font-display block text-xl leading-none">TrackFlow</span>
            <span className="mt-1 hidden text-xs leading-none text-white min-[380px]:block">{subtitle}</span>
          </span>
        </Link>

        <div className="hidden items-center gap-1 sm:flex">
          {LINKS.map((link) =>
            link.external ? (
              <a
                key={link.label}
                href={link.href}
                className="rounded-[var(--radius-control)] px-3 py-2 text-sm font-semibold text-white hover:bg-white/10"
              >
                {link.label}
              </a>
            ) : link.label === "Sign in" ? (
              <Link
                key={link.label}
                href={link.href}
                className="mx-1 rounded-[var(--radius-control)] border border-white/60 px-3 py-1.5 text-sm font-semibold text-white hover:border-white hover:bg-white/10"
              >
                {link.label}
              </Link>
            ) : (
              <Link
                key={link.label}
                href={link.href}
                className="rounded-[var(--radius-control)] px-3 py-2 text-sm font-semibold text-white hover:bg-white/10"
              >
                {link.label}
              </Link>
            ),
          )}
        </div>

        <NavMenu>
          <ul className="grid">
            {LINKS.map((link) => (
              <li key={link.label}>
                {link.external ? (
                  <a
                    href={link.href}
                    className="block rounded-[var(--radius-control)] px-3 py-2.5 text-sm font-semibold text-[color:var(--ink)] hover:bg-[color:var(--surface-sunk)]"
                  >
                    {link.label}
                  </a>
                ) : (
                  <Link
                    href={link.href}
                    className="block rounded-[var(--radius-control)] px-3 py-2.5 text-sm font-semibold text-[color:var(--ink)] hover:bg-[color:var(--surface-sunk)]"
                  >
                    {link.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </NavMenu>
      </nav>
    </header>
  );
}
