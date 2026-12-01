"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSession } from "@/components/auth/AuthProvider";
import { StateMessage } from "@/components/common/StateMessage";
import { CUSTOMER_HOME, canOpen } from "@/lib/access";

/**
 * Inside the session guard: a customer account sees only the pages `lib/access.ts` allows
 * it (its account and the support assistant). On any other page it gets this notice
 * instead of the page, so no staff screen is painted and none of its requests is made.
 */
export function StaffGate({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const pathname = usePathname();

  if (!user || canOpen(user.role, pathname)) {
    return <>{children}</>;
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col px-6 py-24">
      <StateMessage tone="info">
        <p className="font-semibold">This area is for TrackFlow staff.</p>
        <p className="mt-1">
          Your account can use the support assistant and manage its own profile.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Link
            href={CUSTOMER_HOME}
            className="text-sm font-semibold text-[color:var(--brand-primary)] hover:underline"
          >
            Open the support assistant
          </Link>
          <Link
            href="/account/profile"
            className="text-sm font-semibold text-[color:var(--brand-primary)] hover:underline"
          >
            Your profile
          </Link>
        </div>
      </StateMessage>
    </main>
  );
}
