import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { FilmLayers, JourneyDefs, StationFrame } from "./JourneyWorld";
import { ParcelJourney } from "./ParcelJourney";
import { ACTIONS, BAND_WEIGHTS, FINALE, INTRO, SERVICES, SERVICES_HEADING, type BoardRow } from "./stations";
import styles from "./journey.module.css";

/*
 * Where each band's anchor lands in the film: the point where the parcel
 * rests at that station (see `holds` in ParcelJourney).
 */
function bandStyle(index: number): CSSProperties {
  const w = BAND_WEIGHTS[index];
  const room = `(${w} * var(--stage-h) - var(--board-h))`;
  const hold = index === 0 ? "0px" : index === BAND_WEIGHTS.length - 1 ? `calc(${room} * 0.55)` : `calc(${room} / 2)`;
  return { "--w": w, "--hold": hold } as CSSProperties;
}

function Tiles({ text }: { text: string }) {
  return (
    <span className={styles.tiles} aria-hidden="true">
      {Array.from(text).map((ch, i) =>
        ch === " " ? (
          <span key={i} className={styles.blank} />
        ) : (
          <span key={i} className={`flap ${styles.tile}`} style={{ "--i": i } as CSSProperties}>
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

function TileRows({ rows }: { rows: BoardRow[] }) {
  return (
    <div className={styles.rows} aria-hidden="true">
      {rows.map((row) => (
        <div key={row.tiles} className={styles.row}>
          <Tiles text={row.tiles} />
          <span className={styles.rowLabel}>{row.label}</span>
        </div>
      ))}
    </div>
  );
}

function Actions() {
  return (
    <div className={styles.actions}>
      <Link href={ACTIONS.primary.href} className="btn-accent">
        {ACTIONS.primary.label}
      </Link>
      <Link href={ACTIONS.secondary.href} className={`btn ${styles.ghost}`}>
        {ACTIONS.secondary.label}
      </Link>
    </div>
  );
}

function Pin({ children }: { children: ReactNode }) {
  return (
    <div className={styles.pin} data-pin="">
      <div className={styles.pinInner}>{children}</div>
    </div>
  );
}

function Rail() {
  const stations = [INTRO.rail, ...SERVICES.map((s) => s.rail), FINALE.rail];
  const anchors = [INTRO.anchor, ...SERVICES.map((s) => s.anchor), FINALE.anchor];
  return (
    <nav aria-label="Parcel journey" className={styles.rail}>
      <ol>
        {stations.map((name, i) => (
          <li key={name}>
            <a
              href={`#${anchors[i]}`}
              className={styles.railLink}
              data-rail=""
              data-state={i === 0 ? "current" : "next"}
              aria-current={i === 0 ? "step" : undefined}
            >
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.railLabel}>{name}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * The home page's hero: a parcel's journey from a Monterrey shelf to the
 * doorstep and back, told as a departures board over a drawn world. Scroll
 * moves the camera; every station's copy is ordinary HTML in reading order.
 */
export function Journey() {
  return (
    <ParcelJourney>
      <JourneyDefs />

      <div className={styles.stage} data-stage="">
        <div className={styles.board} data-board="" />
        <div className={styles.world} data-world="">
          <FilmLayers />
          <Rail />
        </div>
      </div>

      <section
        id={INTRO.anchor}
        className={`${styles.band} ${styles.bandFirst}`}
        style={bandStyle(0)}
        data-band=""
        aria-labelledby="journey-intro-title"
      >
        <Pin>
          <div className={styles.copy}>
            <h1 id="journey-intro-title" className={styles.headline}>
              {INTRO.heading[0]} <span>{INTRO.heading[1]}</span>
            </h1>
            <p className={styles.lede}>{INTRO.body}</p>
            <Actions />
          </div>
          <aside aria-label="Operations overview" className={styles.panel}>
            <dl className={styles.rows}>
              {INTRO.metrics.map((metric) => (
                <div key={metric.label} className={styles.row}>
                  <dt className={styles.rowLabel}>{metric.label}</dt>
                  <dd>
                    <Tiles text={metric.value} />
                    <span className="sr-only">{metric.value}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        </Pin>
        <StationFrame station={0} />
      </section>

      <section id="services" className={styles.services} style={bandStyle(1)} aria-labelledby="services-title">
        {/* The section's heading, read before its stations; each station's board carries its own title. */}
        <h2 id="services-title" className="sr-only">
          {SERVICES_HEADING}
        </h2>
        {SERVICES.map((service, k) => {
          const index = k + 1;
          return (
            <div key={service.anchor} id={service.anchor} className={styles.band} style={bandStyle(index)} data-band="">
              <Pin>
                <div className={styles.copy}>
                  <h3 className={styles.title}>{service.title}</h3>
                  <p className={styles.lede}>{service.description}</p>
                </div>
                <div className={`${styles.panel} ${styles.figure}`}>
                  {service.fact ? (
                    <dl>
                      <dt className={styles.term}>{service.fact.term}</dt>
                      <dd>
                        <span className="sr-only">{service.fact.detail}</span>
                        <TileRows rows={service.fact.rows} />
                      </dd>
                    </dl>
                  ) : null}
                  {service.tilesOnly ? <TileRows rows={service.tilesOnly} /> : null}
                </div>
              </Pin>
              <StationFrame station={index} />
            </div>
          );
        })}
      </section>

      <section
        id={FINALE.anchor}
        className={styles.band}
        style={bandStyle(5)}
        data-band=""
        aria-labelledby="journey-finale-title"
      >
        <Pin>
          <div className={styles.copy}>
            <h2 id="journey-finale-title" className={styles.title}>
              {FINALE.heading}
            </h2>
            <p className={styles.lede}>{FINALE.body}</p>
            <Actions />
          </div>
          <div className={styles.panel}>
            <p className={styles.motto}>{FINALE.motto}</p>
          </div>
        </Pin>
        <StationFrame station={5} />
      </section>
      <div className={styles.tail} aria-hidden="true" />
    </ParcelJourney>
  );
}
