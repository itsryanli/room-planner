import { describe, expect, it } from 'vitest';
import { options, seeded, sets, setup, wideRoom } from './helpers.js';

const { furniture, room, rules, search, bestSpots, layoutFor } = setup();
const failed = layout =>
  rules
    .check(layout)
    .checks.filter(c => !c.ok)
    .map(c => c.key);

describe('furniture geometry', () => {
  it('turns footprints counter-clockwise from above and keeps custom sizes', () => {
    const p = { id: 'bookcase', x: 100, z: 100, rot: 0 };
    expect(furniture.footprint(p)).toEqual([86, 114, 60, 140]);
    expect(furniture.footprint({ ...p, rot: 1 })).toEqual([60, 140, 86, 114]);
    expect(furniture.footprint({ ...p, w: 40, d: 60 })).toEqual([80, 120, 70, 130]);
  });
  it('comes back to the start after four turns', () => {
    const p = { id: 'desk', x: 150, z: 150, rot: 0 };
    expect(furniture.boxes([{ ...p, rot: 4 }])).toEqual(furniture.boxes([p]));
  });
});

describe('rules', () => {
  const bed = { id: 'bed', x: 170, z: 103, rot: 0 };
  it('passes a bed with space around it', () => expect(failed([bed])).toEqual([]));
  it('finds overlaps', () => {
    const c = rules.check([bed, { id: 'armchair', x: 170, z: 100, rot: 0 }]);
    expect(c.overlaps).toEqual([[0, 1]]);
    expect(c.ok).toBe(false);
  });
  it('keeps the door clear', () => {
    expect(failed([{ id: 'drawer-tower', x: 40, z: 320, rot: 0 }])).toContain('door');
  });
  it('wants wardrobes with their back to a wall', () => {
    expect(failed([{ id: 'wardrobe', x: 200, z: 200, rot: 0 }])).toContain('back');
  });
});

describe('search', () => {
  const start = (r, id) => sets[id].map(name => ({ id: name, x: r.w / 2, z: r.d / 2, rot: 0 }));

  it.each(Object.keys(options))('makes a clean starting layout for the preset: %s', id => {
    const layout = layoutFor(options[id].items, { tries: 5, random: seeded(3) });
    expect(rules.check(layout)).toMatchObject({ ok: true });
  });

  it.each(Object.keys(sets))('makes a starting layout with no problems: %s', id => {
    expect(
      rules.check(layoutFor(sets[id], { tries: 5, random: seeded(3) })).checks.filter(c => !c.ok),
    ).toEqual([]);
  });

  it('works in a room of another shape, with the door on the left', () => {
    const wide = setup(wideRoom);
    const layout = wide.layoutFor(sets['eight pieces'], { tries: 5, random: seeded(1) });
    expect(wide.rules.check(layout)).toMatchObject({ ok: true, overlaps: [] });
    for (const p of layout) {
      const [x0, x1, z0, z1] = wide.furniture.footprint(p);
      expect(Math.min(x0, z0)).toBeGreaterThan(-1.5);
      expect(x1).toBeLessThan(wide.room.w + 1.5);
      expect(z1).toBeLessThan(wide.room.d + 1.5);
    }
  });

  it('leaves locked pieces where they are', () => {
    const layout = start(room, 'six pieces');
    layout[1] = { id: 'desk', x: 166, z: 320, rot: 0 };
    const { layout: found } = search(layout, { random: seeded(5), iterations: 500 });
    expect(found[1]).toEqual(layout[1]);
  });

  it('suggests spots that add no problems', () => {
    const { layout } = search(start(room, 'six pieces'), { lock: [], random: seeded(2) });
    const spots = bestSpots(layout, 0, { score: () => 0 });
    for (const s of spots) expect(rules.check(s.layout).overlaps).toEqual([]);
  });
});
