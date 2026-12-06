export type BarRow = {
  key: string;
  label: string;
  value: number;
  /** Written after the value ("40.0%"), never only drawn. */
  detail?: string;
};

/** Bars are read against the largest value in their own group, not the total. */
export function barWidth(value: number, groupMax: number): string {
  if (groupMax <= 0 || value <= 0) {
    return "0%";
  }
  // A non-zero count always shows a sliver, so "1" never looks like "0".
  return `${Math.max((value / groupMax) * 100, 2)}%`;
}

/**
 * A table with bars, as in the incident summary panel: one hue, the label and the value
 * always written out, the bar hidden from assistive tech because it restates the number.
 */
export function BarTable({ title, rows, unit }: { title: string; rows: BarRow[]; unit?: string }) {
  const groupMax = Math.max(0, ...rows.map((row) => row.value));

  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{title}</h3>
      <dl className="mt-3 space-y-2">
        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[minmax(7rem,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-1 py-0.5"
          >
            <dt className={`text-sm ${row.value > 0 ? "text-slate-700" : "text-slate-400"}`}>{row.label}</dt>
            <dd
              className={`text-sm font-semibold tabular-nums ${
                row.value > 0 ? "text-[color:var(--foreground)]" : "text-slate-400"
              }`}
            >
              {row.value.toLocaleString("en-US")}
              {unit ? (unit === "%" ? "%" : ` ${unit}`) : null}
              {row.detail ? <span className="ml-1.5 font-normal text-slate-500">{row.detail}</span> : null}
            </dd>
            <div aria-hidden="true" className="col-span-2 h-2 overflow-hidden rounded-full bg-[color:var(--brand-primary)]/10">
              <div
                className="h-full rounded-r-full bg-[color:var(--brand-primary)]"
                style={{ width: barWidth(row.value, groupMax) }}
              />
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}
