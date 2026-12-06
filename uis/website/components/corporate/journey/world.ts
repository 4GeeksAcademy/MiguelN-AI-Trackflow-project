import { CAMERA_LEAD, STATION_POINTS, WORLD_LEFT } from "./route";

/*
 * The drawn world the parcel travels through: a long platform with the
 * Monterrey and Zaragoza warehouses, the carrier hub with its eight bays, a
 * street of doorsteps, the returns loop and the departures board at the end
 * of the line. Server-only: it produces plain SVG shapes once, which the page
 * inlines as <defs> and every frame reuses with <use>.
 *
 * One illustration grammar: an oblique projection (depth recedes up and to
 * the right), flat fills, light from the upper left (tops lightest, fronts
 * mid, right sides darkest), no outlines. Flow Blue for signage and cabs,
 * white and pale blue-grey for buildings, Cream Orange only on the parcel.
 */

export type Shape =
  | { kind: "path"; d: string; fill: string }
  | { kind: "circle"; cx: number; cy: number; r: number; fill: string }
  | { kind: "text"; x: number; y: number; size: number; fill: string; text: string };

type Tone = { front: string; top: string; side: string };

const TONES = {
  white: { front: "#f4f7fc", top: "#ffffff", side: "#d3dced" },
  pale: { front: "#e1e8f4", top: "#eef2f9", side: "#c3cfe5" },
  blue: { front: "#2563eb", top: "#5b8df2", side: "#1a49b9" },
  deep: { front: "#0e2a6b", top: "#2a4a92", side: "#0a1e4f" },
  soft: { front: "#82a2e5", top: "#a9c0ef", side: "#6584c9" },
  ground: { front: "#cbd6e8", top: "#e3e9f4", side: "#bfcbe1" },
  parcel: { front: "#ff9142", top: "#ffb47f", side: "#de7429" },
} satisfies Record<string, Tone>;

const GLASS = "#a9c0ef";
const DOOR = "#c9d5ea";
const INK = "#0c1c3f";

const r1 = (n: number) => Math.round(n * 10) / 10;

/* Oblique projection: X along the route, Y depth (away from the viewer), Z height. */
function P(X: number, Y: number, Z: number): [number, number] {
  return [X + Y * 0.5, -Z - Y * 0.3];
}

function poly(points: [number, number][]): string {
  return `M${points.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L")}Z`;
}

class Canvas {
  readonly shapes: Shape[] = [];

  path(d: string, fill: string) {
    this.shapes.push({ kind: "path", d, fill });
  }

  /* A box from (X, Y, Z), w along the route, d deep, h tall: front, top, right side. */
  box(X: number, Y: number, Z: number, w: number, d: number, h: number, tone: Tone) {
    this.path(poly([P(X, Y, Z), P(X + w, Y, Z), P(X + w, Y, Z + h), P(X, Y, Z + h)]), tone.front);
    this.path(poly([P(X, Y, Z + h), P(X + w, Y, Z + h), P(X + w, Y + d, Z + h), P(X, Y + d, Z + h)]), tone.top);
    this.path(poly([P(X + w, Y, Z), P(X + w, Y + d, Z), P(X + w, Y + d, Z + h), P(X + w, Y, Z + h)]), tone.side);
  }

  /* A flat rectangle on a front-facing plane at depth Y. */
  face(X: number, Y: number, Z: number, w: number, h: number, fill: string) {
    this.path(poly([P(X, Y, Z), P(X + w, Y, Z), P(X + w, Y, Z + h), P(X, Y, Z + h)]), fill);
  }

  text(X: number, Y: number, Z: number, text: string, size: number, fill: string) {
    const [x, y] = P(X, Y, Z);
    this.shapes.push({ kind: "text", x: r1(x), y: r1(y), size, fill, text });
  }

  circle(X: number, Y: number, Z: number, r: number, fill: string) {
    const [x, y] = P(X, Y, Z);
    this.shapes.push({ kind: "circle", cx: r1(x), cy: r1(y), r, fill });
  }

  /* An enamel sign: a Flow Blue plate with a white code, on the front plane at depth Y. */
  sign(X: number, Y: number, Z: number, w: number, code: string) {
    this.face(X, Y - 0.5, Z, w, 34, TONES.blue.front);
    this.text(X + w / 2, Y - 0.5, Z + 9, code, 24, "#ffffff");
  }

  /* A gabled house: walls, the gable on the right, the front roof slope. */
  house(X: number, Y: number, w: number, d: number, h: number, rise: number, walls: Tone, roof: Tone) {
    const Z = 12;
    this.path(poly([P(X, Y, Z), P(X + w, Y, Z), P(X + w, Y, Z + h), P(X, Y, Z + h)]), walls.front);
    this.path(
      poly([P(X + w, Y, Z), P(X + w, Y + d, Z), P(X + w, Y + d, Z + h), P(X + w, Y + d / 2, Z + h + rise), P(X + w, Y, Z + h)]),
      walls.side,
    );
    const o = 7;
    this.path(
      poly([P(X - o, Y - 5, Z + h - 2), P(X + w + o, Y - 5, Z + h - 2), P(X + w + o, Y + d / 2, Z + h + rise), P(X - o, Y + d / 2, Z + h + rise)]),
      roof.top,
    );
    this.path(
      poly([P(X + w + o, Y - 5, Z + h - 2), P(X + w + o, Y + d / 2, Z + h + rise), P(X + w + o, Y + d / 2, Z + h + rise - 6), P(X + w + o, Y - 5, Z + h - 8)]),
      roof.side,
    );
  }
}

/* ---------------------------------------------------------------- the far hills */

function background(): Shape[] {
  const c = new Canvas();
  const H = -114; // the horizon: the platform's far edge
  // Cerro de la Silla, Monterrey's saddle-backed mountain, with a lower range behind it.
  c.path(`M-360 ${H}Q-60 -190 260 -214Q520 -232 760 -200Q1040 -170 1320 ${H}Z`, "#dde5f3");
  c.path(`M60 ${H}Q250 -170 420 -276Q470 -300 520 -276Q580 -246 640 -258Q700 -312 760 -322Q810 -318 860 -262Q960 -170 1120 ${H}Z`, "#cfdbef");
  // Long low ranges along the middle of the journey.
  c.path(`M1300 ${H}Q1700 -186 2150 -176Q2600 -168 2900 -200Q3150 -226 3500 ${H}Z`, "#dde5f3");
  c.path(`M2100 ${H}Q2350 -150 2650 -160Q2900 -170 3100 ${H}Z`, "#d4dff1");
  // The Ebro plain: flat-topped hills ahead of the arrival.
  c.path(`M3300 ${H}Q3420 -170 3600 -172L3900 -170Q4100 -168 4250 -150Q4380 -136 4500 ${H}Z`, "#d4dff1");
  return c.shapes;
}

/* ---------------------------------------------------------------- the platform and stations */

function rack(c: Canvas) {
  const X = 260;
  const W = 340;
  const Y = 66;
  const D = 42;
  const levels = [12, 100, 160];
  // Back uprights.
  c.box(X, Y + D - 6, 12, 7, 6, 180, TONES.deep);
  c.box(X + W - 7, Y + D - 6, 12, 7, 6, 180, TONES.deep);
  for (const z of levels) {
    c.box(X, Y, z, W, D, 4, TONES.pale);
    if (z === 12) {
      c.box(X + 24, Y + 6, 16, 70, 30, 46, TONES.white);
      c.box(X + 104, Y + 8, 16, 52, 26, 34, TONES.pale);
      c.box(X + 200, Y + 6, 16, 92, 30, 54, TONES.white);
    }
    if (z === 100) {
      c.box(X + 22, Y + 6, 104, 58, 30, 38, TONES.white);
      c.box(X + 90, Y + 8, 104, 44, 26, 26, TONES.pale);
    }
    if (z === 160) {
      c.box(X + 40, Y + 6, 164, 84, 30, 26, TONES.pale);
      c.box(X + 196, Y + 8, 164, 60, 26, 22, TONES.white);
    }
    // Front beam carrying the level.
    c.box(X, Y - 1, z - 3, W, 3, 7, TONES.blue);
  }
  // Front uprights.
  c.box(X, Y - 2, 12, 7, 6, 180, TONES.deep);
  c.box(X + W - 7, Y - 2, 12, 7, 6, 180, TONES.deep);
}

function monterrey(c: Canvas) {
  // Gatehouse at the yard entrance.
  c.box(-200, 160, 12, 96, 70, 64, TONES.pale);
  c.face(-186, 160, 34, 40, 22, GLASS);
  c.box(-210, 154, 76, 116, 82, 6, TONES.deep);
  // The Monterrey warehouse.
  c.box(120, 150, 12, 740, 180, 188, TONES.white);
  c.face(120, 150, 176, 740, 10, TONES.blue.front);
  for (const x of [150, 330, 700]) {
    c.face(x, 150, 12, 130, 112, DOOR);
    c.face(x, 150, 112, 130, 12, TONES.pale.side);
  }
  c.sign(660, 150, 128, 96, "MTY");
  c.box(600, 220, 200, 70, 44, 22, TONES.pale);
  c.box(700, 236, 200, 44, 34, 16, TONES.pale);
  rack(c);
}

function zaragoza(c: Canvas) {
  // Enclosed conveyor bridge: one stock, two warehouses.
  c.box(860, 214, 128, 490, 40, 30, TONES.pale);
  for (let x = 890; x < 1330; x += 60) c.face(x, 214, 136, 34, 12, GLASS);
  // The Zaragoza warehouse, with a sawtooth roof.
  const X = 1350;
  const W = 800;
  const Y = 150;
  const D = 180;
  const H = 160;
  c.box(X, Y, 12, W, D, H - 12, TONES.white);
  const teeth = 4;
  const tw = W / teeth;
  const rise = 46;
  for (let k = 0; k < teeth; k += 1) {
    const x0 = X + k * tw;
    const x1 = x0 + tw;
    c.path(poly([P(x0, Y, H), P(x1, Y, H + rise), P(x1, Y + D, H + rise), P(x0, Y + D, H)]), TONES.pale.top);
    c.path(poly([P(x1, Y, H), P(x1, Y + D, H), P(x1, Y + D, H + rise), P(x1, Y, H + rise)]), GLASS);
    c.path(poly([P(x0, Y, H), P(x1, Y, H + rise), P(x1, Y, H)]), TONES.white.front);
  }
  c.face(X, Y, H - 14, W, 10, TONES.blue.front);
  for (const x of [1420, 1600, 1980]) {
    c.face(x, Y, 12, 130, 100, DOOR);
    c.face(x, Y, 100, 130, 12, TONES.pale.side);
  }
  c.sign(1780, Y, 100, 96, "ZAZ");
}

function carrierHub(c: Canvas) {
  const X = 2400;
  const Y = 190;
  c.box(X, Y, 12, 1200, 140, 128, TONES.white);
  c.face(X, Y, 118, 1200, 12, TONES.blue.front);
  // Eight bays, one per integrated carrier, numbered as at a real dock.
  for (let k = 0; k < 8; k += 1) {
    const xc = 2510 + k * 140;
    c.face(xc - 44, Y, 12, 88, 84, DOOR);
    c.face(xc - 14, Y, 98, 28, 16, TONES.blue.front);
    c.text(xc, Y, 101.5, String(k + 1), 12, "#ffffff");
  }
  for (let k = 0; k < 8; k += 1) {
    const xc = 2510 + k * 140;
    c.box(xc - 34, 96, 14, 68, 92, 8, TONES.deep);
    c.box(xc - 36, 100, 22, 72, 88, 72, TONES.white);
    c.box(xc - 32, 72, 16, 64, 28, 52, TONES.blue);
    c.face(xc - 26, 72, 46, 52, 15, GLASS);
    c.circle(xc + 32, 80, 15, 8, INK);
    c.circle(xc + 36, 150, 17, 8, INK);
    c.circle(xc + 36, 176, 17, 8, INK);
  }
}

function lastMile(c: Canvas) {
  const walls = TONES.white;
  c.house(3760, 160, 210, 100, 108, 56, walls, TONES.pale);
  c.face(3790, 160, 52, 44, 30, GLASS);
  c.face(3880, 160, 12, 40, 70, TONES.deep.front);
  // The doorstep the parcel is delivered to.
  c.house(4030, 150, 270, 110, 132, 66, walls, TONES.blue);
  c.box(4130, 122, 12, 70, 28, 8, TONES.pale);
  c.face(4146, 150, 20, 38, 76, TONES.deep.front);
  c.face(4064, 150, 64, 46, 34, GLASS);
  c.face(4220, 150, 64, 46, 34, GLASS);
  c.house(4360, 170, 180, 90, 96, 48, walls, TONES.pale);
  c.face(4390, 170, 46, 40, 28, GLASS);
  c.face(4470, 170, 12, 38, 64, TONES.blue.front);
  c.house(4600, 150, 250, 110, 168, 60, walls, TONES.pale);
  for (const x of [4630, 4720, 4800]) {
    c.face(x, 150, 104, 36, 32, GLASS);
    c.face(x, 150, 40, 36, 32, GLASS);
  }
  // A delivery van at the kerb.
  c.box(4930, 70, 16, 110, 48, 56, TONES.white);
  c.box(5040, 70, 16, 34, 48, 40, TONES.blue);
  c.face(5046, 70, 36, 24, 14, GLASS);
  c.circle(4960, 70, 15, 9, INK);
  c.circle(5050, 70, 15, 9, INK);
}

function returnsDepot(c: Canvas) {
  c.box(5340, 280, 12, 560, 60, 120, TONES.white);
  c.face(5340, 280, 112, 560, 10, TONES.blue.front);
  c.face(5400, 280, 12, 120, 86, DOOR);
  c.face(5700, 280, 12, 120, 86, DOOR);
  // Sorting crates: returns graded by condition before they go back on the shelf.
  for (const [x, tone] of [
    [5560, TONES.white],
    [5620, TONES.pale],
    [5680, TONES.soft],
  ] as const) {
    c.box(x, 250, 12, 48, 26, 26, tone);
    c.path(poly([P(x + 5, 254, 38), P(x + 43, 254, 38), P(x + 43, 272, 38), P(x + 5, 272, 38)]), tone.side);
  }
}

function arrival(c: Canvas) {
  // The departures board over the end of the line: the network as one route, MTY to ZAZ.
  c.box(6640, 96, 12, 14, 14, 150, TONES.deep);
  c.box(7346, 96, 12, 14, 14, 150, TONES.deep);
  c.box(6610, 92, 160, 770, 20, 64, TONES.blue);
  const tiles = (x0: number, code: string) => {
    for (let k = 0; k < code.length; k += 1) {
      const x = x0 + k * 40;
      c.face(x, 91.5, 176, 34, 32, "#ffffff");
      c.face(x, 91.5, 191.5, 34, 1, "#c3cfe5");
      c.text(x + 17, 91.5, 183, code[k], 24, INK);
    }
  };
  tiles(6640, "MTY");
  c.face(6780, 91.5, 190, 450, 4, TONES.soft.top);
  c.face(6994, 91.5, 182, 20, 20, TONES.parcel.front);
  tiles(7240, "ZAZ");
  c.box(7420, 180, 12, 300, 120, 92, TONES.pale);
  c.face(7450, 180, 12, 90, 70, DOOR);
}

function platform(): Shape[] {
  const c = new Canvas();
  // The track bed in front of the platform, and the platform slab itself.
  c.path(`M${WORLD_LEFT} 0H7900V120H${WORLD_LEFT}Z`, "#e7ecf5");
  c.box(WORLD_LEFT, 0, 0, 8520, 340, 12, TONES.ground);
  monterrey(c);
  zaragoza(c);
  carrierHub(c);
  lastMile(c);
  returnsDepot(c);
  arrival(c);
  return c.shapes;
}

/* Drawn over the route line: the scan gantry and the buffer stop stand in front of it. */
function overRoute(): Shape[] {
  const c = new Canvas();
  c.box(1036, 70, 12, 10, 10, 118, TONES.deep);
  c.box(1030, 4, 130, 22, 76, 12, TONES.deep);
  c.box(1034, 30, 142, 14, 26, 22, TONES.blue);
  c.box(1036, 4, 12, 10, 10, 118, TONES.deep);
  c.box(7214, 26, 12, 30, 30, 26, TONES.deep);
  c.face(7214, 26, 24, 30, 5, "#ffffff");
  return c.shapes;
}

/* ---------------------------------------------------------------- the near posts */

/** First near post, and their spacing; chosen so no post covers the parcel at a station. */
export const POST_START = -370;
export const POST_STEP = 780;

function foreground(): Shape[] {
  const c = new Canvas();
  for (let x = POST_START; x < 9900; x += POST_STEP) {
    c.box(x, -46, 0, 6, 6, 128, TONES.deep);
    c.box(x - 16, -48, 126, 24, 10, 6, TONES.deep);
    c.face(x - 13, -48.5, 123, 18, 3, "#ffffff");
    const b = x + POST_STEP / 2;
    c.box(b, -44, 0, 12, 12, 26, TONES.white);
    c.face(b, -44, 18, 12, 4, TONES.blue.front);
  }
  return c.shapes;
}

/* ---------------------------------------------------------------- the parcel */

/** The parcel, drawn around its front-bottom-centre, which rides the route. */
function parcel(): Shape[] {
  const c = new Canvas();
  const w = 44;
  const d = 40;
  const h = 36;
  const X = -w / 2;
  c.box(X, 0, 0, w, d, h, TONES.parcel);
  // Tape over the top and down the front, and the shipping label.
  c.path(poly([P(-3, 0, h), P(3, 0, h), P(3, d, h), P(-3, d, h)]), "#e9822f");
  c.face(-3, 0, 0, 6, h, "#e9822f");
  c.face(X + 5, -0.5, 12, 9, 10, "#ffffff");
  return c.shapes;
}

export const WORLD_SHAPES = {
  background: background(),
  platform: platform(),
  overRoute: overRoute(),
  foreground: foreground(),
  parcel: parcel(),
};

export const STATION_MARKS = STATION_POINTS;

/** Where each static frame centres the camera: the parcel, plus the lead. */
export const FRAME_CENTRES = STATION_POINTS.map((p) => p[0] + CAMERA_LEAD);
