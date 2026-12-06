"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  FRAME_WIDTH,
  journeyAt,
  LAYER_BOUNDS,
  PARALLAX_BG,
  PARALLAX_FG,
  PARCEL_VIEWBOX,
  pointAt,
  ROUTE_LENGTH,
  WORLD_BOTTOM,
  WORLD_HEIGHT,
} from "./route";
import styles from "./journey.module.css";

const LAYERS = {
  bg: { left: LAYER_BOUNDS.bg[0], right: LAYER_BOUNDS.bg[1], parallax: PARALLAX_BG },
  main: { left: LAYER_BOUNDS.main[0], right: LAYER_BOUNDS.main[1], parallax: 1 },
  route: { left: LAYER_BOUNDS.main[0], right: LAYER_BOUNDS.main[1], parallax: 1 },
  fg: { left: LAYER_BOUNDS.fg[0], right: LAYER_BOUNDS.fg[1], parallax: PARALLAX_FG },
} as const;

type LayerName = keyof typeof LAYERS;

/** How long the parcel lingers at a station: 0 travels evenly, 1 stops dead. */
const LINGER = 0.82;
/** Camera smoothing per frame; the board copy rolls with the real scroll position. */
const FOLLOW = 0.14;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
/*
 * scroll-world's linger remap, applied to each leg between two holds: slow
 * near both stations, quickest between them, f(0) = 0 and f(1) = 1, so the
 * parcel always arrives exactly at the station.
 */
const linger = (x: number) => (1 - LINGER) * x + LINGER * smooth(x);

/**
 * Plays the journey: while the hero is on screen, scrolling moves the camera
 * along the route behind the parcel, pins each station's board copy over the
 * stage and keeps the rail's passed stations marked. Everything it touches is
 * server-rendered; it only switches the layout to the film and writes
 * transforms, visibility and states.
 *
 * Under reduced motion, or where a board is too short for its copy, it leaves
 * the stills layout alone.
 */
export function ParcelJourney({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stop: (() => void) | null = null;
    let disposed = false;
    let width = window.innerWidth;
    let resizeTimer = 0;

    const stills = () => {
      stop?.();
      stop = null;
      delete root.dataset.film;
    };

    const apply = () => {
      stills();
      if (motion.matches) return;
      root.dataset.film = "on";
      // A board too short for its copy (the smallest phones, a phone on its side) keeps the stills.
      if (!boardsFit(root)) {
        stills();
        return;
      }
      stop = playFilm(root);
    };

    // Rotating a phone or resizing the window re-decides between the film and the stills.
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(apply, 150);
    };

    apply();
    // A hash that pointed into the stills (e.g. /#services) now points into the film.
    const hashed = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
    if (root.dataset.film === "on" && hashed && root.contains(hashed)) hashed.scrollIntoView();
    // Measured again once the display face has loaded, in case it set the copy taller.
    document.fonts?.ready.then(() => {
      if (!disposed && root.dataset.film === "on" && !boardsFit(root)) stills();
    });

    motion.addEventListener("change", apply);
    window.addEventListener("resize", onResize);
    return () => {
      disposed = true;
      window.clearTimeout(resizeTimer);
      motion.removeEventListener("change", apply);
      window.removeEventListener("resize", onResize);
      stop?.();
    };
  }, []);

  return (
    <div ref={rootRef} className={styles.journey}>
      {children}
    </div>
  );
}

/** Whether every station's copy fits on its board in the film, with a little room to spare. */
function boardsFit(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-pin]")).every((pin) => {
    const parts = Array.from(pin.firstElementChild?.children ?? []);
    if (parts.length === 0) return true;
    const top = Math.min(...parts.map((part) => part.getBoundingClientRect().top));
    const bottom = Math.max(...parts.map((part) => part.getBoundingClientRect().bottom));
    return bottom - top <= pin.clientHeight - 16;
  });
}

function playFilm(root: HTMLElement): () => void {
  const stage = root.querySelector<HTMLElement>("[data-stage]");
  const board = root.querySelector<HTMLElement>("[data-board]");
  const world = root.querySelector<HTMLElement>("[data-world]");
  const parcel = root.querySelector<SVGSVGElement>('[data-layer="parcel"]');
  const travelled = root.querySelector<SVGPathElement>("[data-travelled]");
  const bands = Array.from(root.querySelectorAll<HTMLElement>("[data-band]"));
  const pins = bands.map((band) => band.querySelector<HTMLElement>("[data-pin]"));
  const railLinks = Array.from(root.querySelectorAll<HTMLAnchorElement>("[data-rail]"));
  const layers = (Object.keys(LAYERS) as LayerName[]).map((name) => ({
    name,
    el: root.querySelector<SVGSVGElement>(`[data-layer="${name}"]`),
    ...LAYERS[name],
  }));
  if (!stage || !board || !world || !parcel || !travelled || bands.length === 0) return () => {};

  const last = bands.length - 1;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  let navH = 0;
  let trackTop = 0;
  let boardH = 0;
  let worldW = 0;
  let worldH = 0;
  let scale = 1;
  let laidOutWidth = 0;
  let tops: number[] = [];
  let heights: number[] = [];
  let holds: number[] = [];
  let target = 0;
  let current = 0;
  let frame = 0;
  let onScreen = true;
  let active = -1;
  const arrived = bands.map(() => false);

  const scrollPosition = () => window.scrollY + navH - trackTop;

  function layout() {
    navH = parseFloat(getComputedStyle(board!).top) || 0;
    trackTop = root.getBoundingClientRect().top + window.scrollY;
    boardH = board!.offsetHeight;
    worldW = world!.clientWidth;
    worldH = world!.clientHeight;
    laidOutWidth = window.innerWidth;
    tops = bands.map((band) => band.offsetTop);
    heights = bands.map((band) => band.offsetHeight);
    holds = bands.map((_, i) => {
      if (i === 0) return 0;
      const room = heights[i] - boardH;
      return tops[i] + room * (i === last ? 0.55 : 0.5);
    });
    // Cover the window like the stills' `slice`, anchored to the world's bottom edge.
    scale = Math.max(worldW / FRAME_WIDTH, worldH / WORLD_HEIGHT);
    for (const layer of layers) {
      if (!layer.el) continue;
      layer.el.style.width = `${(layer.right - layer.left) * scale}px`;
      layer.el.style.height = `${WORLD_HEIGHT * scale}px`;
    }
    parcel!.style.width = `${PARCEL_VIEWBOX.w * scale}px`;
    parcel!.style.height = `${PARCEL_VIEWBOX.h * scale}px`;
    target = scrollPosition();
    current = target;
    render();
  }

  function journeyPosition(s: number) {
    if (s <= holds[0]) return 0;
    for (let i = 0; i < last; i += 1) {
      if (s < holds[i + 1]) return i + linger((s - holds[i]) / (holds[i + 1] - holds[i]));
    }
    return last;
  }

  /*
   * How much of a station's board is showing, 0..1. The pins sit end to end,
   * so the outgoing copy rolls up under the header while the next station's
   * rolls up out of the world: the board is never blank.
   */
  function pinShowing(i: number, s: number) {
    const enter = i === 0 ? 1 : clamp((s - (tops[i] - boardH)) / boardH);
    const exit = 1 - clamp((s - (tops[i] + heights[i] - boardH)) / boardH);
    return Math.min(enter, exit);
  }

  function render() {
    const s = target;
    pins.forEach((pin, i) => {
      if (!pin) return;
      const showing = pinShowing(i, s);
      // A board wholly off the stage (behind the world or under the header) is not painted;
      // it stays in the page for reading and for keyboard focus.
      pin.style.opacity = showing > 0 ? "" : "0";
      // The tiles flip once the station's board has rolled most of the way in.
      if (showing > 0.6 && !arrived[i]) {
        arrived[i] = true;
        pin.dataset.arrived = "";
      } else if (showing < 0.02 && arrived[i]) {
        arrived[i] = false;
        delete pin.dataset.arrived;
      }
    });

    const u = journeyPosition(current);
    const { length, camera } = journeyAt(u);
    const half = worldW / 2;
    for (const layer of layers) {
      if (!layer.el) continue;
      const x = half - (camera * layer.parallax - layer.left) * scale;
      const y = worldH - WORLD_HEIGHT * scale;
      layer.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
    const [px, py] = pointAt(length);
    const sx = half + (px - camera) * scale + PARCEL_VIEWBOX.x * scale;
    const sy = worldH - (WORLD_BOTTOM - py) * scale + PARCEL_VIEWBOX.y * scale;
    parcel!.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
    travelled!.style.strokeDashoffset = String(Math.max(0, ROUTE_LENGTH - length));

    const station = Math.round(u);
    if (station !== active) {
      active = station;
      railLinks.forEach((link, i) => {
        link.dataset.state = i < station ? "passed" : i === station ? "current" : "next";
        if (i === station) link.setAttribute("aria-current", "step");
        else link.removeAttribute("aria-current");
      });
    }
  }

  function tick() {
    frame = 0;
    current += (target - current) * FOLLOW;
    if (Math.abs(target - current) < 0.5) current = target;
    render();
    if (current !== target) frame = requestAnimationFrame(tick);
  }

  function onScroll() {
    if (!onScreen) return;
    target = scrollPosition();
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function onResize() {
    // Width changes re-decide the whole film (ParcelJourney). Phones fire resize as the
    // address bar slides, so only a desktop window's height change re-lays it out here.
    if (coarse || window.innerWidth !== laidOutWidth) return;
    layout();
  }

  function scrollToStation(i: number, behavior: ScrollBehavior) {
    window.scrollTo({ top: trackTop + holds[i] - navH, behavior });
  }

  // Keyboard: a focused control on a hidden board brings its station up.
  function onFocusIn(event: FocusEvent) {
    const band = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-band]");
    if (!band) return;
    const i = bands.indexOf(band);
    if (i >= 0 && pinShowing(i, scrollPosition()) < 0.5) scrollToStation(i, "auto");
  }

  function onRailClick(event: MouseEvent) {
    const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>("[data-rail]");
    if (!link) return;
    const i = railLinks.indexOf(link);
    if (i < 0) return;
    event.preventDefault();
    scrollToStation(i, "smooth");
  }

  const observer = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) onScroll();
  });

  layout();
  observer.observe(root);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", layout);
  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("click", onRailClick);

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("orientationchange", layout);
    root.removeEventListener("focusin", onFocusIn);
    root.removeEventListener("click", onRailClick);
    for (const pin of pins) {
      if (!pin) continue;
      pin.style.opacity = "";
      delete pin.dataset.arrived;
    }
  };
}
