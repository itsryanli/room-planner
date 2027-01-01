// What a room file can bring along: furniture and goals that only this room has.
import { describe, expect, it } from 'vitest';
import { catalogFor } from '../src/furniture.js';
import { airScore } from '../src/priorities.js';
import { prepareRoom, validateRoom } from '../src/room.js';
import { catalog, example, fans, setup } from './helpers.js';

const catTree = { name: 'Cat tree', size: { w: 60, d: 50, h: 170 } };
const own = (furniture, rest) => ({ ...example, furniture, ...rest });

describe('furniture of your own', () => {
  it('needs only a name and a size', () => {
    const { furniture, rules } = setup(own({ 'cat-tree': catTree }));
    const p = { id: 'cat-tree', x: 100, z: 100, rot: 1 };
    expect(furniture.item('cat-tree').group).toBe('Your own');
    expect(furniture.boxes([p])).toEqual([[75, 125, 0, 170, 70, 130, undefined]]);
    expect(rules.check([p, { id: 'bookcase', x: 100, z: 100, rot: 0 }]).overlaps).toEqual([[0, 1]]);
  });

  it('can have rules, such as staying clear of the fan', () => {
    const fan = {
      key: 'fan',
      fanClearance: 25,
      weight: 5,
      ok: 'The cat is safe',
      bad: 'The cat can reach the fan',
    };
    const { rules } = setup(own({ 'cat-tree': { ...catTree, checks: [fan] } }));
    const texts = (x, z) => rules.check([{ id: 'cat-tree', x, z, rot: 0 }]).checks.map(c => c.text);
    expect(texts(170, 180)).toContain('The cat can reach the fan');
    expect(texts(30, 30)).toContain('The cat is safe');
  });

  it('lets drawers open past the corner of a piece that is easy to move', () => {
    const stool = movable => ({ stool: { name: 'Stool', size: { w: 40, d: 40, h: 45 }, movable } });
    const layout = [
      { id: 'drawer-tower', x: 27, z: 100, rot: 0 },
      { id: 'stool', x: 76, z: 135, rot: 0 },
    ];
    const opens = movable =>
      setup(own(stool(movable)))
        .rules.check(layout)
        .checks.find(c => c.key === 'front').ok;
    expect([opens(true), opens(false)]).toEqual([true, false]);
  });

  it('can stop some of the air only, or take the place of a general piece', () => {
    const porous = [[-30, 30, 0, 170, -25, 25, 0.3]];
    const list = catalogFor(
      prepareRoom(own({ 'cat-tree': { ...catTree, porous }, desk: { ...catTree, name: 'My desk' } }), fans),
      catalog,
    );
    expect(list['cat-tree']).toMatchObject({ solid: [], porous });
    expect(list.desk.name).toBe('My desk');
    expect(catalog.desk.name).toBe('Desk');
  });

  it('explains what is missing', () => {
    expect(validateRoom(own({ 'cat-tree': { name: 'Cat tree' } })).join()).toMatch(/cat-tree.*size/);
    expect(validateRoom(own({}, { goals: { nap: { name: 'Nap' } } })).join()).toMatch(/nap.*weights/);
  });

  it('names the layout that asks for a piece nobody knows', () => {
    const pieces = [{ id: 'hammock', x: 100, z: 100, rot: 0 }];
    for (const summer of [pieces, { name: 'Summer', pieces }])
      expect(() => setup(own({}, { layouts: { summer } }))).toThrow(/summer.*hammock/);
  });
});

describe('goals of your own', () => {
  it('weigh the air where you say', () => {
    expect(airScore({ pillow: 1, sofa: 3 }, { sofa: 1 })).toBe(3);
    expect(airScore({ pillow: 1, sofa: 3 }, { sofa: 3, pillow: 1 })).toBe(2.5);
  });
});
