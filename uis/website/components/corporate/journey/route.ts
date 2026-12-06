/*
 * The parcel's route through the drawn world, and the camera that follows it.
 *
 * Everything here is plain numbers so the server (static frames) and the
 * browser (the scrolling film) place the parcel and the camera identically.
 *
 * Coordinates: the world is drawn in an oblique projection (see world.ts).
 * x runs along the route, y is screen-down; the route line sits on the
 * platform slab at y = -24. One world unit is one CSS pixel at scale 1.
 */

export type Point = readonly [number, number];

/** Vertical extent of the drawn world, in world units. */
export const WORLD_TOP = -350;
export const WORLD_BOTTOM = 100;
export const WORLD_HEIGHT = WORLD_BOTTOM - WORLD_TOP;
export const WORLD_LEFT = -620;
export const WORLD_RIGHT = 7820;

/**
 * Width of world shown by one frame at hold, before the frame's aspect ratio
 * crops it (`slice`): about the full width on a desktop, a third on a phone.
 */
export const FRAME_WIDTH = 1900;

/** The camera centres this far ahead of the parcel, so the scene it is entering stays in view. */
export const CAMERA_LEAD = 120;

/** Parallax factors: the far hills drift slower than the platform, the near posts faster. */
export const PARALLAX_BG = 0.55;
export const PARALLAX_FG = 1.25;

/** Horizontal extent of each film layer, in its own coordinates. */
export const LAYER_BOUNDS = {
  bg: [-620, 4800],
  main: [-620, 7820],
  fg: [-620, 9900],
} as const;

/** The parcel's own box in world units, relative to the point that rides the route. */
export const PARCEL_VIEWBOX = { x: -26, y: -56, w: 72, h: 60 } as const;

const LINE_Y = -24;

/* Oblique projection of a point on the platform slab (Z = 12) at depth `depth`. */
function ground(x: number, depth: number): Point {
  return [x + depth * 0.5, -12 - depth * 0.3];
}

function cubic(p0: Point, c1: Point, c2: Point, p1: Point, steps: number): Point[] {
  const out: Point[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const m = 1 - t;
    out.push([
      m * m * m * p0[0] + 3 * m * m * t * c1[0] + 3 * m * t * t * c2[0] + t * t * t * p1[0],
      m * m * m * p0[1] + 3 * m * m * t * c1[1] + 3 * m * t * t * c2[1] + t * t * t * p1[1],
    ]);
  }
  return out;
}

/* The returns loop: a circle on the platform, ridden counter-clockwise from its front point. */
const LOOP = { x: 5500, depth: 140, r: 100 };

function loopPoint(theta: number): Point {
  return ground(LOOP.x + LOOP.r * Math.cos(theta), LOOP.depth + LOOP.r * Math.sin(theta));
}

const stationPoints: Point[] = [];
const points: Point[] = [];

function push(...next: Point[]) {
  for (const p of next) points.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
}

function station(p: Point) {
  push(p);
  stationPoints.push(points[points.length - 1]);
}

// 0. On the Monterrey shelf, then along it and down the gravity chute onto the line.
station([466, -125.6]);
push([630, -125.6]);
push(...cubic([630, -125.6], [700, -125.6], [700, LINE_Y], [800, LINE_Y], 14));
// 1. Past both warehouses.
station([1700, LINE_Y]);
// 2. The carrier hub.
station([3050, LINE_Y]);
// 3. Up the path to a doorstep and back down to the line.
push([4080, LINE_Y]);
push(ground(4140, 130));
station(ground(4165, 130));
push(ground(4245, 40));
// 4. Round the returns loop; the parcel waits at its back, by the returns depot.
push(loopPoint(-Math.PI / 2));
for (let i = 1; i <= 48; i += 1) {
  const theta = -Math.PI / 2 + (i / 48) * Math.PI * 2;
  if (i === 24) station(loopPoint(theta));
  else push(loopPoint(theta));
}
// 5. Arrival, under the departures board, short of the buffer stop.
station([7000, LINE_Y]);
push([7210, LINE_Y]);

export const ROUTE_POINTS: readonly Point[] = points;

const lengths: number[] = [0];
for (let i = 1; i < points.length; i += 1) {
  const dx = points[i][0] - points[i - 1][0];
  const dy = points[i][1] - points[i - 1][1];
  lengths.push(lengths[i - 1] + Math.hypot(dx, dy));
}

export const ROUTE_LENGTH = lengths[lengths.length - 1];

/** Route length at which the parcel waits at each station. */
export const STATION_LENGTHS: readonly number[] = stationPoints.map((p) => lengths[points.indexOf(p)]);

/** The parcel's resting point at each station. */
export const STATION_POINTS: readonly Point[] = stationPoints;

/** Camera centre (world x) at each station's hold. */
export const STATION_CAMERA: readonly number[] = stationPoints.map((p) => p[0] + CAMERA_LEAD);

export const ROUTE_PATH = `M${points.map((p) => `${p[0]} ${p[1]}`).join("L")}`;

/** The point `length` units along the route. */
export function pointAt(length: number): Point {
  if (length <= 0) return points[0];
  if (length >= ROUTE_LENGTH) return points[points.length - 1];
  let lo = 0;
  let hi = lengths.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lengths[mid] <= length) lo = mid;
    else hi = mid;
  }
  const t = (length - lengths[lo]) / (lengths[hi] - lengths[lo] || 1);
  return [points[lo][0] + (points[hi][0] - points[lo][0]) * t, points[lo][1] + (points[hi][1] - points[lo][1]) * t];
}

/**
 * Journey position `u` (0 = first station, 5 = last, fractions in between) to
 * route length and camera centre. `u` arrives already eased (see
 * ParcelJourney), so both are linear in it.
 */
export function journeyAt(u: number): { length: number; camera: number } {
  const last = STATION_LENGTHS.length - 1;
  const clamped = Math.min(last, Math.max(0, u));
  const i = Math.min(last - 1, Math.floor(clamped));
  const t = clamped - i;
  return {
    length: STATION_LENGTHS[i] + (STATION_LENGTHS[i + 1] - STATION_LENGTHS[i]) * t,
    camera: STATION_CAMERA[i] + (STATION_CAMERA[i + 1] - STATION_CAMERA[i]) * t,
  };
}
