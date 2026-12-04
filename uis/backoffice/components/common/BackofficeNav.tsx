"use client";

import { useSession } from "@/components/auth/AuthProvider";
import { BackofficeNavShell } from "@/components/common/BackofficeNavShell";
import { useOperationalAlerts } from "@/components/live/OperationsLiveContext";
import { useRfpLive } from "@/components/rfp/RfpLiveContext";
import { RfpLiveIndicator } from "@/components/rfp/RfpLiveIndicator";
import { OPERATIONS_PATH, unacknowledgedCount } from "@/lib/operations-live";
import { RFP_PATH } from "@/lib/rfp";

/**
 * The header for signed-in views: the shared bar with the account menu, and for staff the
 * live updates: the connection's state, how many new tickets wait on "RFP intake", and how
 * many operational alerts nobody has taken in charge on "Alerts".
 */
export function BackofficeNav() {
  const { user, signOut } = useSession();
  const { live } = useRfpLive();
  const { alerts } = useOperationalAlerts();

  return (
    <BackofficeNavShell
      role={user ? user.role : null}
      account={user ? { email: user.email, onSignOut: signOut } : undefined}
      counts={{ [RFP_PATH]: live.unseen.length, [OPERATIONS_PATH]: unacknowledgedCount(alerts) }}
      live={<RfpLiveIndicator />}
    />
  );
}
