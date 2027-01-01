// Where the sun is, and which parts of the room it reaches. No three.js in here, so it can be tested.
// Assumes a clear sky with nothing outside the window. Furniture does not cast shadows.
import { curtainWidth } from './room.js';

const RAD = Math.PI / 180;
/** Height the sun map is worked out and drawn at, cm: just above a bed or desk, so they don't hide it. */
export const SUN_HEIGHT = 90;
/** Minutes between two looks at the sun. Each stands for the 5 minutes before and after it. */
export const STEP = 10;
/** Degrees: the air bends the light, and the sun is up as soon as its upper edge is. */
const SUNRISE = -0.83;

/** Degrees above the horizon and compass bearing (0 north, 90 east). NOAA's formula, good to about half a degree. */
export function sunAt(date, { lat, lon }) {
  const hours = (date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 3.6e6;
  const g = ((2 * Math.PI) / 365) * (hours / 24 - 0.5);
  const [c1, s1, c2, s2, c3, s3] = [1, 2, 3].flatMap(n => [Math.cos(n * g), Math.sin(n * g)]);
  const clockError = 229.18 * (0.000075 + 0.001868 * c1 - 0.032077 * s1 - 0.014615 * c2 - 0.040849 * s2);
  const tilt =
    0.006918 - 0.399912 * c1 + 0.070257 * s1 - 0.006758 * c2 + 0.000907 * s2 - 0.002697 * c3 + 0.00148 * s3;
  const angle = (((hours % 24) * 60 + clockError + 4 * lon) / 4 - 180) * RAD;
  const la = lat * RAD;
  const up = Math.sin(la) * Math.sin(tilt) + Math.cos(la) * Math.cos(tilt) * Math.cos(angle);
  const bearing = Math.atan2(
    -Math.sin(angle) * Math.cos(tilt),
    Math.sin(tilt) * Math.cos(la) - Math.cos(tilt) * Math.sin(la) * Math.cos(angle),
  );
  return { altitude: Math.asin(up) / RAD, bearing: (bearing / RAD + 360) % 360 };
}

/** The way to the sun in room axes: x to the right wall, y up, z to the bottom wall. */
export function sunDirection({ altitude, bearing }, topBearing) {
  const flat = Math.cos(altitude * RAD);
  const turn = (bearing - topBearing) * RAD;
  return [flat * Math.sin(turn), Math.sin(altitude * RAD), -flat * Math.cos(turn)];
}

/** Minutes a time zone is ahead of UTC at a moment, summer time included. Undefined for none, or an unknown one. */
export function zoneOffset(date, timeZone) {
  if (!timeZone) return undefined; // the browser would take its own
  try {
    const shown = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    }).formatToParts(date); // prettier-ignore
    const at = Object.fromEntries(shown.map(p => [p.type, Number(p.value)]));
    return Math.round((Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute) - date) / 60000);
  } catch {
    return undefined; // a typing mistake in the room file, or a zone newer than the browser
  }
}

/** The sun on the 21st of a month (1 to 12): [{ hour, direction }] by the local clock, from sunrise to sunset. */
export function sunMoments(sun, month, { year = new Date().getFullYear() } = {}) {
  const noon = new Date(Date.UTC(year, month - 1, 21, 12));
  const offset = zoneOffset(noon, sun.timeZone) ?? Math.round(sun.lon / 15) * 60;
  const midnight = Date.UTC(year, month - 1, 21) - offset * 60000;
  // start when the sun is lowest, not at 0:00: in the far north it can set after that
  const lowest = Math.round((offset - 4 * sun.lon) / STEP) * STEP;
  const moments = [];
  for (let m = lowest; m < lowest + 1440; m += STEP) {
    const at = sunAt(new Date(midnight + m * 60000), sun);
    if (at.altitude > SUNRISE)
      moments.push({ hour: ((m + 1440) % 1440) / 60, direction: sunDirection(at, sun.topBearing) });
  }
  return moments;
}

/** The part of each window that lets light in: drawn-back curtains cover both ends. */
export const openParts = room =>
  room.windows.map(w => {
    const cloth = w.curtains ? curtainWidth(w) : 0;
    return { wall: w.wall, from: w.from + cloth, to: w.to - cloth, sill: w.sill ?? 90, head: w.head ?? 210 };
  });

/** Which opening lets the sun reach a point [x, y, z] in cm, or -1. Follows the ray to the wall it leaves through. */
export function sunlitBy([x, y, z], [dx, dy, dz], openings, { width, length }) {
  const tx = dx > 0 ? (width - x) / dx : dx < 0 ? -x / dx : Infinity;
  const tz = dz > 0 ? (length - z) / dz : dz < 0 ? -z / dz : Infinity;
  const side = tx < tz;
  const t = side ? tx : tz;
  const wall = side ? (dx > 0 ? 'right' : 'left') : dz > 0 ? 'bottom' : 'top';
  const along = side ? z + t * dz : x + t * dx;
  const height = y + t * dy;
  return openings.findIndex(
    o => o.wall === wall && along > o.from && along < o.to && height > o.sill && height < o.head,
  );
}

/** Hours of direct sun at a point. */
export const hoursAt = (point, moments, openings, size) =>
  (STEP / 60) * moments.filter(m => sunlitBy(point, m.direction, openings, size) >= 0).length;

/** Hours in which the sun reaches any part of a box [x0, x1, y0, y1, z0, z1]. Tries a point every 25 cm or less. */
export function hoursOn([x0, x1, y0, y1, z0, z1], moments, openings, size) {
  const across = (a, b) => {
    const parts = Math.ceil((b - a) / 25);
    return Array.from({ length: parts + 1 }, (_, i) => a + ((b - a) * i) / parts);
  };
  const points = across(x0, x1).flatMap(x => across(z0, z1).flatMap(z => [y0, y1].map(y => [x, y, z])));
  const lit = m => points.some(p => sunlitBy(p, m.direction, openings, size) >= 0);
  return (STEP / 60) * moments.filter(lit).length;
}

/** Cells for the sun map: 5 cm wide, or wider in a big room so there are never many more than 5,000. */
export function sunGrid({ w, d }) {
  const cell = Math.max(5, Math.sqrt((w * d) / 5000));
  const nx = Math.ceil(w / cell);
  const nz = Math.ceil(d / cell);
  return { nx, nz, cx: w / nx, cz: d / nz };
}

/**
 * Hours of direct sun for every cell of the floor plan, row by row from the top wall.
 * @param {number} [fine] a cell is the average of fine × fine points, for smooth edges at a single moment
 */
export function sunMap(room, moments, { nx, nz, cx, cz }, fine = 1) {
  const openings = openParts(room);
  const map = new Float32Array(nx * nz);
  if (openings.length)
    for (let z = 0; z < nz * fine; z++)
      for (let x = 0; x < nx * fine; x++) {
        const point = [((x + 0.5) * cx) / fine, SUN_HEIGHT, ((z + 0.5) * cz) / fine];
        const cell = Math.floor(z / fine) * nx + Math.floor(x / fine);
        map[cell] += hoursAt(point, moments, openings, room.size) / fine ** 2;
      }
  return map;
}

const OUT = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
/** When the sun shines on each window: a list of { from, to } in clock hours per window. */
export const windowTimes = (room, moments) =>
  room.windows.map(({ wall }) => {
    const [ox, oz] = OUT[wall];
    const half = STEP / 120;
    const spans = [];
    let open = null;
    for (const { hour, direction } of moments) {
      if (direction[0] * ox + direction[2] * oz <= 0.02) open = null;
      else if (open) open.to = hour + half;
      else spans.push((open = { from: hour - half, to: hour + half }));
    }
    return spans;
  });
