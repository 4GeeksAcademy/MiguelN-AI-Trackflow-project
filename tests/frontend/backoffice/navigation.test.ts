import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  ACCOUNT_LINKS,
  activeHref,
  allHrefs,
  DASHBOARD_PATH,
  DETAIL_ROUTES,
  homeFor,
  NAV_SECTIONS,
  sectionsFor,
} from "@/lib/navigation";

// requested1.png: every backoffice module has a visible entry point, and each feature is
// reachable from the home screen by clicking. This suite fails when a page is added under
// app/(protected) without a menu entry (or a declared inbound link), and when a menu entry
// points at a page that does not exist.

const PROTECTED = path.join(__dirname, "../../../uis/backoffice/app/(protected)");

function pageRoutes(directory: string, prefix = ""): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) return pageRoutes(full, `${prefix}/${entry}`);
    return entry === "page.tsx" ? [prefix || "/"] : [];
  });
}

const ROUTES = pageRoutes(PROTECTED);
const isDynamic = (route: string) => route.includes("[");

describe("every protected page can be reached by clicking", () => {
  it("finds the pages", () => {
    expect(ROUTES).toContain("/");
    expect(ROUTES.length).toBeGreaterThan(15);
  });

  it.each(ROUTES.filter((route) => !isDynamic(route)))("%s is in the menu or the account menu", (route) => {
    expect(allHrefs()).toContain(route);
  });

  it.each(ROUTES.filter(isDynamic))("%s is declared with the page that links to it", (route) => {
    expect(DETAIL_ROUTES.map((detail) => detail.route)).toContain(route);
  });

  it("links only to pages that exist", () => {
    for (const href of allHrefs()) {
      expect(ROUTES).toContain(href);
    }
    for (const detail of DETAIL_ROUTES) {
      expect(ROUTES).toContain(detail.route);
    }
  });

  it("lists each destination once", () => {
    const hrefs = allHrefs();
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("describes every module for the dashboard card", () => {
    for (const section of NAV_SECTIONS) {
      expect(section.description.length).toBeGreaterThan(10);
      for (const link of section.links) expect(link.description.length).toBeGreaterThan(10);
    }
  });
});

describe("who sees which sections", () => {
  const labels = (role: Parameters<typeof sectionsFor>[0]) =>
    sectionsFor(role).map((section) => [section.label, section.links.map((link) => link.label)]);

  it("shows nothing before signing in", () => {
    expect(sectionsFor(undefined)).toEqual([]);
    expect(sectionsFor(null)).toEqual([]);
  });

  it("shows a customer the support assistant only", () => {
    expect(labels("user")).toEqual([["Incidents & support", ["Support assistant"]]]);
  });

  it("shows a manager every staff section but not Admin", () => {
    const sections = sectionsFor("manager").map((section) => section.id);
    expect(sections).toEqual(["operations", "incidents", "commercial", "insights"]);
    expect(sectionsFor("manager").flatMap((s) => s.links)).toHaveLength(
      NAV_SECTIONS.filter((s) => s.id !== "admin").flatMap((s) => s.links).length,
    );
  });

  it("shows an admin every section", () => {
    expect(sectionsFor("admin").map((section) => section.id)).toEqual(NAV_SECTIONS.map((section) => section.id));
  });

  it("sends staff home to the dashboard and customers to the assistant", () => {
    expect(homeFor("admin")).toBe(DASHBOARD_PATH);
    expect(homeFor("manager")).toBe(DASHBOARD_PATH);
    expect(homeFor("user")).toBe("/knowledge");
  });

  it("gives every account its account menu", () => {
    expect(ACCOUNT_LINKS.map((link) => link.href)).toEqual(["/account/profile", "/account/change-password"]);
  });
});

describe("activeHref", () => {
  const hrefs = allHrefs();

  it("marks the longest match only", () => {
    expect(activeHref("/incidents/new", hrefs)).toBe("/incidents/new");
    expect(activeHref("/incidents/analysis", hrefs)).toBe("/incidents/analysis");
    expect(activeHref("/incidents/123", hrefs)).toBe("/incidents");
    expect(activeHref("/backoffice/inventory/orders/inbound", hrefs)).toBe("/backoffice/inventory/orders/inbound");
  });

  it("matches the dashboard exactly", () => {
    expect(activeHref("/", hrefs)).toBe("/");
    expect(activeHref("/nowhere", hrefs)).toBeNull();
  });
});
