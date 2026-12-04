"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { useSession } from "@/components/auth/AuthProvider";
import { StateMessage } from "@/components/common/StateMessage";
import { CUSTOMER_HOME, canOpen, isStaff } from "@/lib/access";
import { DASHBOARD_PATH } from "@/lib/navigation";

/**
 * Inside the session guard: an account sees only the pages `lib/access.ts` allows it. A
 * customer (self-registered, `user` role) keeps its account and the support assistant; the
 * "Admin" pages need the admin role. On any other page the account gets a notice instead
 * of the page, so no screen it may not use is painted and none of its requests is made.
 *
 * The dashboard is the one exception for a customer: it is where every sign-in lands, so
 * instead of a refusal the customer is taken straight to the support assistant.
 */
export function StaffGate({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const sendCustomerHome = user != null && !isStaff(user.role) && pathname === DASHBOARD_PATH;

  useEffect(() => {
    if (sendCustomerHome) {
      router.replace(CUSTOMER_HOME);
    }
  }, [router, sendCustomerHome]);

  if (!user || canOpen(user.role, pathname)) {
    return <>{children}</>;
  }

  if (sendCustomerHome) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-col px-6 py-24">
        <StateMessage tone="info">Opening the support assistant…</StateMessage>
      </main>
    );
  }

  if (isStaff(user.role)) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-col px-6 py-24">
        <StateMessage tone="info">
          <p className="font-semibold">This area is for administrators.</p>
          <p className="mt-1">Ask an administrator to change roles or account access.</p>
          <div className="mt-4">
            <Link
              href={DASHBOARD_PATH}
              className="text-sm font-semibold text-[color:var(--brand-primary)] hover:underline"
            >
              Back to the dashboard
            </Link>
          </div>
        </StateMessage>
      </main>
    );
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
