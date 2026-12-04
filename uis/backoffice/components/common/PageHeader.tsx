import type { ReactNode } from "react";

type PageHeaderProps = {
  /** The menu section the page belongs to ("Operations", "Insights"...). */
  section: string;
  title: string;
  children?: ReactNode;
  /** Controls on the right of the title (a primary action). */
  actions?: ReactNode;
};

/**
 * The page header most modules use (Weekly report, RFP intake, Alerts, Inventory): the
 * menu section, the page title, one paragraph saying what the page is for.
 */
export function PageHeader({ section, title, children, actions }: PageHeaderProps) {
  return (
    <header className="mb-6 border-b border-[color:var(--border-soft)] pb-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-600">{section}</p>
          <h1 className="text-2xl font-semibold leading-tight text-[color:var(--foreground)]">{title}</h1>
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="mt-2 max-w-3xl text-sm text-slate-600">{children}</div> : null}
    </header>
  );
}
