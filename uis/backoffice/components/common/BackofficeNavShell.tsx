"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { isStaff } from "@/lib/access";
import { LOGIN_PATH } from "@/lib/auth-storage";
import {
  ACCOUNT_LINKS,
  activeHref,
  DASHBOARD_PATH,
  homeFor,
  type NavSection,
  sectionsFor,
} from "@/lib/navigation";
import type { UserRole } from "@/types/auth";

type Account = {
  email: string;
  onSignOut: () => void;
};

type BackofficeNavShellProps = {
  /**
   * The signed-in account's role. Absent on the sign-in screens, where the header shows the
   * wordmark only: no destination is listed before a staff member has signed in.
   */
  role?: UserRole | null;
  /** The signed-in account, for the account menu. */
  account?: Account;
  /**
   * A count shown on a link (and summed on its section), keyed by href: new RFP tickets on
   * "RFP intake", open alerts nobody has taken in charge on "Alerts". Zero shows nothing.
   */
  counts?: Partial<Record<string, number>>;
  /** Live status shown before the account menu (the RFP stream's connection state). */
  live?: ReactNode;
};

const ACCOUNT_MENU = "account";
const MOBILE_MENU = "mobile";

function CountBadge({ count }: { count: number }) {
  if (count <= 0) {
    return null;
  }
  return (
    <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-[color:var(--brand-accent)] px-1.5 text-[0.7rem] font-bold leading-none text-[color:var(--on-accent)]">
      {count}
      <span className="sr-only"> new</span>
    </span>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
    >
      <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function sectionCount(section: NavSection, counts: Partial<Record<string, number>>): number {
  return section.links.reduce((sum, link) => sum + (counts[link.href] ?? 0), 0);
}

const linkBase = "whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition";
const linkIdle =
  "text-slate-600 hover:bg-[color:var(--brand-primary)]/5 hover:text-[color:var(--brand-primary)]";
const linkActive = "bg-[color:var(--brand-primary)]/10 text-[color:var(--brand-primary)]";

/**
 * The backoffice header: wordmark, the sections of `lib/navigation.ts` as disclosure menus,
 * live status and the account menu.
 *
 * Staff see Dashboard plus one menu per section they may open (Operations, Incidents &
 * support, Commercial, Insights, and Admin for admins). A customer account sees the support
 * assistant and its account menu only. The sign-in screens show the wordmark alone.
 *
 * One menu is open at a time. Escape closes it and returns focus to its button; a click
 * outside the header, or a navigation, closes it too. Below the `lg` breakpoint the sections
 * fold into a single "Menu" panel.
 */
export function BackofficeNavShell({ role, account, counts = {}, live }: BackofficeNavShellProps) {
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  // The open menu belongs to the page it was opened on, so navigating closes it without
  // an effect that sets state.
  const [menu, setMenu] = useState<{ id: string; path: string } | null>(null);
  const openId = menu !== null && menu.path === pathname ? menu.id : null;

  const signedIn = role != null;
  const staff = isStaff(role);
  const sections = sectionsFor(role);
  const hrefs = [
    ...(staff ? [DASHBOARD_PATH] : []),
    ...sections.flatMap((section) => section.links.map((link) => link.href)),
    ...(signedIn ? ACCOUNT_LINKS.map((link) => link.href) : []),
  ];
  const currentHref = activeHref(pathname, hrefs);

  useEffect(() => {
    if (openId === null) {
      return;
    }
    function onPointerDown(event: PointerEvent) {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setMenu(null);
      }
    }
    // Keyboard users leave a menu by tabbing out of the header; that closes it too.
    function onFocusIn(event: FocusEvent) {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setMenu(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        const button = document.getElementById(`nav-button-${openId}`);
        setMenu(null);
        button?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openId]);

  function toggle(id: string) {
    setMenu(openId === id ? null : { id, path: pathname });
  }

  // Following any header link closes the menu. Without this, coming back to the page a menu
  // was opened on (the wordmark leads home) would show that menu open again.
  function close() {
    setMenu(null);
  }

  function navLink(href: string, label: string, extraClass = "") {
    const isActive = href === currentHref;
    return (
      <Link
        href={href}
        onClick={close}
        aria-current={isActive ? "page" : undefined}
        className={`flex items-center gap-1.5 ${linkBase} ${isActive ? linkActive : linkIdle} ${extraClass}`}
      >
        {label}
        <CountBadge count={counts[href] ?? 0} />
      </Link>
    );
  }

  function sectionPanel(section: NavSection) {
    return (
      <ul className="space-y-0.5">
        {section.links.map((link) => {
          const isActive = link.href === currentHref;
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={close}
                aria-current={isActive ? "page" : undefined}
                className={`block rounded-xl px-3 py-2 transition ${
                  isActive
                    ? "bg-[color:var(--brand-primary)]/10"
                    : "hover:bg-[color:var(--brand-primary)]/5"
                }`}
              >
                <span
                  className={`flex items-center gap-1.5 text-sm font-semibold ${
                    isActive ? "text-[color:var(--brand-primary)]" : "text-[color:var(--foreground)]"
                  }`}
                >
                  {link.label}
                  <CountBadge count={counts[link.href] ?? 0} />
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">{link.description}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b border-[color:var(--border-soft)] bg-[color:var(--surface)]/90 backdrop-blur"
    >
      <nav
        aria-label="Backoffice"
        className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-6 py-3 md:px-10"
      >
        <Link href={signedIn ? homeFor(role) : LOGIN_PATH} onClick={close} className="flex shrink-0 flex-col">
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.22em] text-[color:var(--brand-primary)]">
            TrackFlow
          </span>
          <span className="text-base font-semibold leading-tight text-[color:var(--foreground)]">
            Backoffice
          </span>
        </Link>

        {signedIn ? (
          <>
            <ul className="hidden flex-1 items-center gap-1 lg:flex">
              {staff ? <li>{navLink(DASHBOARD_PATH, "Dashboard")}</li> : null}
              {sections.map((section) => {
                if (!staff) {
                  // A customer has no sections to browse, only its few destinations.
                  return section.links.map((link) => <li key={link.href}>{navLink(link.href, link.label)}</li>);
                }
                const isOpen = openId === section.id;
                const holdsCurrent = section.links.some((link) => link.href === currentHref);
                return (
                  <li key={section.id} className="relative">
                    <button
                      type="button"
                      id={`nav-button-${section.id}`}
                      aria-expanded={isOpen}
                      aria-controls={`nav-menu-${section.id}`}
                      onClick={() => toggle(section.id)}
                      className={`flex items-center gap-1.5 ${linkBase} ${
                        holdsCurrent || isOpen ? linkActive : linkIdle
                      }`}
                    >
                      {section.label}
                      <CountBadge count={sectionCount(section, counts)} />
                      <Chevron open={isOpen} />
                    </button>
                    {isOpen ? (
                      <div
                        id={`nav-menu-${section.id}`}
                        className="absolute left-0 top-full z-40 mt-2 w-80 rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-2 shadow-[0_18px_50px_rgba(15,23,42,0.14)]"
                      >
                        <p className="px-3 pb-2 pt-1 text-xs text-slate-500">{section.description}</p>
                        {sectionPanel(section)}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            <div className="flex shrink-0 items-center gap-2">
              {live}
              {account ? (
                <div className="relative">
                  <button
                    type="button"
                    id={`nav-button-${ACCOUNT_MENU}`}
                    aria-expanded={openId === ACCOUNT_MENU}
                    aria-controls={`nav-menu-${ACCOUNT_MENU}`}
                    onClick={() => toggle(ACCOUNT_MENU)}
                    className={`flex max-w-[14rem] items-center gap-1.5 rounded-xl border border-[color:var(--border-soft)] px-3 py-2 text-sm font-semibold transition ${
                      openId === ACCOUNT_MENU ? linkActive : linkIdle
                    }`}
                  >
                    <span className="sr-only">Account menu for </span>
                    <span className="truncate font-mono text-xs">{account.email}</span>
                    <Chevron open={openId === ACCOUNT_MENU} />
                  </button>
                  {openId === ACCOUNT_MENU ? (
                    <div
                      id={`nav-menu-${ACCOUNT_MENU}`}
                      className="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-2 shadow-[0_18px_50px_rgba(15,23,42,0.14)]"
                    >
                      <p className="px-3 pb-2 pt-1 text-xs text-slate-500">
                        Signed in as {role === "admin" ? "an administrator" : staff ? "staff" : "a customer"}
                      </p>
                      <ul className="space-y-0.5">
                        {ACCOUNT_LINKS.map((link) => (
                          <li key={link.href}>{navLink(link.href, link.label, "w-full")}</li>
                        ))}
                        <li className="mt-1 border-t border-[color:var(--border-soft)] pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              close();
                              account.onSignOut();
                            }}
                            className={`w-full text-left ${linkBase} ${linkIdle}`}
                          >
                            Log out
                          </button>
                        </li>
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <button
                type="button"
                id={`nav-button-${MOBILE_MENU}`}
                aria-expanded={openId === MOBILE_MENU}
                aria-controls={`nav-menu-${MOBILE_MENU}`}
                onClick={() => toggle(MOBILE_MENU)}
                className={`${linkBase} border border-[color:var(--border-soft)] lg:hidden ${
                  openId === MOBILE_MENU ? linkActive : linkIdle
                }`}
              >
                Menu
              </button>
            </div>
          </>
        ) : null}
      </nav>

      {signedIn && openId === MOBILE_MENU ? (
        <div
          id={`nav-menu-${MOBILE_MENU}`}
          className="border-t border-[color:var(--border-soft)] px-6 py-4 lg:hidden"
        >
          <div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-2">
            {staff ? <div>{navLink(DASHBOARD_PATH, "Dashboard")}</div> : null}
            {sections.map((section) => (
              <div key={section.id}>
                <p className="px-3 pb-1 font-mono text-[0.65rem] uppercase tracking-[0.18em] text-[color:var(--brand-primary)]">
                  {section.label}
                </p>
                {sectionPanel(section)}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </header>
  );
}
