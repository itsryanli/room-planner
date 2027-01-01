import { describe, expect, it } from 'vitest';
import { withKeys } from '../src/pieces.js';
import { PRIORITIES, airScore } from '../src/priorities.js';
import { example, setup } from './helpers.js';

const { furniture, rules } = setup();

describe('several pieces of one kind', () => {
  it('gives each its own key and keeps the ones it has', () => {
    const keys = l => withKeys(l).map(p => p.key);
    expect(keys([{ id: 'bed' }, { id: 'bed' }, { id: 'desk' }])).toEqual(['bed', 'bed-2', 'desk']);
    expect(keys([{ id: 'bed' }, { id: 'bed' }, { id: 'bed', key: 'bed-2' }])).toEqual([
      'bed',
      'bed-3',
      'bed-2',
    ]);
  });

  it('names them', () => {
    const three = withKeys([
      { id: 'wardrobe' },
      { id: 'wardrobe' },
      { id: 'wardrobe', name: 'Guest wardrobe' },
    ]);
    expect(three.map(furniture.nameOf)).toEqual(['Wardrobe', 'Wardrobe 2', 'Guest wardrobe']);
    expect(three.map(rules.the)).toEqual(['The wardrobe', 'Wardrobe 2', 'Guest wardrobe']);
  });

  it('gives each its own measurements', () => {
    const layout = withKeys([
      { id: 'desk', x: 100, z: 300, rot: 0 },
      { id: 'desk', x: 200, z: 100, rot: 0, w: 290, d: 80 },
    ]);
    expect(layout.map(furniture.footprint)).toEqual([
      [27.5, 172.5, 270, 330],
      [55, 345, 60, 140],
    ]);
    const probes = furniture.probes(layout);
    expect(probes.map(p => [p.id, p.label])).toEqual([
      ['chair', 'Desk chair'],
      ['chair@desk-2', 'Desk chair, desk 2'],
    ]);
    expect(probes.map(p => p.box[1] - p.box[0])).toEqual([65, 130]);
  });

  it('says so when a piece is bigger than the room', () => {
    const shelf = rules.clampInside({ id: 'bookcase', x: 170, z: 170, rot: 0, d: 400 });
    expect(rules.check([shelf]).checks.filter(c => !c.ok).map(c => c.text)).toContain('The bookcase is too big for the room'); // prettier-ignore
  });

  it('makes the air boxes as tall as the piece', () => {
    const low = { id: 'bookcase', x: 100, z: 100, rot: 0, h: 101 };
    expect(furniture.boxes([low])[0][3]).toBeCloseTo(239 / 2);
  });

  it('notices when a second wardrobe covers part of the first one’s doors', () => {
    const layout = withKeys([
      { id: 'wardrobe', x: 317, z: 200, rot: 0 },
      { id: 'wardrobe', x: 270, z: 262, rot: 2 },
    ]);
    const front = rules.check(layout).checks.find(c => c.key === 'front' && c.id === 'wardrobe');
    expect(front).toMatchObject({ ok: false, text: 'Wardrobe: something blocks the wardrobe doors' });
  });

  it('scores two beds by their average', () => {
    const { weights } = PRIORITIES.all;
    const two = { pillow: 0.5, bed: 1, chair: 2, 'pillow@bed-2': 1.5, 'bed@bed-2': 1 };
    expect(airScore(two, weights)).toBeCloseTo(airScore({ pillow: 1, bed: 1, chair: 2 }, weights));
  });

  it('places two desks one after the other, not in the same spot', () => {
    const size = { width: 500, length: 500, height: 285 };
    const big = setup({ ...example, size, fan: { ...example.fan, x: 250, z: 250 } });
    expect(big.rules.check(big.layoutFor(['desk', 'desk'], { tries: 1 })).overlaps).toEqual([]);
  });
});
