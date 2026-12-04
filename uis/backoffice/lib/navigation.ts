import { canOpen, CUSTOMER_HOME, isStaff } from "@/lib/access";
import type { UserRole } from "@/types/auth";

/**
 * Every destination of the backoffice, grouped by the team that uses it.
 *
 * One catalogue feeds both the header menus and the home dashboard's cards, so a module
 * cannot be on one and missing from the other. Who sees a link is not decided here: the
 * single rule is `lib/access.ts` (`canOpen`), the same one `StaffGate` enforces. Staff
 * (admin, manager) see the sections; the "Admin" section needs the admin role; a customer
 * account sees only the support assistant and its account; nobody sees anything before
 * signing in.
 *
 * `tests/frontend/backoffice/navigation.test.ts` fails when a page under
 * `app/(protected)` is in neither this catalogue nor `DETAIL_ROUTES`, so no screen can
 * ship without a way to click to it.
 */

export type NavLink = {
  href: string;
  label: string;
  /** One line for the dashboard card: what the page is for. */
  description: string;
};

export type NavSection = {
  id: string;
  label: string;
  description: string;
  links: readonly NavLink[];
};

export const DASHBOARD_PATH = "/";

export const NAV_SECTIONS: readonly NavSection[] = [
  {
    id: "operations",
    label: "Operations",
    description: "Stock, orders, suppliers and alerts for the Monterrey and Zaragoza warehouses.",
    links: [
      {
        href: "/backoffice/inventory/products",
        label: "Products",
        description: "Stock per SKU and warehouse, and new products.",
      },
      {
        href: "/backoffice/inventory/orders",
        label: "Orders",
        description: "Every inbound and outbound stock movement.",
      },
      {
        href: "/backoffice/inventory/orders/inbound",
        label: "Inbound order",
        description: "Receive stock into a warehouse.",
      },
      {
        href: "/backoffice/inventory/orders/outbound",
        label: "Outbound order",
        description: "Ship stock out of a warehouse.",
      },
      {
        href: "/suppliers",
        label: "Suppliers",
        description: "Carriers and providers, their rates and status.",
      },
      {
        href: "/operations",
        label: "Alerts",
        description: "Expected activity that did not happen in time.",
      },
    ],
  },
  {
    id: "incidents",
    label: "Incidents & support",
    description: "Incidents from every branch, helpdesk exports and the first-line assistant.",
    links: [
      {
        href: "/incidents",
        label: "Incidents",
        description: "Every incident, its status and the summary panel.",
      },
      {
        href: "/incidents/new",
        label: "Report incident",
        description: "Register an incident from any branch.",
      },
      {
        href: "/incidents/analysis",
        label: "Analyze helpdesk CSV",
        description: "Validate a helpdesk export and download its metrics.",
      },
      {
        href: "/knowledge",
        label: "Support assistant",
        description: "Chat with the first-line CX agent: policies, tickets and stock.",
      },
    ],
  },
  {
    id: "commercial",
    label: "Commercial",
    description: "Client proposals and the revenue outlook.",
    links: [
      {
        href: "/rfp",
        label: "RFP intake",
        description: "Client RFPs: department briefs, drafts and approvals.",
      },
      {
        href: "/forecast",
        label: "Sales forecast",
        description: "Monthly revenue forecast and how well the model fits.",
      },
    ],
  },
  {
    id: "insights",
    label: "Insights",
    description: "Leadership KPIs, platform telemetry and how the AI agent behaves.",
    links: [
      {
        href: "/reporting",
        label: "Weekly report",
        description: "Warehouse and client KPIs for one week; run the pipeline.",
      },
      {
        href: "/telemetry-report",
        label: "Telemetry report",
        description: "Backoffice usage and performance over a period.",
      },
      {
        href: "/agent-insights",
        label: "Agent insights",
        description: "Guardrail triggers, saved memories and run traces.",
      },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    description: "Accounts and who may do what.",
    links: [
      {
        href: "/admin/users",
        label: "Users & roles",
        description: "Every account, its role and whether it is active.",
      },
    ],
  },
];

/** The account menu, on the right of the header. Every signed-in account has it. */
export const ACCOUNT_LINKS: readonly NavLink[] = [
  { href: "/account/profile", label: "Profile", description: "Your name and contact details." },
  {
    href: "/account/change-password",
    label: "Change password",
    description: "Set a new password for this account.",
  },
];

/**
 * Protected pages reached from inside another page rather than from the menu, each with
 * the page that links to it. The navigation test reads this list.
 */
export const DETAIL_ROUTES: readonly { route: string; reachedFrom: string }[] = [
  { route: "/incidents/[id]", reachedFrom: "/incidents (each row)" },
  { route: "/suppliers/[id]", reachedFrom: "/suppliers (each supplier name)" },
  { route: "/rfp/[id]", reachedFrom: "/rfp (each ticket)" },
  {
    route: "/agent-insights/runs/[id]",
    reachedFrom: "/knowledge (View trace) and /agent-insights",
  },
];

/** The sections a role may see, each holding only the links that role may open. */
export function sectionsFor(role: UserRole | null | undefined): NavSection[] {
  if (role == null) {
    return [];
  }
  return NAV_SECTIONS.map((section) => ({
    ...section,
    links: section.links.filter((link) => canOpen(role, link.href)),
  })).filter((section) => section.links.length > 0);
}

/** Where the wordmark and a successful sign-in lead: the dashboard for staff. */
export function homeFor(role: UserRole | null | undefined): string {
  return isStaff(role) ? DASHBOARD_PATH : CUSTOMER_HOME;
}

function matches(pathname: string, href: string): boolean {
  if (href === DASHBOARD_PATH) {
    return pathname === DASHBOARD_PATH;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The href of the one link to mark as current, or null.
 *
 * The longest match wins: `/incidents` is a prefix of `/incidents/new`, and both are
 * menu items, so a plain prefix test would mark two links `aria-current="page"`.
 */
export function activeHref(pathname: string, hrefs: readonly string[]): string | null {
  return hrefs
    .filter((href) => matches(pathname, href))
    .reduce<string | null>(
      (best, href) => (best === null || href.length > best.length ? href : best),
      null,
    );
}

/** Every href in the catalogue, account links and the dashboard included. */
export function allHrefs(): string[] {
  return [
    DASHBOARD_PATH,
    ...NAV_SECTIONS.flatMap((section) => section.links.map((link) => link.href)),
    ...ACCOUNT_LINKS.map((link) => link.href),
  ];
}
