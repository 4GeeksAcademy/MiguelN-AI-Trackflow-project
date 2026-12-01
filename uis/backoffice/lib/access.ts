import type { UserRole } from "@/types/auth";

/**
 * Who may open which backoffice page (OWASP Top 10 audit, SEC-07).
 *
 * A self-registered account is a customer (`user` role). It keeps its own account and the
 * support assistant; every other page is for TrackFlow staff (admin, manager). The API
 * enforces the same rule on every route (SEC-01, SEC-02): this only stops the backoffice
 * from showing a customer screens whose data it would refuse anyway.
 */
export const STAFF_ROLES: readonly UserRole[] = ["admin", "manager"];

/** The pages a customer account may open: its own account and the support assistant. */
export const CUSTOMER_PATHS: readonly string[] = ["/account", "/knowledge"];

/** Where the staff-only screen sends a customer instead. */
export const CUSTOMER_HOME = "/knowledge";

export function isStaff(role: UserRole | null | undefined): boolean {
  return role != null && STAFF_ROLES.includes(role);
}

function underPath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function canOpen(role: UserRole | null | undefined, pathname: string): boolean {
  return isStaff(role) || CUSTOMER_PATHS.some((path) => underPath(pathname, path));
}

/** The navigation links a signed-in account may follow; every link when the role is unknown. */
export function visibleLinks<T extends { href: string }>(
  links: readonly T[],
  role: UserRole | null | undefined,
): T[] {
  if (role === undefined) {
    return [...links];
  }
  return links.filter((link) => canOpen(role, link.href));
}
