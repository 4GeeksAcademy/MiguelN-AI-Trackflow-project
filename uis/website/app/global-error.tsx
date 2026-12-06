"use client";

import Link from "next/link";
import { useEffect } from "react";
import { StateMessage } from "@/components/common/StateMessage";
import "./globals.css";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  unstable_retry: () => void;
};

/**
 * Replaces the root layout when the layout itself throws, so it has to bring
 * its own `<html>`, `<body>` and styles. Same message and exits as `error.tsx`.
 */
export default function GlobalError({ error, unstable_retry }: GlobalErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-full bg-[color:var(--background)] text-[color:var(--foreground)]">
        <title>Something went wrong | TrackFlow</title>
        <main className="mx-auto flex w-full max-w-xl flex-col px-6 py-24">
          <StateMessage tone="error">
            <p className="font-semibold">Something went wrong while showing this page.</p>
            <p className="mt-1">Please try again. If it keeps happening, contact TrackFlow Tech.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => unstable_retry()}
                className="btn-danger"
              >
                Try again
              </button>
              <Link href="/" className="text-link text-sm">
                Go to the homepage
              </Link>
            </div>
          </StateMessage>
        </main>
      </body>
    </html>
  );
}
