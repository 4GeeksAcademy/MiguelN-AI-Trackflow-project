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

/**
 * Pages for the admin role alone: account and role management. The API refuses a manager
 * the same writes (`PUT /users/{id}` changes `role` and `is_active` for admins only).
 */
export const ADMIN_PATHS: readonly string[] = ["/admin"];

export function isStaff(role: UserRole | null | undefined): boolean {
  return role != null && STAFF_ROLES.includes(role);
}

export function isAdmin(role: UserRole | null | undefined): boolean {
  return role === "admin";
}

function underPath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function canOpen(role: UserRole | null | undefined, pathname: string): boolean {
  if (ADMIN_PATHS.some((path) => underPath(pathname, path))) {
    return isAdmin(role);
  }
  return isStaff(role) || CUSTOMER_PATHS.some((path) => underPath(pathname, path));
}

/**
 * The navigation links an account may follow. None before signing in: the sign-in screens
 * show no staff destinations at all (decided with the developer, 2026-12-04).
 */
export function visibleLinks<T extends { href: string }>(
  links: readonly T[],
  role: UserRole | null | undefined,
): T[] {
  if (role == null) {
    return [];
  }
  return links.filter((link) => canOpen(role, link.href));
}
