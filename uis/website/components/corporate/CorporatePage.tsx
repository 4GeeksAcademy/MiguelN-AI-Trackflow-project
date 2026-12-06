import Image from "next/image";
import Link from "next/link";
import { Journey } from "@/components/corporate/journey/Journey";

type Benefit = {
  /** What the outcome improves; shown as the row's status tile. */
  tile: string;
  title: string;
  description: string;
};

const benefits: Benefit[] = [
  {
    tile: "Speed",
    title: "Real-time decision making",
    description: "Leadership and operations teams move from weekly manual reports to live KPI visibility.",
  },
  {
    tile: "Reliability",
    title: "Fewer manual bottlenecks",
    description: "Automation in returns, tracking, and customer support reduces repetitive tasks and errors.",
  },
  {
    tile: "Scalability",
    title: "Scalable two-country operations",
    description: "A shared data pipeline and observability layer enable consistent execution in Mexico and Spain.",
  },
];

const companyFacts: { term: string; detail: string; tiles?: string }[] = [
  { term: "Founded", detail: "2009" },
  { term: "Headquarters", detail: "Monterrey, Mexico", tiles: "MTY" },
  { term: "Tech Office", detail: "Zaragoza, Spain", tiles: "ZAZ" },
  { term: "Current footprint", detail: "Warehousing + last-mile in two countries" },
];

const shell = "mx-auto w-full max-w-[90rem] px-5 sm:px-8 md:px-10";

/** The outcomes as a timetable: a status tile on each row's line, ruled like the board. */
function BenefitsSection() {
  return (
    <section id="benefits" className="scroll-mt-[var(--nav-h)]">
      <div className={`${shell} grid gap-10 py-16 md:grid-cols-12 md:py-24`}>
        <div className="md:col-span-5">
          <h2 className="font-display text-[clamp(2rem,3.6vw,3.25rem)] text-[color:var(--ink)]">
            Outcomes expected from modernization
          </h2>
          <p className="mt-5 max-w-[34rem] text-[1.0625rem] text-[color:var(--ink-muted)]">
            TrackFlow already has strong clients and operations. The gap is infrastructure. These outcomes reduce
            manual work, improve reliability, and support growth across both countries.
          </p>
        </div>
        <ul className="divide-y divide-[color:var(--hairline-strong)] border-y-2 border-[color:var(--ink)] md:col-span-7">
          {benefits.map((benefit) => (
            <li key={benefit.title} className="flex items-baseline gap-4 py-6 sm:gap-8">
              <span className="flap w-[6.75rem] shrink-0 text-[0.9375rem] sm:w-32">{benefit.tile}</span>
              <div className="min-w-0">
                <h3 className="font-display text-[1.625rem] text-[color:var(--ink)]">{benefit.title}</h3>
                <p className="mt-2 max-w-[40rem] text-[color:var(--ink-muted)]">{benefit.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The call to act, on the board's own blue: the company's rows, then the callback form. */
function ContactSection() {
  return (
    <section id="contact" className="scroll-mt-[var(--nav-h)] bg-[color:var(--board)] text-white [--focus-ring:#ffffff]">
      <div className={`${shell} grid gap-12 py-16 md:grid-cols-12 md:py-24`}>
        <div className="md:col-span-6">
          <h2 className="font-display text-[clamp(2rem,3.6vw,3.25rem)]">
            TrackFlow is building the next stage of logistics
          </h2>
          <p className="mt-5 max-w-[34rem] text-[1.0625rem]">
            From warehouse floors to executive dashboards, the mission is clear: unify systems, automate
            intelligently, and operate with real-time confidence.
          </p>

          <dl className="mt-8 divide-y divide-white/25 border-y border-white/50">
            {companyFacts.map((fact) => (
              <div
                key={fact.term}
                className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-x-4 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)]"
              >
                <dt className="text-sm">{fact.term}</dt>
                <dd className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-semibold">
                  {fact.tiles ? (
                    <span className="flap px-1.5 text-sm" aria-hidden="true">
                      {fact.tiles}
                    </span>
                  ) : null}
                  {fact.detail}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-10">
            <h3 className="font-display text-[1.625rem]">Need to reach TrackFlow?</h3>
            <p className="mt-2 max-w-[34rem]">
              Contact our team directly and we will get back with the right department for your request.
            </p>
            <dl className="mt-4 grid gap-1.5">
              <div className="flex flex-wrap gap-x-2">
                <dt>Phone:</dt>
                <dd className="tabular font-semibold">+52 81 5555 0146</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt>Email:</dt>
                <dd className="font-semibold">hello@trackflowlogistics.com</dd>
              </div>
            </dl>
          </div>
        </div>

        <form
          className="panel self-start p-6 text-[color:var(--ink)] [--focus-ring:var(--brand-primary)] sm:p-8 md:col-span-6 lg:col-span-5 lg:col-start-8"
          action="#"
          method="post"
          aria-label="Contact callback form"
        >
          <h3 className="font-display text-[1.75rem] text-[color:var(--ink)]">Share your details</h3>

          <div className="mt-6 grid gap-4">
            <label className="grid gap-1.5 text-sm font-semibold text-[color:var(--ink)]" htmlFor="lead-name">
              Name
              <input
                id="lead-name"
                name="name"
                type="text"
                required
                className="field w-full font-normal"
                placeholder="Your full name"
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-[color:var(--ink)]" htmlFor="lead-email">
              Email
              <input
                id="lead-email"
                name="email"
                type="email"
                required
                className="field w-full font-normal"
                placeholder="you@company.com"
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-[color:var(--ink)]" htmlFor="lead-phone">
              Phone number
              <input
                id="lead-phone"
                name="phone"
                type="tel"
                required
                className="field w-full font-normal"
                placeholder="+52 81 5555 0146"
              />
            </label>
          </div>

          <button type="submit" className="btn-accent mt-6 min-h-12 w-full text-[0.9375rem] sm:w-auto sm:px-6">
            Contact me back
          </button>
        </form>
      </div>
    </section>
  );
}

function CorporateFooter() {
  return (
    <footer className="bg-[color:var(--board-deep)] text-white [--focus-ring:#ffffff]">
      <div className={`${shell} grid gap-10 py-14 md:grid-cols-12`}>
        <div className="md:col-span-5">
          <div className="flex items-center gap-3">
            <Image
              src="/trackflow-logo.png"
              alt="TrackFlow logo symbol"
              width={40}
              height={40}
              className="h-10 w-10 rounded-[var(--radius-control)] bg-white object-cover"
            />
            <p className="font-display text-xl">TrackFlow Inc.</p>
          </div>
          <p className="mt-4 max-w-[30rem] text-sm text-[#dce6fb]">
            Last-mile delivery and warehouse management, now evolving through TrackFlow Tech across Mexico and Spain.
          </p>
        </div>
        <div className="md:col-span-3">
          <p className="font-semibold">Quick links</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="#services" className="text-[#dce6fb] underline-offset-4 hover:text-white hover:underline">
                Services
              </Link>
            </li>
            <li>
              <Link href="#benefits" className="text-[#dce6fb] underline-offset-4 hover:text-white hover:underline">
                Benefits
              </Link>
            </li>
            <li>
              <Link href="#contact" className="text-[#dce6fb] underline-offset-4 hover:text-white hover:underline">
                Contact
              </Link>
            </li>
          </ul>
        </div>
        <div className="md:col-span-4">
          <p className="font-semibold">Motto</p>
          <p className="font-display mt-3 text-[1.75rem]">&quot;Faster routes, smarter deliveries&quot;</p>
        </div>
      </div>
      <div className="border-t border-white/15 py-4 text-center text-xs text-[#dce6fb]">
        © 2026 TrackFlow Inc. All rights reserved.
      </div>
    </footer>
  );
}

export function CorporatePage() {
  return (
    <main>
      <Journey />
      <BenefitsSection />
      <ContactSection />
      <CorporateFooter />
    </main>
  );
}
