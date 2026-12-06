import {
  FRAME_WIDTH,
  LAYER_BOUNDS,
  PARALLAX_BG,
  PARCEL_VIEWBOX,
  PARALLAX_FG,
  ROUTE_LENGTH,
  ROUTE_PATH,
  STATION_LENGTHS,
  STATION_POINTS,
  WORLD_HEIGHT,
  WORLD_TOP,
} from "./route";
import { FRAME_CENTRES, STATION_MARKS, WORLD_SHAPES, type Shape } from "./world";
import styles from "./journey.module.css";

function Shapes({ shapes }: { shapes: Shape[] }) {
  return shapes.map((shape, i) => {
    if (shape.kind === "path") return <path key={i} d={shape.d} fill={shape.fill} />;
    if (shape.kind === "circle") return <circle key={i} cx={shape.cx} cy={shape.cy} r={shape.r} fill={shape.fill} />;
    return (
      <text key={i} x={shape.x} y={shape.y} fontSize={shape.size} fill={shape.fill} textAnchor="middle">
        {shape.text}
      </text>
    );
  });
}

function StationMarks() {
  return STATION_MARKS.map(([x, y], i) => (
    <circle key={i} cx={x} cy={y} r={5.5} fill="#ffffff" stroke="#82a2e5" strokeWidth={2.4} />
  ));
}

/**
 * The world, drawn once. Frames and the film layers show it through <use>,
 * so the page carries a single copy of the drawing.
 */
export function JourneyDefs() {
  return (
    <svg className={styles.defs} aria-hidden="true" focusable="false">
      <defs>
        <g id="tf-bg">
          <Shapes shapes={WORLD_SHAPES.background} />
        </g>
        <g id="tf-main">
          <Shapes shapes={WORLD_SHAPES.platform} />
          <path d={ROUTE_PATH} fill="none" stroke="#82a2e5" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          <Shapes shapes={WORLD_SHAPES.overRoute} />
        </g>
        <g id="tf-stations">
          <StationMarks />
        </g>
        <g id="tf-fg">
          <Shapes shapes={WORLD_SHAPES.foreground} />
        </g>
        <g id="tf-parcel">
          <Shapes shapes={WORLD_SHAPES.parcel} />
        </g>
      </defs>
    </svg>
  );
}

function travelledProps(length: number) {
  return {
    d: ROUTE_PATH,
    fill: "none",
    stroke: "#2563eb",
    strokeWidth: 3.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeDasharray: `${length} ${ROUTE_LENGTH + 10}`,
  };
}

/**
 * One station's still: the world framed on that station's camera, the
 * route travelled so far, the parcel at rest. Used when the page is not
 * playing the film (no JavaScript, or reduced motion), and matched exactly
 * by the film's first frame, so nothing moves when the film takes over.
 */
export function StationFrame({ station }: { station: number }) {
  const centre = FRAME_CENTRES[station];
  const [px, py] = STATION_POINTS[station];
  return (
    <svg
      className={styles.frame}
      viewBox={`${centre - FRAME_WIDTH / 2} ${WORLD_TOP} ${FRAME_WIDTH} ${WORLD_HEIGHT}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <use href="#tf-bg" transform={`translate(${Math.round(centre * (1 - PARALLAX_BG))} 0)`} />
      <use href="#tf-main" />
      {station > 0 ? <path {...travelledProps(STATION_LENGTHS[station])} /> : null}
      <use href="#tf-stations" />
      <use href="#tf-parcel" transform={`translate(${px} ${py})`} />
      <use href="#tf-fg" transform={`translate(${Math.round(centre * (1 - PARALLAX_FG))} 0)`} />
    </svg>
  );
}

function layerViewBox(layer: keyof typeof LAYER_BOUNDS) {
  const [left, right] = LAYER_BOUNDS[layer];
  return `${left} ${WORLD_TOP} ${right - left} ${WORLD_HEIGHT}`;
}

/** The film's moving layers, positioned every frame by ParcelJourney. */
export function FilmLayers() {
  return (
    <>
      <svg data-layer="bg" className={styles.layer} viewBox={layerViewBox("bg")} aria-hidden="true" focusable="false">
        <use href="#tf-bg" />
      </svg>
      <svg data-layer="main" className={styles.layer} viewBox={layerViewBox("main")} aria-hidden="true" focusable="false">
        <use href="#tf-main" />
      </svg>
      <svg data-layer="route" className={styles.layer} viewBox={layerViewBox("main")} aria-hidden="true" focusable="false">
        <path data-travelled="" {...travelledProps(0)} strokeDasharray={`${ROUTE_LENGTH} ${ROUTE_LENGTH}`} strokeDashoffset={ROUTE_LENGTH} />
        <use href="#tf-stations" />
      </svg>
      <svg
        data-layer="parcel"
        className={styles.parcel}
        viewBox={`${PARCEL_VIEWBOX.x} ${PARCEL_VIEWBOX.y} ${PARCEL_VIEWBOX.w} ${PARCEL_VIEWBOX.h}`}
        aria-hidden="true"
        focusable="false"
      >
        <use href="#tf-parcel" />
      </svg>
      <svg data-layer="fg" className={styles.layer} viewBox={layerViewBox("fg")} aria-hidden="true" focusable="false">
        <use href="#tf-fg" />
      </svg>
    </>
  );
}
