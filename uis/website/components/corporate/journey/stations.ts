/*
 * What the board says at each station of the parcel's journey. The copy is
 * the corporate page's own (brief facts only, nothing invented); the station
 * order follows a parcel's life: shelf, warehouses, carriers, doorstep,
 * returns, arrival.
 */

export type BoardRow = {
  /** Characters shown on the split-flap tiles; decorative, the row's text carries the meaning. */
  tiles: string;
  label: string;
};

export type Service = {
  /** Anchor of the station's band, also the rail link's target. */
  anchor: string;
  rail: string;
  title: string;
  description: string;
  /** The board's definition row for this station, when the brief has a figure for it. */
  fact?: { term: string; detail: string; rows: BoardRow[] };
  /** Decorative rows for a station without a figure. */
  tilesOnly?: BoardRow[];
};

export const INTRO = {
  anchor: "home",
  rail: "Start",
  heading: ["Building the operating system", "for logistics in Mexico and Spain"],
  body: "Founded in 2009, TrackFlow runs warehousing and last-mile delivery from Monterrey and Zaragoza. Today, TrackFlow Tech is unifying fragmented systems so operations can scale with real-time visibility, automation, and smarter decisions.",
  metrics: [
    { label: "Countries in operation", value: "2" },
    { label: "People across teams", value: "130" },
    { label: "Annual revenue baseline", value: "EUR 9M" },
  ],
} as const;

export const SERVICES_HEADING = "Core systems prioritized by TrackFlow Tech";

export const SERVICES: Service[] = [
  {
    anchor: "journey-warehouses",
    rail: "Warehouses",
    title: "Unified Inventory API",
    description: "Real-time stock visibility for any SKU across both warehouses and automated low-stock alerts.",
    fact: {
      term: "Warehouses",
      detail: "Monterrey + Zaragoza",
      rows: [
        { tiles: "MTY", label: "Monterrey" },
        { tiles: "ZAZ", label: "Zaragoza" },
      ],
    },
  },
  {
    anchor: "journey-carriers",
    rail: "Carrier hub",
    title: "Carrier Intelligence",
    description:
      "Smart carrier selection and unified tracking based on destination, weight, urgency, and performance.",
    fact: { term: "Carrier network", detail: "8 integrated partners", rows: [{ tiles: "8", label: "integrated partners" }] },
  },
  {
    anchor: "journey-last-mile",
    rail: "Last mile",
    title: "Bilingual CX Automation",
    description:
      "Spanish and English first-line support for tracking and returns, backed by ticketing and sentiment insights.",
    tilesOnly: [{ tiles: "ES EN", label: "Spanish and English" }],
  },
  {
    anchor: "journey-returns",
    rail: "Returns",
    title: "Reverse Logistics Automation",
    description:
      "Rule-based return approvals, automated collections, and AI-assisted product condition classification.",
    fact: { term: "Returns volume", detail: "18%-25% of orders", rows: [{ tiles: "18%-25%", label: "of orders" }] },
  },
];

export const FINALE = {
  anchor: "journey-arrival",
  rail: "Arrival",
  heading: "Where complexity lives",
  body: "Two warehouses, eight carriers, and high returns volume currently depend on manual processes. Modernization focuses on unification, observability, and automation.",
  motto: "Faster routes, smarter deliveries",
} as const;

export const ACTIONS = {
  primary: { href: "#contact", label: "See transformation goals" },
  secondary: { href: "/candidates", label: "Visit candidate tracker" },
} as const;

/** Scroll length of each band, in stage heights: the first and last hold, the four services travel. */
export const BAND_WEIGHTS = [1, 1.35, 1.35, 1.35, 1.35, 1.2] as const;
