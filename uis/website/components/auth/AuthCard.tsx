import type { ReactNode } from "react";

type AuthCardProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
};

/**
 * The shared frame for the sign-in and registration screens. The site header
 * is already rendered by the root layout, so this only frames the form.
 */
export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col justify-center px-4 py-12 sm:px-6 sm:py-16">
      <section className="panel overflow-hidden shadow-[var(--shadow-overlay)]">
        {/* The board: the form's name on the same enamel blue as the site header. */}
        <div className="border-b-[6px] border-[color:var(--board-deep)] bg-[color:var(--board)] px-7 py-6 text-white sm:px-9">
          <h1 className="font-display text-[2.25rem]">{title}</h1>
          <p className="mt-2 text-sm text-white">{subtitle}</p>
        </div>
        <div className="px-7 pb-7 pt-1 sm:px-9 sm:pb-9">{children}</div>
      </section>

      <p className="mt-6 text-center text-sm text-[color:var(--ink-muted)]">{footer}</p>
    </main>
  );
}
