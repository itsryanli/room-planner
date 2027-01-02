// Furniture geometry in plan view. Everything here is in centimetres.
//
// Room axes: x runs left to right, z runs from the top wall (z = 0) to the bottom wall, y is up.
// A placed piece is { id, key, x, z, rot, name?, w?, d?, h? }: x and z are the centre of its footprint, rot
// counts quarter turns counter-clockwise seen from above, and w/d/h override the catalogue size.
// Boxes are [x0, x1, y0, y1, z0, z1, drag?] and rectangles are [x0, x1, z0, z1].
import { keyOf } from './pieces.js';

export const turns = rot => ((rot % 4) + 4) % 4;

/** Rotate a rectangle about the origin, then move it. */
export function turnRect(rect, x = 0, z = 0, rot = 0) {
  let [a, b, c, d] = rect;
  for (let i = 0; i < turns(rot); i++) [a, b, c, d] = [c, d, -b, -a];
  return [a + x, b + x, c + z, d + z];
}

/** Rotate a direction the same way. */
export function turnVector([x, z], rot) {
  for (let i = 0; i < turns(rot); i++) [x, z] = [z, -x];
  return [x, z];
}

/** Rotate a 3D box about the vertical axis, then move it. */
export function placeBox(box, x, z, rot) {
  const [a, b, c, d] = turnRect([box[0], box[1], box[4], box[5]], x, z, rot);
  return [a, b, box[2], box[3], c, d, box[6]];
}

/** Do two rectangles overlap by more than `slack` cm? */
export const overlaps = (a, b, slack = 0.5) =>
  a[0] < b[1] - slack && b[0] < a[1] - slack && a[2] < b[3] - slack && b[2] < a[3] - slack;

const SIDES = { 'x-': [-1, 0], 'x+': [1, 0], 'z-': [0, -1], 'z+': [0, 1] };

/**
 * The general furniture (public/data/furniture.json) plus what this room's file brings along. For a piece of your
 * own a name and a size are enough: it then counts as one solid box. Throws if a layout names an unknown piece.
 */
export function catalogFor(room, general) {
  const catalog = { ...general };
  for (const [id, own] of Object.entries(room.furniture ?? {})) {
    const { w, d, h } = own.size;
    const box = [-w / 2, w / 2, 0, h, -d / 2, d / 2];
    catalog[id] = { group: 'Your own', solid: own.porous ? [] : [box], ...own };
  }
  for (const [id, saved] of Object.entries(room.layouts))
    for (const p of saved.pieces ?? saved)
      if (!catalog[p.id]) throw new Error(`The layout "${id}" has a piece that isn't in the list: ${p.id}`);
  return catalog;
}

/** Nobody holds a phone closer to furniture than this to take a photo of the room, in cm. */
const TOO_CLOSE = 30;

/** Geometry helpers bound to a furniture catalogue, from catalogFor(). */
export function createFurniture(catalog) {
  const item = id => {
    const found = catalog[id];
    if (!found) throw new Error(`Unknown furniture: ${id}`);
    return found;
  };
  const sizeOf = p => {
    const { w, d, h } = item(p.id).size;
    return { w: p.w || w, d: p.d || d, h: p.h || h };
  };
  /** How many times bigger than the catalogue a piece is, along x, y and z. */
  const scaleOf = p => {
    const own = sizeOf(p);
    const { w, d, h } = item(p.id).size;
    return [own.w / w, own.h / h, own.d / d];
  };
  const scaleBox = (b, [sx, sy, sz]) => [
    b[0] * sx,
    b[1] * sx,
    b[2] * sy,
    b[3] * sy,
    b[4] * sz,
    b[5] * sz,
    b[6],
  ];
  /** What to call a piece on screen: its own name, or "Wardrobe", "Wardrobe 2". */
  const nameOf = p => {
    const n = /^-(\d+)$/.exec(keyOf(p).slice(p.id.length));
    return p.name || item(p.id).name + (n ? ` ${n[1]}` : '');
  };
  const halfOf = p => {
    const { w, d } = sizeOf(p);
    return turns(p.rot) % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
  };
  const footprint = p => {
    const [a, b] = halfOf(p);
    return [p.x - a, p.x + a, p.z - b, p.z + b];
  };
  /** A clearance zone such as { side: 'x-', depth: 45, from: -60, to: 60 }, measured out from the piece's edge. */
  const zoneRect = (p, zone) => {
    const { w, d } = sizeOf(p);
    const alongX = zone.side[0] === 'z';
    const stretch = scaleOf(p)[alongX ? 0 : 2];
    const from = zone.from === undefined ? -(alongX ? w : d) / 2 : zone.from * stretch;
    const to = zone.to === undefined ? (alongX ? w : d) / 2 : zone.to * stretch;
    const near = (alongX ? d : w) / 2;
    const [a, b] = zone.side[1] === '+' ? [near, near + zone.depth] : [-near - zone.depth, -near];
    return turnRect(alongX ? [from, to, a, b] : [a, b, from, to], p.x, p.z, p.rot);
  };
  /** Which room direction the piece's back faces, or null if it can stand anywhere. */
  const backVector = p => (item(p.id).back ? turnVector(SIDES[item(p.id).back], p.rot) : null);
  /** All solid and porous boxes of a layout, in room coordinates and scaled to any custom size. */
  const boxes = layout =>
    layout.flatMap(p => {
      const { solid = [], porous = [] } = item(p.id);
      const scale = scaleOf(p);
      return [...solid, ...porous].map(b => placeBox(scaleBox(b, scale), p.x, p.z, p.rot));
    });
  /** The pieces that stand right where a photo was taken. All that can be seen from there is one of their sides. */
  const hiding = (layout, [x, y, z]) => {
    const beyond = (v, from, to) => Math.max(from - v, 0, v - to);
    return layout.filter(p =>
      boxes([p]).some(
        ([x0, x1, y0, y1, z0, z1]) =>
          Math.hypot(beyond(x, x0, x1), beyond(y, y0, y1), beyond(z, z0, z1)) < TOO_CLOSE,
      ),
    );
  };
  /**
   * Where people sit or lie: [{ id, kind, piece, label, estimate, box }] in room coordinates.
   * The id is the kind (pillow) for the first piece that has one, and kind@piece (pillow@bed-2) for the rest.
   */
  const probes = layout => {
    const seen = new Set();
    return layout.flatMap(p => {
      const [sx, , sz] = scaleOf(p);
      return Object.entries(item(p.id).probes || {}).map(([kind, { label, estimate, box }]) => {
        const first = !seen.has(kind);
        seen.add(kind);
        return {
          id: first ? kind : `${kind}@${keyOf(p)}`,
          kind,
          piece: keyOf(p),
          label: first && !p.name ? label : `${label}, ${p.name || nameOf(p).toLowerCase()}`,
          estimate,
          box: placeBox(scaleBox(box, [sx, 1, sz]), p.x, p.z, p.rot),
        };
      });
    });
  };
  return {
    catalog,
    item,
    sizeOf,
    scaleOf,
    nameOf,
    halfOf,
    footprint,
    zoneRect,
    backVector,
    boxes,
    hiding,
    probes,
  };
}
