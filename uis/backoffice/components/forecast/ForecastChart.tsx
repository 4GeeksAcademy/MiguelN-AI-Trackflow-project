"use client";

import { type KeyboardEvent, useState } from "react";
import { type ForecastMonth, formatEur, formatEurMillions, formatMonth } from "@/lib/forecast";

/*
 * Form: change over time for two series that share one unit (EUR), so one line chart on
 * one axis. The forecast carries its 80% band as a shaded area in its own hue; the actual
 * revenue is the second series. Colours are the validated `--chart-forecast` /
 * `--chart-actual` pair (see app/globals.css). Identity never rides on colour alone: a
 * legend names both, the line ends are labelled directly, and the actual line has markers.
 * Hovering (or arrow keys on the focused chart) moves a crosshair with a tooltip; the
 * table view below holds every value.
 */

const WIDTH = 760;
const HEIGHT = 320;
const PAD = { top: 16, right: 92, bottom: 36, left: 64 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

function niceDomain(values: number[]): [number, number, number] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const rawStep = (max - min) / 4 || max || 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep) ?? rawStep;
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step, step];
}

export function ForecastChart({ months }: { months: ForecastMonth[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const values = months.flatMap((m) => [m.lower_eur, m.upper_eur, m.forecast_eur, ...(m.actual_eur ? [m.actual_eur] : [])]);
  const [low, high, step] = niceDomain(values);
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(value);

  const x = (index: number) => PAD.left + (months.length === 1 ? PLOT_W / 2 : (index / (months.length - 1)) * PLOT_W);
  const y = (value: number) => PAD.top + PLOT_H - ((value - low) / (high - low || 1)) * PLOT_H;
  const path = (points: [number, number][]) =>
    points.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");

  const forecastPath = path(months.map((m, i) => [x(i), y(m.forecast_eur)]));
  const actualPoints = months
    .map((m, i) => (m.actual_eur === null ? null : ([x(i), y(m.actual_eur)] as [number, number])))
    .filter((point): point is [number, number] => point !== null);
  const actualPath = path(actualPoints);
  const bandPath = `${path(months.map((m, i) => [x(i), y(m.upper_eur)]))} ${months
    .map((m, i) => [x(months.length - 1 - i), y(months[months.length - 1 - i].lower_eur)])
    .map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`)
    .join(" ")} Z`;

  const last = months.length - 1;
  const lastActual = [...months].reverse().find((m) => m.actual_eur !== null);
  const slot = PLOT_W / Math.max(months.length - 1, 1);
  const hovered = hover === null ? null : months[hover];
  // The tooltip sits beside the crosshair, on whichever side has room.
  const crosshairPct = hover === null ? 0 : (x(hover) / WIDTH) * 100;
  const tooltipLeft =
    hover !== null && hover > months.length / 2 ? `calc(${crosshairPct}% - 15rem)` : `calc(${crosshairPct}% + 1rem)`;

  function onKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      setHover((current) => Math.min(last, Math.max(0, (current ?? (delta > 0 ? -1 : last + 1)) + delta)));
    } else if (event.key === "Escape") {
      setHover(null);
    }
  }

  return (
    <figure className="relative">
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-600" aria-hidden="true">
        <span className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-5 rounded bg-[color:var(--chart-forecast)]" />
          Forecast
          <span className="inline-block h-3 w-5 rounded-sm bg-[color:var(--chart-forecast)]/15" />
          80% band
        </span>
        <span className="flex items-center gap-2">
          <span className="relative inline-block h-0.5 w-5 rounded bg-[color:var(--chart-actual)]">
            <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[color:var(--chart-actual)]" />
          </span>
          Actual revenue
        </span>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand-primary)]"
        role="img"
        aria-label={`Monthly revenue forecast against actual revenue, ${formatMonth(months[0].month)} to ${formatMonth(months[last].month)}. Use the left and right arrow keys to read each month; the table below lists every value.`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={PAD.left + PLOT_W} y1={y(tick)} y2={y(tick)} stroke="currentColor" className="text-slate-200" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">
              {formatEurMillions(tick)}
            </text>
          </g>
        ))}
        {months.map((m, i) =>
          i % 3 === 0 ? (
            <text key={m.month} x={x(i)} y={HEIGHT - 12} textAnchor="middle" className="fill-slate-500 text-[11px]">
              {formatMonth(m.month)}
            </text>
          ) : null,
        )}

        <path d={bandPath} fill="var(--chart-forecast)" fillOpacity={0.14} stroke="none" />
        <path d={forecastPath} fill="none" stroke="var(--chart-forecast)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <path d={actualPath} fill="none" stroke="var(--chart-actual)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {actualPoints.map(([px, py], i) => (
          <circle key={i} cx={px} cy={py} r={3} fill="var(--chart-actual)" stroke="var(--surface)" strokeWidth={1.5} />
        ))}

        {/* Direct labels at the line ends, in text ink beside the coloured mark. */}
        <text x={x(last) + 8} y={y(months[last].forecast_eur)} dy="0.32em" className="fill-[color:var(--foreground)] text-[11px] font-semibold">
          Forecast
        </text>
        {lastActual?.actual_eur != null ? (
          <text
            x={x(months.indexOf(lastActual)) + 8}
            y={y(lastActual.actual_eur)}
            dy={lastActual.actual_eur > months[last].forecast_eur ? "-0.6em" : "1.2em"}
            className="fill-[color:var(--foreground)] text-[11px] font-semibold"
          >
            Actual
          </text>
        ) : null}

        {hovered && hover !== null ? (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + PLOT_H} stroke="currentColor" className="text-slate-400" strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(hovered.forecast_eur)} r={4.5} fill="var(--chart-forecast)" stroke="var(--surface)" strokeWidth={2} />
            {hovered.actual_eur !== null ? (
              <circle cx={x(hover)} cy={y(hovered.actual_eur)} r={4.5} fill="var(--chart-actual)" stroke="var(--surface)" strokeWidth={2} />
            ) : null}
          </g>
        ) : null}

        {/* Hit targets: one full-height slot per month, wider than any mark. */}
        {months.map((m, i) => (
          <rect
            key={m.month}
            x={x(i) - slot / 2}
            y={PAD.top}
            width={slot}
            height={PLOT_H}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseMove={() => setHover(i)}
          />
        ))}
      </svg>

      {hovered ? (
        <div
          role="status"
          className="pointer-events-none absolute top-10 z-10 w-56 rounded-xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-3 text-xs shadow-lg"
          style={{ left: tooltipLeft }}
        >
          <p className="font-semibold text-[color:var(--foreground)]">{formatMonth(hovered.month)}</p>
          <dl className="mt-1 space-y-0.5 text-slate-600">
            <div className="flex justify-between gap-3">
              <dt>Forecast</dt>
              <dd className="font-semibold tabular-nums text-[color:var(--foreground)]">{formatEur(hovered.forecast_eur)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>80% band</dt>
              <dd className="tabular-nums">
                {formatEurMillions(hovered.lower_eur)}–{formatEurMillions(hovered.upper_eur)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Actual</dt>
              <dd className="font-semibold tabular-nums text-[color:var(--foreground)]">
                {hovered.actual_eur === null ? "not yet" : formatEur(hovered.actual_eur)}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}
    </figure>
  );
}
