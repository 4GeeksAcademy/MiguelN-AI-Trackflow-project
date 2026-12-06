import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import { TrackFlowNav } from "@/components/common/TrackFlowNav";
import "./globals.css";

// One variable family for the whole world: its width axis gives the board's
// condensed signage voice and the normal-width UI text (DESIGN.md).
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "TrackFlow | Logistics Modernization Across Mexico and Spain",
  description: "TrackFlow corporate website and operations surfaces, including candidate pipeline tooling.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`}>
      <body className="min-h-full">
        {/* `overflow-x-clip`, not `hidden`: hidden would make this a scroll container and break the home page's sticky journey. */}
        <div className="relative min-h-full overflow-x-clip bg-[color:var(--background)] text-[color:var(--foreground)]">
          <TrackFlowNav />
          {children}
        </div>
      </body>
    </html>
  );
}
