import { CUSTOMER_HOME, canOpen, isStaff, visibleLinks } from "@/lib/access";

// OWASP Top 10 audit, SEC-07: the backoffice shows a customer account only its own account
// and the support assistant. The API refuses the rest on its own (SEC-01, SEC-02).

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/reporting", label: "Weekly report" },
  { href: "/knowledge", label: "Support assistant" },
  { href: "/rfp", label: "RFP intake" },
  { href: "/incidents", label: "Incidents" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/backoffice/inventory/products", label: "Products" },
  { href: "/account/profile", label: "Profile" },
];

describe("isStaff", () => {
  it("is true for admin and manager only", () => {
    expect(isStaff("admin")).toBe(true);
    expect(isStaff("manager")).toBe(true);
    expect(isStaff("user")).toBe(false);
    expect(isStaff(null)).toBe(false);
    expect(isStaff(undefined)).toBe(false);
  });
});

describe("canOpen", () => {
  it.each([
    "/",
    "/reporting",
    "/rfp",
    "/rfp/123",
    "/incidents",
    "/incidents/new",
    "/suppliers",
    "/operations",
    "/backoffice/inventory/products",
  ])("refuses a customer %s", (path) => {
    expect(canOpen("user", path)).toBe(false);
  });

  it.each(["/knowledge", "/account/profile", "/account/change-password"])(
    "lets a customer open %s",
    (path) => {
      expect(canOpen("user", path)).toBe(true);
    },
  );

  it("does not let a look-alike path through", () => {
    expect(canOpen("user", "/knowledge-admin")).toBe(false);
    expect(canOpen("user", "/accounts")).toBe(false);
  });

  it("lets staff open everything", () => {
    for (const { href } of LINKS) {
      expect(canOpen("manager", href)).toBe(true);
      expect(canOpen("admin", href)).toBe(true);
    }
  });

  it("sends a refused customer to a page it can open", () => {
    expect(canOpen("user", CUSTOMER_HOME)).toBe(true);
  });
});

describe("visibleLinks", () => {
  it("shows a customer only the support assistant and the profile", () => {
    expect(visibleLinks(LINKS, "user").map((link) => link.label)).toEqual([
      "Support assistant",
      "Profile",
    ]);
  });

  it("shows staff every link", () => {
    expect(visibleLinks(LINKS, "manager")).toHaveLength(LINKS.length);
  });

  it("shows every link on the sign-in screens, where no role is known", () => {
    expect(visibleLinks(LINKS, undefined)).toHaveLength(LINKS.length);
  });
});
