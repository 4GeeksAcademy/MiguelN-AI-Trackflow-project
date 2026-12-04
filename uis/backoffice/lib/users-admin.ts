/**
 * Users & roles (`/admin/users`), for administrators.
 *
 * `GET /users` lists every account (staff); `PUT /users/{id}` changes `role` and
 * `is_active`, which the API allows the admin role alone. Roles: admin and manager are
 * staff, user is a customer (self-registered). Every reply is validated.
 */

import { ApiError, parseResponseJson, requestAuthenticatedApi } from "@/lib/api-client";
import { describeError, type ErrorCopy } from "@/lib/friendly-error";
import type { UserRole } from "@/types/auth";

export const USERS_ADMIN_PATH = "/admin/users";

export const ROLE_OPTIONS: readonly { role: UserRole; label: string; description: string }[] = [
  { role: "admin", label: "Administrator", description: "Staff, plus accounts and roles" },
  { role: "manager", label: "Manager", description: "Staff: every backoffice module" },
  { role: "user", label: "Customer", description: "Own account and the support assistant" },
];

export type ManagedUser = {
  id: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
};

class UsersResponseError extends Error {}

const UNREADABLE =
  "The account service returned something this page cannot read. Please refresh, and contact TrackFlow Tech if it keeps happening.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function isManagedUser(value: unknown): value is ManagedUser {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.email === "string" &&
    (value.role === "admin" || value.role === "manager" || value.role === "user") &&
    typeof value.is_active === "boolean" &&
    typeof value.created_at === "string"
  );
}

export async function listUsers(): Promise<ManagedUser[]> {
  const response = await requestAuthenticatedApi("/users", { cache: "no-store" });
  const value = await parseResponseJson(response);
  if (!Array.isArray(value) || !value.every(isManagedUser)) throw new UsersResponseError(UNREADABLE);
  return value;
}

export async function updateUserAccess(
  id: string,
  changes: { role?: UserRole; is_active?: boolean },
): Promise<ManagedUser> {
  const response = await requestAuthenticatedApi(`/users/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
    cache: "no-store",
  });
  const value = await parseResponseJson(response);
  if (!isManagedUser(value)) throw new UsersResponseError(UNREADABLE);
  return value;
}

/** Newest first, then by email: the order the table shows. */
export function sortUsers(users: readonly ManagedUser[]): ManagedUser[] {
  return [...users].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.email.localeCompare(b.email),
  );
}

const USERS_ERROR_COPY: ErrorCopy = {
  offline: "Could not reach TrackFlow. Check your connection and try again.",
  server:
    "The account service is having trouble right now. Please try again in a moment, and contact TrackFlow Tech if it keeps happening.",
  notFound: "That account no longer exists. Refresh the list.",
};

export function describeUsersError(error: unknown): string {
  if (error instanceof UsersResponseError) return error.message;
  if (error instanceof ApiError && error.status === 403) return "Only an administrator can change roles and access.";
  return describeError(error, USERS_ERROR_COPY.server, USERS_ERROR_COPY).message;
}
