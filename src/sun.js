// Where the sun is, and which parts of the room it reaches. No three.js in here, so it can be tested.
// Assumes a clear sky, and nothing outside but what the room file says.
import { curtainWidth } from './room.js';

const RAD = Math.PI / 180;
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
  room.windows.map(({ wall, from, to, sill = 90, head = 210, curtains, roof = 0, roofHeight = head }) => {
    const cloth = curtains ? curtainWidth({ from, to }) : 0;
    return { wall, from: from + cloth, to: to - cloth, sill, head, roof, roofHeight };
  });

const OUT = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
/** How squarely the sun meets a wall from outside: 1 is head-on, and below 0 it is on the other side. */
const facing = (wall, [dx, , dz]) => dx * OUT[wall][0] + dz * OUT[wall][1];

/** How high up a window the sun shines, cm. A roof outside keeps a high sun off its top. 0 if it faces away. */
export function litUpTo({ wall, head, roof, roofHeight }, direction) {
  const towards = facing(wall, direction);
  if (towards <= 0.02) return 0;
  return roof ? Math.min(head, roofHeight - (roof * direction[1]) / towards) : head;
}

/** Which opening lets the sun reach a point [x, y, z] in cm, or -1. Follows the ray to the wall it leaves through. */
export function sunlitBy([x, y, z], direction, openings, { width, length }) {
  const [dx, dy, dz] = direction;
  const tx = dx > 0 ? (width - x) / dx : dx < 0 ? -x / dx : Infinity;
  const tz = dz > 0 ? (length - z) / dz : dz < 0 ? -z / dz : Infinity;
  const side = tx < tz;
  const t = side ? tx : tz;
  const wall = side ? (dx > 0 ? 'right' : 'left') : dz > 0 ? 'bottom' : 'top';
  const along = side ? z + t * dz : x + t * dx;
  const height = y + t * dy;
  return openings.findIndex(
    o =>
      o.wall === wall && along > o.from && along < o.to && height > o.sill && height < litUpTo(o, direction),
  );
}

/** Is a box [x0, x1, y0, y1, z0, z1] between a point and the sun? */
function shades(box, point, direction) {
  let near = 0.01;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = (box[2 * i] - point[i]) / direction[i];
    const b = (box[2 * i + 1] - point[i]) / direction[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near < far;
}

/**
 * Hours in which the sun reaches any part of a box [x0, x1, y0, y1, z0, z1]. Tries a point every 25 cm or less.
 * @param {number[][]} [others] boxes of other furniture, which can stand in the way
 */
export function hoursOn([x0, x1, y0, y1, z0, z1], moments, openings, size, others = []) {
  const across = (a, b) => {
    const parts = Math.max(1, Math.ceil((b - a) / 25));
    return Array.from({ length: parts + 1 }, (_, i) => a + ((b - a) * i) / parts);
  };
  const points = across(x0, x1).flatMap(x => across(z0, z1).flatMap(z => [y0, y1].map(y => [x, y, z])));
  const lit = ({ direction }) =>
    points.some(
      p => sunlitBy(p, direction, openings, size) >= 0 && !others.some(b => shades(b, p, direction)),
    );
  return (STEP / 60) * moments.filter(lit).length;
}

/** When the sun shines on each window: a list of { from, to } in clock hours per window. */
export const windowTimes = (room, moments) =>
  openParts(room).map(opening => {
    const half = STEP / 120;
    const spans = [];
    let open = null;
    for (const { hour, direction } of moments) {
      if (litUpTo(opening, direction) <= opening.sill) open = null;
      else if (open) open.to = hour + half;
      else spans.push((open = { from: hour - half, to: hour + half }));
    }
    return spans;
  });

/** How much sun comes in through an opening. A low sun is weaker, because it shines through more air. */
function sunThrough(opening, direction) {
  const { wall, from, to, sill } = opening;
  const height = Math.max(0, litUpTo(opening, direction) - sill);
  const strength = 0.7 ** ((1 / Math.max(0.01, direction[1])) ** 0.678);
  return (to - from) * height * facing(wall, direction) * strength;
}

/** Which of the moments to show first: when most sun comes in, or midday if none does. */
export function brightest(moments, openings) {
  const light = moments.map(({ direction }) =>
    openings.reduce((sum, o) => sum + sunThrough(o, direction), 0),
  );
  const most = Math.max(...light);
  return most > 0 ? light.indexOf(most) : Math.floor(moments.length / 2);
}

/** The window that most sun comes in through. */
const sunniest = (room, direction) =>
  openParts(room).reduce((a, b) => (sunThrough(b, direction) > sunThrough(a, direction) ? b : a));

/**
 * Where to stand to see the window and where its light falls, as [x, z] in cm: a third into the room from the far side,
 * with your back to the wall that the light moves away from.
 * @param {(place: number[]) => boolean} [taken] says if something tall stands there
 */
export function lookFrom(room, direction, taken = () => false) {
  const { wall } = sunniest(room, direction);
  const [ox, oz] = OUT[wall];
  const thirds = length => [length / 3, (2 * length) / 3];
  const ends = length => [30, length - 30];
  const score = ([x, z]) => {
    const [fromMiddleX, fromMiddleZ] = [x - room.w / 2, z - room.d / 2];
    const across = fromMiddleX * ox + fromMiddleZ * oz < 0;
    const sunSide = (ox ? fromMiddleZ * direction[2] : fromMiddleX * direction[0]) > 0;
    return 4 * across + 2 * sunSide - 8 * taken([x, z]);
  };
  return (ox ? thirds : ends)(room.w)
    .flatMap(x => (ox ? ends : thirds)(room.d).map(z => [x, z]))
    .reduce((a, b) => (score(b) > score(a) ? b : a));
}

/** What to look at from there, as [x, y, z] in cm: between the middle of the room and the sunlight on its way in. */
export function lookAt(room, direction) {
  const middle = [room.w / 2, 115, room.d / 2];
  const opening = sunniest(room, direction);
  const { wall, from, to, sill } = opening;
  const top = litUpTo(opening, direction);
  if (top <= sill) return middle;
  const along = (from + to) / 2;
  const [x, z] = { top: [along, 0], right: [room.w, along], bottom: [along, room.d], left: [0, along] }[wall];
  const start = [x, (sill + top) / 2, z];
  const size = [room.w, room.h, room.d];
  // it goes on until it meets the floor or a wall
  const way = Math.min(
    ...direction.map((d, i) => (Math.abs(d) < 1e-9 ? Infinity : (start[i] - (d > 0 ? 0 : size[i])) / d)),
  );
  return middle.map((m, i) => (m + start[i] - (direction[i] * way) / 2) / 2);
}
