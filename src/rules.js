// Does a layout work? Overlaps, doors, drawers, walkways and fan safety, driven by the checks in furniture.json.
import { overlaps } from './furniture.js';
import { keyOf } from './pieces.js';
import { stripAt } from './room.js';

/** Narrowest walkway that counts as clear, cm. The search asks for a little more so results are not borderline. */
export const WALKWAY = 46;
export const SEARCH_WALKWAY = 50;

const CELL = 6; // cm, for the walking grid

export function createRules(room, furniture) {
  const { item, sizeOf, nameOf, footprint, zoneRect, backVector } = furniture;
  const { w: W, d: D, fan } = room;
  const inside = (r, slack = 1) => r[0] > -slack && r[1] < W + slack && r[2] > -slack && r[3] < D + slack;
  const grow = (r, by) => [r[0] - by, r[1] + by, r[2] - by, r[3] + by];
  const area = (a, b) =>
    (Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) *
      Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2]))) /
    1e4;
  /** "The wardrobe", or just "Wardrobe 2" or "Guest wardrobe" when it has a name or number of its own. */
  const the = p => {
    const name = nameOf(p);
    return name === item(p.id).name ? `The ${name.toLowerCase()}` : name;
  };

  const nx = Math.ceil(W / CELL);
  const nz = Math.ceil(D / CELL);
  const blocked = new Uint8Array(nx * nz);
  const seen = new Uint8Array(nx * nz);
  const queue = new Int32Array(nx * nz);

  /** Flood-fill from the door for someone `body` cm wide. Returns canReach(rect). */
  function walkFrom(feet, body) {
    const radius = body / 2;
    blocked.fill(0);
    const block = (r, by) => {
      const x0 = Math.max(0, Math.ceil((r[0] - by) / CELL - 0.5));
      const x1 = Math.min(nx - 1, Math.floor((r[1] + by) / CELL - 0.5));
      const z0 = Math.max(0, Math.ceil((r[2] - by) / CELL - 0.5));
      const z1 = Math.min(nz - 1, Math.floor((r[3] + by) / CELL - 0.5));
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const px = (x + 0.5) * CELL;
          const pz = (z + 0.5) * CELL;
          const dx = Math.max(r[0] - px, 0, px - r[1]);
          const dz = Math.max(r[2] - pz, 0, pz - r[3]);
          if (dx * dx + dz * dz < by * by) blocked[z * nx + x] = 1;
        }
    };
    for (const f of feet) block(f, radius);
    for (const wall of [
      [-9, 0, 0, D],
      [W, W + 9, 0, D],
      [0, W, -9, 0],
      [0, W, D, D + 9],
    ])
      block(wall, radius - CELL);

    seen.fill(0);
    const start = Math.floor(room.entry[1] / CELL) * nx + Math.floor(room.entry[0] / CELL);
    if (blocked[start]) return () => false;
    let head = 0;
    let tail = 0;
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const k = queue[head++];
      const x = k % nx;
      for (const n of [x ? k - 1 : -1, x < nx - 1 ? k + 1 : -1, k - nx, k + nx]) {
        if (n < 0 || n >= blocked.length || blocked[n] || seen[n]) continue;
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
    const reached = seen.slice();
    return r => {
      const x0 = Math.max(0, Math.floor(r[0] / CELL));
      const x1 = Math.min(nx - 1, Math.floor(r[1] / CELL));
      const z0 = Math.max(0, Math.floor(r[2] / CELL));
      const z1 = Math.min(nz - 1, Math.floor(r[3] / CELL));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (reached[z * nx + x]) return true;
      return false;
    };
  }

  /** Is this zone inside the room and free of furniture? Skips piece number `self`, and the kinds in rule.ignore. */
  function isFree(rect, layout, feet, self, { ignore = [], slack = 3, pastMovable = false }) {
    return (
      inside(rect, 6) &&
      !feet.some(
        (f, i) =>
          i !== self &&
          !ignore.includes(layout[i].id) &&
          !(pastMovable && item(layout[i].id).movable) &&
          overlaps(f, rect, slack),
      )
    );
  }

  /** The clearance zones of one check, each with whether it is free. Also used to draw them. */
  function zonesOf(layout, piece, rule, feet = layout.map(footprint)) {
    const self = layout.indexOf(piece);
    return (rule.zones || []).map(zone => {
      const rect = zoneRect(piece, zone);
      return { rect, free: !rule.clear || isFree(rect, layout, feet, self, rule) };
    });
  }

  /**
   * Check a layout.
   * @returns {{ overlaps: [number, number][], checks: {key, id, ok, text}[], penalty: number, ok: boolean }}
   * overlaps holds index pairs, and penalty is what the search tries to bring to zero.
   */
  function check(layout, body = WALKWAY) {
    const feet = layout.map(footprint);
    const pairs = [];
    const checks = [];
    let penalty = 0;
    const add = (key, piece, ok, weight, good, bad) => {
      checks.push({ key, id: piece ? keyOf(piece) : null, ok, text: ok ? good : bad });
      if (!ok) penalty += weight;
    };
    /** With two wardrobes, say which one: "Wardrobe 2: something blocks the wardrobe doors". */
    const kinds = layout.map(p => p.id);
    const say = (p, text) =>
      p.name || kinds.indexOf(p.id) !== kinds.lastIndexOf(p.id)
        ? `${nameOf(p)}: ${text[0].toLowerCase()}${text.slice(1)}`
        : text;

    const occupied = layout.map(p => (item(p.id).occupies ? zoneRect(p, item(p.id).occupies) : null));
    for (let i = 0; i < feet.length; i++) {
      for (let j = i + 1; j < feet.length; j++)
        if (overlaps(feet[i], feet[j], 1)) {
          pairs.push([i, j]);
          penalty += 3 + 8 * area(feet[i], feet[j]);
        }
      occupied.forEach((zone, j) => {
        if (!zone || i === j || !overlaps(feet[i], zone, 2)) return;
        pairs.push([i, j]);
        penalty += 2 + 5 * area(feet[i], zone);
      });
      if (!inside(feet[i], 1.5)) {
        penalty += 6;
        checks.push({ key: 'inside', id: keyOf(layout[i]), ok: false, text: `${the(layout[i])} is too big for the room` }); // prettier-ignore
      }
    }

    const inDoor = feet.findIndex(f => overlaps(f, room.doorSwing, 2));
    const atDoor = layout[inDoor];
    add(
      'door',
      atDoor,
      !atDoor,
      4,
      'The door opens fully',
      atDoor && `${the(atDoor)} is in the way of the door`,
    );

    const canReach = walkFrom(feet, body);
    let withoutMovable = null;
    const canReachPast = rect => {
      if (canReach(rect)) return true;
      if (!layout.some(p => item(p.id).movable)) return false;
      withoutMovable ??= walkFrom(
        feet.filter((_, i) => !item(layout[i].id).movable),
        body,
      );
      return withoutMovable(rect);
    };

    layout.forEach((p, i) => {
      for (const rule of item(p.id).checks || []) {
        let ok = true;
        if (rule.zones) {
          const zones = zonesOf(layout, p, rule, feet);
          const pass = z => z.free && (!rule.reach || canReach(z.rect));
          ok = rule.need === 'all' ? zones.every(pass) : zones.some(pass);
        }
        if (rule.reachAround) {
          const around = grow(feet[i], rule.reachAround);
          ok &&= item(p.id).movable ? canReach(around) : canReachPast(around);
        }
        if (rule.fanClearance) {
          const dx = Math.max(feet[i][0] - fan.x, 0, fan.x - feet[i][1]);
          const dz = Math.max(feet[i][2] - fan.z, 0, fan.z - feet[i][3]);
          ok &&= Math.hypot(dx, dz) > fan.sweep / 2 + rule.fanClearance;
        }
        if (rule.nearProbe) {
          const spots = furniture.probes(layout).filter(q => q.kind === rule.nearProbe);
          if (!spots.length) continue;
          const reach = grow(feet[i], rule.within);
          ok &&= spots.some(({ box }) => overlaps(reach, [box[0], box[1], box[4], box[5]], 0));
        }
        if (rule.nearSocket) {
          if (!room.socket) continue;
          const at = stripAt(room.size, room.socket.wall, room.socket.at, room.socket.at, 1);
          ok &&= overlaps(grow(feet[i], rule.nearSocket), grow(at, 1));
        }
        add(rule.key, p, ok, rule.weight, say(p, rule.ok), say(p, rule.bad));
      }
      const back = backVector(p);
      if (back) {
        const f = feet[i];
        const gap = back[0] > 0 ? W - f[1] : back[0] < 0 ? f[0] : back[1] > 0 ? D - f[3] : f[2];
        if (gap > 4) penalty += 0.5 + gap / 60;
        if (gap > 8)
          checks.push({
            key: 'back',
            id: keyOf(p),
            ok: false,
            text: `${the(p)} should stand with its ${item(p.id).backName ?? 'back'} to a wall`,
          });
      }
    });

    if (room.windowStrips.length) {
      const inFront = layout.find(
        (p, i) =>
          item(p.id).tall &&
          room.windowStrips.some(s => sizeOf(p).h > s.sill && overlaps(feet[i], s.rect, 6)),
      );
      const windows = room.windowStrips.length > 1 ? 'a window' : 'the window';
      add('window', inFront, !inFront, 1.4, `Nothing tall blocks ${windows}`, inFront && `${the(inFront)} stands in front of ${windows}`); // prettier-ignore
    }
    return { overlaps: pairs, checks, penalty, ok: !pairs.length && checks.every(c => c.ok) };
  }

  /** Keep a piece inside the room. Changes and returns it. */
  function clampInside(p) {
    const [a, b] = furniture.halfOf(p);
    p.x = Math.min(W - a, Math.max(a, p.x));
    p.z = Math.min(D - b, Math.max(b, p.z));
    return p;
  }

  /** Push a piece's back against the wall it faces, if it has a back. */
  function pushBack(p) {
    const v = backVector(p);
    if (!v) return p;
    const [a, b] = furniture.halfOf(p);
    if (v[0]) p.x = v[0] > 0 ? W - a : a;
    else p.z = v[1] > 0 ? D - b : b;
    return p;
  }

  return { check, zonesOf, clampInside, pushBack, the };
}
