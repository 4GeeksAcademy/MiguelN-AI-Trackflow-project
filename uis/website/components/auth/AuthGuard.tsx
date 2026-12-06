"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useSession } from "@/components/auth/AuthProvider";
import { StateMessage } from "@/components/common/StateMessage";
import { LOGIN_PATH } from "@/lib/auth-storage";

/**
 * Renders protected content only once the session is confirmed. While the
 * token is being checked, or while the redirect to `/login` is in flight, it
 * shows a neutral placeholder so no protected data is ever painted.
 *
 * When the check itself failed - the API was down, not the token - it says so
 * and offers a retry, rather than pretending the user was signed out.
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { status, error, retry } = useSession();

  if (status === "authenticated") {
    return <>{children}</>;
  }

  if (status === "error") {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-col px-6 py-24">
        <StateMessage tone="error">
          <p className="font-semibold">We could not check your session.</p>
          <p className="mt-1">{error}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={retry}
              className="btn-danger"
            >
              Try again
            </button>
            <Link href={LOGIN_PATH} className="text-link text-sm">
              Go to sign in
            </Link>
          </div>
        </StateMessage>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center px-6 py-24">
      <div
        className="h-8 w-8 rounded-full border-2 border-[color:var(--hairline-strong)] border-t-[color:var(--brand-primary)] motion-safe:animate-spin"
        aria-hidden="true"
      />
      <p role="status" className="mt-4 text-sm text-[color:var(--ink-muted)]">
        {status === "loading" ? "Checking your session..." : "Redirecting to sign in..."}
      </p>
    </main>
  );
}
