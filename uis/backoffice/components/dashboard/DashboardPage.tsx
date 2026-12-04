"use client";

import Link from "next/link";
import { useSession } from "@/components/auth/AuthProvider";
import { BackofficeConsoleBeacon } from "@/components/BackofficeConsoleBeacon";
import { useOperationalAlerts } from "@/components/live/OperationsLiveContext";
import { useRfpLive } from "@/components/rfp/RfpLiveContext";
import { sectionsFor } from "@/lib/navigation";
import { OPERATIONS_PATH, unacknowledgedCount } from "@/lib/operations-live";
import { RFP_PATH } from "@/lib/rfp";

// The first operational truth the backoffice ever showed (memory-bank milestone): from
// CONTEXT.md, Reverse Logistics returns are 18-25% of volume depending on client and country.
const RETURNS_SHARE_MIN_PERCENT = 18;
const RETURNS_SHARE_MAX_PERCENT = 25;
const RETURNS_MIDPOINT_PERCENT = (RETURNS_SHARE_MIN_PERCENT + RETURNS_SHARE_MAX_PERCENT) / 2;

const ROLE_LABEL = { admin: "administrator", manager: "manager", user: "customer" } as const;

/**
 * The backoffice home: one card per section of `lib/navigation.ts`, each module a link with
 * what it is for. It is built from the same catalogue as the header, filtered by the same
 * access rule, so every module a staff member may open is one click from here.
 */
export function DashboardPage() {
  const { user } = useSession();
  const { live } = useRfpLive();
  const { alerts } = useOperationalAlerts();
  const sections = sectionsFor(user?.role ?? null);
  const counts: Record<string, number> = {
    [RFP_PATH]: live.unseen.length,
    [OPERATIONS_PATH]: unacknowledgedCount(alerts),
  };
  const name = user?.profile?.name?.trim() || user?.email;

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10 md:px-10">
      <BackofficeConsoleBeacon
        message={`[Backoffice] Client console -> returns range ${RETURNS_SHARE_MIN_PERCENT}-${RETURNS_SHARE_MAX_PERCENT}% (midpoint ${RETURNS_MIDPOINT_PERCENT}%).`}
      />

      <header className="border-b border-[color:var(--border-soft)] pb-6">
        <p className="font-mono text-xs uppercase tracking-[0.22em] text-[color:var(--brand-primary)]">
          TrackFlow backoffice
        </p>
        <h1 className="mt-2 text-3xl font-semibold leading-tight text-[color:var(--foreground)] md:text-4xl">
          {name ? `Welcome, ${name}` : "Welcome"}
        </h1>
        <p className="mt-2 max-w-3xl text-base text-slate-600">
          Every module of the platform, grouped by the team that uses it.
          {user ? ` You are signed in as ${ROLE_LABEL[user.role]}.` : null}
        </p>
      </header>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`dashboard-${section.id}`}
            className="rounded-3xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-6 shadow-[0_18px_60px_rgba(37,99,235,0.08)]"
          >
            <h2
              id={`dashboard-${section.id}`}
              className="font-mono text-xs uppercase tracking-[0.2em] text-[color:var(--brand-primary)]"
            >
              {section.label}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{section.description}</p>
            <ul className="mt-4 divide-y divide-[color:var(--border-soft)]">
              {section.links.map((link) => {
                const count = counts[link.href] ?? 0;
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="group flex items-center justify-between gap-4 rounded-xl px-2 py-3 transition hover:bg-[color:var(--brand-primary)]/5"
                    >
                      <span>
                        <span className="flex items-center gap-2 text-sm font-semibold text-[color:var(--foreground)] group-hover:text-[color:var(--brand-primary)]">
                          {link.label}
                          {count > 0 ? (
                            <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-[color:var(--brand-accent)] px-1.5 text-[0.7rem] font-bold leading-none text-[color:var(--on-accent)]">
                              {count}
                              <span className="sr-only"> new</span>
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-sm text-slate-500">{link.description}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[color:var(--brand-primary)]"
                      >
                        →
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <aside className="mt-8 rounded-2xl border border-dashed border-[color:var(--border-soft)] px-5 py-4 text-sm text-slate-600">
        <span className="font-semibold text-[color:var(--foreground)]">Company baseline: </span>
        Reverse Logistics returns are {RETURNS_SHARE_MIN_PERCENT}–{RETURNS_SHARE_MAX_PERCENT}% of
        total volume depending on client and country (midpoint {RETURNS_MIDPOINT_PERCENT}%).
      </aside>
    </main>
  );
}
