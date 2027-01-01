// Reads a room file (see docs/ROOM_FORMAT.md), checks it, and works out the shapes the rest of the app needs.
import { typicalAir } from './fans.js';

export const WALLS = ['top', 'right', 'bottom', 'left'];
export const MAX_WINDOWS = 8;

/** Length of a wall in cm. */
const wallLength = (size, wall) => (wall === 'top' || wall === 'bottom' ? size.width : size.length);

/** The strip of floor `depth` cm deep along part of a wall, as [x0, x1, z0, z1]. */
export function stripAt(size, wall, from, to, depth) {
  const { width: w, length: l } = size;
  if (wall === 'top') return [from, to, 0, depth];
  if (wall === 'bottom') return [from, to, l - depth, l];
  if (wall === 'left') return [0, depth, from, to];
  return [w - depth, w, from, to];
}

/** Returns a list of problems in plain words. Empty means the room is usable. */
export function validateRoom(raw) {
  const bad = [];
  const num = (v, name, lo, hi) => {
    if (!Number.isFinite(v)) bad.push(`${name} is missing`);
    else if (v < lo || v > hi) bad.push(`${name} should be between ${lo} and ${hi} cm`);
  };
  const { size, door, windows = [], fan, furniture = {}, goals = {} } = raw || {};
  if (!size) return ['The room size is missing'];
  num(size.width, 'Room width', 180, 700);
  num(size.length, 'Room length', 180, 700);
  num(size.height, 'Ceiling height', 210, 400);
  if (bad.length) return bad;
  const opening = (o, name) => {
    if (!WALLS.includes(o.wall)) return bad.push(`${name} needs a wall: ${WALLS.join(', ')}`);
    const max = wallLength(size, o.wall);
    if (!(o.from >= 0 && o.to > o.from && o.to <= max + 0.5))
      bad.push(`${name} has to fit on its wall (0 to ${max} cm)`);
  };
  if (door) opening(door, 'The door');
  else bad.push('The door is missing');
  if (windows.length > MAX_WINDOWS) bad.push(`A room can have up to ${MAX_WINDOWS} windows`);
  windows.forEach((w, i) => {
    const { sill = 90, head = 210, roof = 0, roofHeight = head } = w;
    opening(w, `Window ${i + 1}`);
    if (!(sill >= 0 && head > sill && head <= size.height))
      bad.push(`Window ${i + 1} has to fit between the floor and the ceiling`);
    if (!(roof >= 0 && roof <= 1000 && roofHeight > sill && roofHeight <= 1000))
      bad.push(
        `The roof outside window ${i + 1} has to stick out 0 to 1000 cm, with its edge above the bottom of the window`,
      );
  });
  const holes = [
    ...(door ? [{ name: 'the door', sill: 0, head: 205, ...door }] : []),
    ...windows.map((w, i) => ({ name: `window ${i + 1}`, sill: 90, head: 210, ...w })),
  ];
  holes.forEach((a, i) => {
    for (const b of holes.slice(i + 1))
      if (a.wall === b.wall && a.from < b.to && b.from < a.to && a.sill < b.head && b.sill < a.head)
        bad.push(`${a.name[0].toUpperCase()}${a.name.slice(1)} and ${b.name} overlap`);
  });
  if (raw.sun) {
    const { wall, bearing, lat, lon } = raw.sun;
    const within = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
    if (!WALLS.includes(wall)) bad.push(`The sun needs a wall: ${WALLS.join(', ')}`);
    if (!within(bearing, 0, 360)) bad.push('The compass direction should be between 0 and 360');
    if (!within(lat, -90, 90) || !within(lon, -180, 180))
      bad.push('The sun needs a latitude (-90 to 90) and a longitude (-180 to 180)');
  }
  if (!fan) bad.push('The fan is missing');
  else {
    num(fan.x, 'Fan distance from the left wall', 40, size.width - 40);
    num(fan.z, 'Fan distance from the top wall', 40, size.length - 40);
    num(fan.bladeHeight, 'Fan blade height', 180, size.height - 8);
  }
  for (const [id, f] of Object.entries(furniture))
    if (!f.name || !['w', 'd', 'h'].every(k => f.size?.[k] > 0))
      bad.push(`Your own piece "${id}" needs a name and a size with w, d and h`);
  for (const [id, goal] of Object.entries(goals))
    if (!goal.name || !goal.weights) bad.push(`Your own goal "${id}" needs a name and weights`);
  return bad;
}

/** Combine a room file with the fan list and add derived shapes. Throws if the room is not usable. */
export function prepareRoom(raw, fans) {
  const problems = validateRoom(raw);
  if (problems.length) throw new Error(problems.join('. '));
  const { size, door } = raw;
  const windows = raw.windows || [];
  const model = fans[raw.fan.model] || {};
  const fan = { blades: 5, ...model };
  if (raw.fan.sweep !== undefined) delete fan.name; // another blade size, so another fan
  if (raw.fan.airDelivery !== undefined) delete fan.estimate; // typed in, so not a guess
  Object.assign(fan, raw.fan);
  if (fan.airDelivery === undefined)
    Object.assign(fan, { airDelivery: typicalAir(fan.sweep), estimate: true });
  for (const key of ['sweep', 'airDelivery']) {
    if (!(fan[key] > 0))
      throw new Error(`The fan needs ${key}: pick a model from fans.json or type the value in`);
  }
  const doorWidth = door.to - door.from;
  const doorStrip = stripAt(size, door.wall, door.from, door.to, doorWidth);
  const entry = stripAt(size, door.wall, door.from, door.to, 56);
  const lamps =
    raw.lamps ||
    [
      [0.25, 0.23],
      [0.75, 0.23],
      [0.25, 0.77],
      [0.75, 0.77],
    ].map(([a, b]) => [a * size.width, b * size.length]);
  return {
    ...raw,
    windows,
    fan,
    lamps,
    colors: { accent: '#B8664A', walls: '#D9C4A5', accentWall: 'top', ...raw.colors },
    layouts: raw.layouts || {},
    w: size.width,
    d: size.length,
    h: size.height,
    /** Floor the door sweeps over, which has to stay empty. */
    doorSwing: doorStrip,
    /** Where a person stands after walking in. */
    entry: [(entry[0] + entry[1]) / 2, (entry[2] + entry[3]) / 2],
    /** Floor in front of each window that tall furniture should leave open. */
    windowStrips: windows.map(w => ({
      rect: stripAt(size, w.wall, w.from + 2, w.to - 2, 60),
      sill: w.sill ?? 90,
    })),
    /** Place and compass bearing for src/sun.js, or null until they are filled in. */
    sun: raw.sun ? { ...raw.sun, topBearing: topBearing(raw.sun.wall, raw.sun.bearing) } : null,
    /** Solid boxes that never move: drawn-back curtains. */
    fixtures: windows.filter(w => w.curtains).flatMap(w => curtainBoxes(size, w)),
  };
}

/** The compass bearing the top wall faces, from the bearing of any wall. Walls run clockwise from the top. */
export const topBearing = (wall, bearing) => (bearing - 90 * WALLS.indexOf(wall) + 720) % 360;

/** How far each bunch of drawn-back curtain covers the window, cm. */
export const curtainWidth = win => Math.min(47, (win.to - win.from) * 0.26);

/** Two bunches of curtain, each about a quarter of the window wide. */
export function curtainBoxes(size, win) {
  const bunch = curtainWidth(win);
  const y0 = Math.max(0, (win.sill ?? 90) - 6);
  const y1 = (win.head ?? 210) + 8;
  return [
    [win.from, win.from + bunch],
    [win.to - bunch, win.to],
  ].map(([a, b]) => {
    const [x0, x1, z0, z1] = stripAt(size, win.wall, a, b, 10);
    return [x0, x1, y0, y1, z0, z1];
  });
}

export const SCHEMES = {
  terracotta: { name: 'Terracotta and warm sand', accent: '#B8664A', walls: '#D9C4A5' },
  olive: { name: 'Olive and warm beige', accent: '#7A7650', walls: '#D6C3A3' },
  brown: { name: 'Earthy brown and cream', accent: '#7B5B45', walls: '#E2D3BC' },
};
