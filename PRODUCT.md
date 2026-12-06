# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Public site (`uis/website` `/`), clients first.** E-commerce brands deciding whether to hand their
  logistics (storage, pick and pack, carrier dispatch, tracking, returns) to TrackFlow in Mexico and
  Spain. The same page doubles as the capstone showcase for TrackFlow Tech's work, watched by the
  developer's employer and evaluators, so it must read as a real company site first.
- **Signed-in team on the public app** (`/candidates`, `/account`): TrackFlow team members tracking
  hiring candidates and managing their own account.
- **Backoffice (`uis/backoffice`): TrackFlow staff only.** Warehouse operations, carrier and last-mile
  coordinators, customer-experience agents, commercial and account managers, leadership, and admins.
  They work at a desk, often for long stretches, in light or dark mode (it follows the operating
  system). The code still lets a signed-in customer reach only the support assistant; that path is
  kept working but is not a design audience.

## Product Purpose

TrackFlow Inc. (founded 2009, Monterrey) is a last-mile delivery and warehouse management company
serving e-commerce brands in Mexico and Spain. It stores inventory, picks and packs orders, ships them
through a network of carriers, and handles returns. TrackFlow Tech, its internal technology unit, is
building the platform that lets a two-country operation run as one: shared inventory visibility,
carrier intelligence, automated returns, bilingual customer support, and live dashboards instead of
hand-assembled weekly reports. Success means fewer manual steps, faster decisions on current data, and
brands that renew because their logistics visibly run well.

## Positioning

One operator running two countries, two warehouses (Monterrey and Zaragoza) and eight carriers on one
data backbone, in Spanish and English. The mechanism is the unification itself: a parcel's whole life,
from shelf to doorstep and back as a return, visible and automated across both countries.

## Operating Context

Backoffice modules, as organised in `uis/backoffice/lib/navigation.ts`:
- **Operations:** products, orders, inbound and outbound orders, suppliers, operational alerts.
- **Incidents and support:** the incident list and filing form, helpdesk CSV analysis, and the support
  assistant (a live streaming chat with an AI agent).
- **Commercial:** RFP intake (PDF upload, department approvals, final proposal document) and the sales
  forecast.
- **Insights:** the weekly leadership report, the telemetry report, and agent insights (guardrails,
  memories, run traces).
- **Admin:** users and roles.

Live parts of the product: an operational alert banner, an RFP live indicator with toasts, polling
progress on long-running tasks, and a streaming chat.

## Capabilities and Constraints

- Two Next.js 16 / React 19 / Tailwind v4 apps with no UI, chart, icon or animation libraries; all
  charts are hand-built SVG or HTML.
- **Behaviour is frozen during visual work:** `lib/`, `services/`, `types/` and `hooks/` are not
  touched; visible copy produced by `lib/` is asserted word for word by Jest; `lib/navigation.ts` is
  tested for ids, order, labels and descriptions; `tests/frontend/backoffice/inventory.browser.cjs`
  pins inventory texts, accessible names and ids.
- Backoffice dark mode follows `prefers-color-scheme`; there is no toggle.
- The public home page has a Lighthouse baseline of 100 in every category (LCP 0.5 s desktop,
  1.5 s mobile, CLS 0) that must be held.
- No paid AI image or video generation is used for the site's visuals.
- `apps/website` (legacy static Flask site) is out of scope for design work.

## Brand Commitments

- Name **TrackFlow** (company: TrackFlow Inc.; tech unit: TrackFlow Tech).
- Logo: `uis/website/public/trackflow-logo.png` (source `workflows/TrackFlowLogo.png`).
- Colours, binding: **Flow Blue `#2563EB`** (main), **Soft Blue `#82A2E5`** (secondary),
  **Cream Orange `#FF9142`** (accent).
- Motto: **"Faster routes, smarter deliveries"**.
- Bilingual company (Spanish and English); the interfaces are currently written in English.

## Evidence on Hand

Facts from the company brief (`memory-bank/context.md`) that may be shown: founded 2009; operations in
Mexico and Spain; warehouses in Monterrey and Zaragoza; tech office in Zaragoza; about 130 people;
about EUR 9M annual revenue; 8 carriers (among them Estafeta, FedEx, DHL, MRW, SEUR); returns are
18–25% of volume; 15 CX agents; contact phone and email already on the site.

Absent, and never to be fabricated: client names or logos, testimonials, case studies, prices,
benchmarks, delivery-time or uptime claims. Illustrations stay illustrative.

## Product Principles

1. **Operations first.** Every screen serves a task a staff member does daily; clarity and state beat
   decoration.
2. **One network, two countries.** Mexico and Spain, Monterrey and Zaragoza, are always shown as one
   connected operation.
3. **Show the parcel's life.** Explain TrackFlow through the journey it manages (shelf, pick and pack,
   carrier, doorstep, return), using real facts.
4. **Never invent proof.** Only brief facts and live product data appear as evidence.
5. **Nothing breaks.** Visual change never changes a process, a label staff rely on, or an outcome.

## Accessibility & Inclusion

WCAG 2.2 AA text contrast in light and dark mode; full keyboard operation with visible focus;
`prefers-reduced-motion` respected; every form control labelled; status never conveyed by colour
alone. The accessibility fixes recorded in `AUDIT.md` must not regress.
