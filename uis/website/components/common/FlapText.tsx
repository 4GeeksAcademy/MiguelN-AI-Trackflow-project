/**
 * Text set on split-flap tiles, one tile per character, the way the home
 * page's departures board shows its figures. The tiles are decorative; the
 * same text is read once, as plain text, by assistive technology.
 */
export function FlapText({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`inline-flex ${className}`.trim()}>
      <span className="inline-flex gap-[3px]" aria-hidden="true">
        {Array.from(text).map((ch, i) =>
          ch === " " ? (
            <span key={i} className="w-[0.42em]" />
          ) : (
            <span key={i} className="flap min-w-[0.78em] px-[0.06em]">
              {ch}
            </span>
          ),
        )}
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
