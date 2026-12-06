import type { SVGProps } from "react";

/*
 * TrackFlow's authored icon set (DESIGN.md: "Icons"). One 20-unit grid, one
 * 1.75 stroke with round ends, drawn in `currentColor`, so an icon always
 * takes the colour of the text beside it. Icons are decorative: the words next
 * to them carry the meaning, which is why every icon is `aria-hidden`.
 *
 * The same file lives in uis/backoffice/components/common/Icon.tsx: keep the two
 * in sync.
 */
const PATHS = {
  check: <path d="M4.5 10.5l3.6 3.6 7.4-8.2" />,
  cross: <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />,
  "arrow-right": <path d="M4 10h11.5M11 5.5l4.5 4.5-4.5 4.5" />,
  "arrow-left": <path d="M16 10H4.5M9 5.5L4.5 10 9 14.5" />,
  "chevron-down": <path d="M5.5 8l4.5 4.5L14.5 8" />,
  "chevron-right": <path d="M8 5.5l4.5 4.5L8 14.5" />,
  alert: (
    <>
      <path d="M10 3.4l7 12.4H3z" />
      <path d="M10 8.2v3.4" />
      <circle cx="10" cy="13.9" r="0.4" fill="currentColor" />
    </>
  ),
  exclaim: (
    <>
      <path d="M10 4.5v7" />
      <circle cx="10" cy="15" r="0.5" fill="currentColor" />
    </>
  ),
  info: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 9.2v4.6" />
      <circle cx="10" cy="6.6" r="0.4" fill="currentColor" />
    </>
  ),
  menu: <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />,
  plus: <path d="M10 4.5v11M4.5 10h11" />,
  upload: <path d="M10 12.5V3.8M6.2 7.4L10 3.6l3.8 3.8M3.8 12.8v3.4h12.4v-3.4" />,
  download: <path d="M10 3.6v8.8M6.2 8.6l3.8 3.8 3.8-3.8M3.8 12.8v3.4h12.4v-3.4" />,
  refresh: <path d="M15.6 8.2A5.9 5.9 0 0 0 4.7 7M4.4 11.8a5.9 5.9 0 0 0 10.9 1.2M15.8 3.8v4.6h-4.6M4.2 16.2v-4.6h4.6" />,
  parcel: <path d="M10 2.8l6.6 3.4v7.6L10 17.2l-6.6-3.4V6.2zM3.4 6.2L10 9.6l6.6-3.4M10 9.6v7.6M6.7 4.5l6.6 3.4" />,
  clock: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4.2l2.8 1.8" />
    </>
  ),
  external: <path d="M8.5 4.5h-4v11h11v-4M11.5 4.5h4v4M15.5 4.5L9 11" />,
  search: (
    <>
      <circle cx="8.8" cy="8.8" r="5" />
      <path d="M12.6 12.6l3.9 3.9" />
    </>
  ),
  send: <path d="M3.6 10L16.4 4l-4.2 12.4-2.6-5.2zM9.6 11.2L16.4 4" />,
  user: (
    <>
      <circle cx="10" cy="7" r="3.2" />
      <path d="M3.8 16.6c.8-3 3.3-4.6 6.2-4.6s5.4 1.6 6.2 4.6" />
    </>
  ),
  route: (
    <>
      <circle cx="4.8" cy="14.8" r="1.8" />
      <circle cx="15.2" cy="5.2" r="1.8" />
      <path d="M6.6 14.8h5.2a2.6 2.6 0 0 0 0-5.2H8.2a2.6 2.6 0 0 1 0-5.2h5.2" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  name: IconName;
};

export function Icon({ name, className = "h-4 w-4", ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
