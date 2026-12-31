// Furniture geometry in plan view. Everything here is in centimetres.
//
// Room axes: x runs left to right, z runs from the top wall (z = 0) to the bottom wall, y is up.
// A placed piece is { id, x, z, rot, w?, d? }: x and z are the centre of its footprint, rot counts quarter
// turns counter-clockwise seen from above, and w/d override the catalogue size.
// Boxes are [x0, x1, y0, y1, z0, z1, drag?] and rectangles are [x0, x1, z0, z1].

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

/** Geometry helpers bound to a furniture catalogue (public/data/furniture.json). */
export function createFurniture(catalog) {
  const item = id => {
    const found = catalog[id];
    if (!found) throw new Error(`Unknown furniture: ${id}`);
    return found;
  };
  const sizeOf = p => ({ w: p.w || item(p.id).size.w, d: p.d || item(p.id).size.d });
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
    const from = zone.from ?? -(alongX ? w : d) / 2;
    const to = zone.to ?? (alongX ? w : d) / 2;
    const near = (alongX ? d : w) / 2;
    const [a, b] = zone.side[1] === '+' ? [near, near + zone.depth] : [-near - zone.depth, -near];
    return turnRect(alongX ? [from, to, a, b] : [a, b, from, to], p.x, p.z, p.rot);
  };
  /** Which room direction the piece's back faces, or null if it can stand anywhere. */
  const backVector = p => (item(p.id).back ? turnVector(SIDES[item(p.id).back], p.rot) : null);
  /** All solid and porous boxes of a layout, in room coordinates and scaled to any custom size. */
  const boxes = layout =>
    layout.flatMap(p => {
      const { size, solid = [], porous = [] } = item(p.id);
      const own = sizeOf(p);
      const sx = own.w / size.w;
      const sz = own.d / size.d;
      return [...solid, ...porous].map(b =>
        placeBox([b[0] * sx, b[1] * sx, b[2], b[3], b[4] * sz, b[5] * sz, b[6]], p.x, p.z, p.rot),
      );
    });
  /** Where people sit or lie: [{ key, label, box }] in room coordinates. */
  const probes = layout =>
    layout.flatMap(p =>
      Object.entries(item(p.id).probes || {}).map(([key, probe]) => ({
        key,
        label: probe.label,
        box: placeBox(probe.box, p.x, p.z, p.rot),
      })),
    );
  return { catalog, item, sizeOf, halfOf, footprint, zoneRect, backVector, boxes, probes };
}
