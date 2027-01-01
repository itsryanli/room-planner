// Finding good layouts: simulated annealing over positions and quarter turns, and the best spots for one piece.
import { overlaps } from './furniture.js';
import { keyOf, withKeys } from './pieces.js';
import { SEARCH_WALKWAY } from './rules.js';

const copy = layout => layout.map(p => ({ ...p }));

export function createSearch(room, furniture, rules) {
  const { w: W, d: D } = room;
  const { item, halfOf, footprint, backVector } = furniture;
  const { check, clampInside, pushBack } = rules;
  const cost = (layout, value) => check(layout, SEARCH_WALKWAY).penalty - value(layout);
  const locked = (layout, lock) => new Set(lock ?? layout.filter(p => item(p.id).anchored).map(keyOf));

  /**
   * @param {object[]} start any layout, even one where everything overlaps
   * @param {(layout) => number} value the part that is not about fitting, such as airflow. Larger is better.
   * @param {string[]} lock keys of the pieces that stay put. By default the pieces marked `anchored` in furniture.json.
   */
  function search(
    start,
    { value = () => 0, lock, iterations = 4500, random = Math.random, hot = 2.5, cold = 0.04 } = {},
  ) {
    const fixed = locked(start, lock);
    let current = copy(start);
    let currentCost = cost(current, value);
    let best = current;
    let bestCost = currentCost;
    const movable = current.map((_, i) => i).filter(i => !fixed.has(keyOf(current[i])));
    const anyOf = list => list[Math.floor(random() * list.length)];

    for (let n = 0; n < iterations && movable.length; n++) {
      const heat = hot * (cold / hot) ** (n / iterations);
      const reach = 70 * (heat / hot) + 6;
      const next = copy(current);
      const p = next[anyOf(movable)];
      const r = random();
      if (r < 0.62) {
        p.x += (random() - 0.5) * 2 * reach;
        p.z += (random() - 0.5) * 2 * reach;
      } else if (r < 0.78) {
        p.rot = (p.rot + 1 + Math.floor(random() * 3)) % 4;
      } else if (r < 0.9) {
        p.x = random() * W;
        p.z = random() * D;
        if (random() < 0.5) p.rot = Math.floor(random() * 4);
      } else {
        const q = next[anyOf(movable)];
        [p.x, p.z, q.x, q.z] = [q.x, q.z, p.x, p.z];
        clampInside(pushBack(q));
      }
      p.x = Math.round(p.x);
      p.z = Math.round(p.z);
      clampInside(pushBack(p));
      if (!backVector(p)) snapToWall(p, 8);
      const c = cost(next, value);
      if (c < currentCost || random() < Math.exp((currentCost - c) / heat)) {
        current = next;
        currentCost = c;
        if (c < bestCost) {
          bestCost = c;
          best = next;
        }
      }
    }
    best = tidy(best, value, fixed);
    return { layout: best, cost: cost(best, value), ...check(best, SEARCH_WALKWAY) };
  }

  function snapToWall(p, within) {
    const [a, b] = halfOf(p);
    if (p.x - a < within) p.x = a;
    if (W - p.x - a < within) p.x = W - a;
    if (p.z - b < within) p.z = b;
    if (D - p.z - b < within) p.z = D - b;
  }

  /** Close small useless gaps, against a wall or between two pieces side by side, if nothing gets worse. */
  function tidy(layout, value, fixed) {
    let current = copy(layout);
    let penalty = check(current, SEARCH_WALKWAY).penalty;
    let worth = value(current);
    for (let round = 0; round < 2; round++)
      for (let i = 0; i < current.length; i++) {
        if (fixed.has(keyOf(current[i]))) continue;
        const f = footprint(current[i]);
        const moves = [
          [-f[0], 0],
          [W - f[1], 0],
          [0, -f[2]],
          [0, D - f[3]],
        ];
        current.forEach((q, k) => {
          if (k === i) return;
          const g = footprint(q);
          if (f[2] < g[3] && f[3] > g[2]) moves.push([g[1] - f[0], 0], [g[0] - f[1], 0]);
          if (f[0] < g[1] && f[1] > g[0]) moves.push([0, g[3] - f[2]], [0, g[2] - f[3]]);
        });
        const limit = backVector(current[i]) ? 40 : 24;
        const useful = moves
          .filter(m => Math.hypot(...m) > 0.5 && Math.hypot(...m) < limit)
          .sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
        for (const [dx, dz] of useful) {
          const next = current.map((p, k) => (k === i ? { ...p, x: p.x + dx, z: p.z + dz } : p));
          const nextPenalty = check(next, SEARCH_WALKWAY).penalty;
          const nextWorth = value(next);
          if (nextPenalty > penalty + 0.01 || nextWorth < worth - 0.08) continue;
          current = next;
          penalty = nextPenalty;
          worth = nextWorth;
          break;
        }
      }
    return current;
  }

  /**
   * The best places for one piece while everything else stays put.
   * @param {number} allow how many new problems a spot may cause (0 for clean spots only)
   * @param {(layout) => number} score larger is better
   */
  function bestSpots(layout, i, { allow = 0, score, count = 3, step = 11 }) {
    const piece = layout[i];
    const id = c => c.key + c.id;
    const already = new Set(
      check(layout.filter((_, k) => k !== i))
        .checks.filter(c => !c.ok)
        .map(id),
    );
    const others = layout.filter((_, k) => k !== i).map(footprint);
    const found = [];
    for (let rot = 0; rot < 4; rot++) {
      const [a, b] = halfOf({ ...piece, rot });
      if (2 * a > W || 2 * b > D) continue;
      const nx = Math.max(1, Math.round((W - 2 * a) / step));
      const nz = Math.max(1, Math.round((D - 2 * b) / step));
      const back = backVector({ ...piece, rot });
      for (let j = 0; j <= nz; j++)
        for (let k = 0; k <= nx; k++) {
          if (back && (back[0] > 0 ? k < nx : back[0] < 0 ? k : back[1] > 0 ? j < nz : j)) continue;
          const spot = { ...piece, rot, x: a + ((W - 2 * a) * k) / nx, z: b + ((D - 2 * b) * j) / nz };
          const f = footprint(spot);
          if (overlaps(f, room.doorSwing, 2) || others.some(o => overlaps(f, o, 1))) continue; // cheap test first
          const next = layout.map((p, n) => (n === i ? spot : p));
          const c = check(next);
          const fresh = c.checks.filter(q => !q.ok && !already.has(id(q)));
          if (c.overlaps.length || fresh.length > allow) continue;
          if (fresh.some(q => ['door', 'fan', 'back'].includes(q.key))) continue; // never suggest these
          found.push({ ...spot, layout: next, score: score(next) - (allow ? 0.12 : 0.02) * c.penalty });
        }
    }
    found.sort((p, q) => q.score - p.score);
    const picked = [];
    for (const spot of found) {
      if (picked.length === count) break;
      const apart = o => Math.hypot(o.x - spot.x, o.z - spot.z);
      if (picked.every(o => apart(o) > 75 || (o.rot % 2 !== spot.rot % 2 && apart(o) > 40)))
        picked.push(spot);
    }
    return picked;
  }

  /**
   * A layout for a list of furniture, from nothing. An entry is an id, or { id, name?, w?, d?, h? }.
   * Anchored pieces (desks) are placed first, one after the other, where they break the fewest rules, which
   * puts them by the socket. The rest is searched `tries` times and the best kept.
   */
  function layoutFor(items, { tries = 3, ...settings } = {}) {
    const start = withKeys(
      items.map(i => ({ ...(typeof i === 'string' ? { id: i } : i), x: W / 2, z: D / 2, rot: 0 })),
    );
    const placed = [];
    for (const p of start.filter(q => item(q.id).anchored)) {
      let least = Infinity;
      for (let rot = 0; rot < 4; rot++)
        for (let k = 0; k <= 24; k++) {
          const q = clampInside(pushBack({ ...p, rot, x: (W * k) / 24, z: (D * k) / 24 }));
          const { penalty } = check([...placed, q]);
          if (penalty >= least) continue;
          least = penalty;
          Object.assign(p, q);
        }
      placed.push(p);
    }
    const found = Array.from({ length: tries }, () => search(start, settings));
    return found.sort((a, b) => a.cost - b.cost)[0].layout;
  }

  return { search, bestSpots, layoutFor };
}
