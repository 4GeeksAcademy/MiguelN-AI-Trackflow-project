import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { TelemetryTracker } from "@/components/telemetry/TelemetryTracker";

// One variable family for the whole world: its width axis gives the board's
// condensed signage voice and the normal-width UI text (DESIGN.md).
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "TrackFlow Backoffice",
  description: "Internal operations workspace for TrackFlow teams, including the supplier directory.",
};

/**
 * Shell only. Navigation lives in `app/(protected)/layout.tsx` because it is
 * session-aware, and the sign-in and registration screens render without it.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="min-h-screen text-[color:var(--foreground)]">
        <TelemetryTracker />
        {children}
      </body>
    </html>
  );
}
