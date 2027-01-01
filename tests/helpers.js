import { readFileSync } from 'node:fs';
import { catalogFor, createFurniture } from '../src/furniture.js';
import { prepareRoom } from '../src/room.js';
import { createRules } from '../src/rules.js';
import { createSearch } from '../src/search.js';

const json = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));

export const catalog = json('public/data/furniture.json');
export const fans = json('public/data/fans.json');
export const options = json('public/data/layout-options.json');
export const example = json('public/rooms/example.json');
export const places = json('public/data/places.json');
export const wasm = () =>
  new WebAssembly.Module(readFileSync(new URL('../src/air/lbm.wasm', import.meta.url)));

const storage = ['wardrobe', 'drawer-tower', 'ladder-shelf', 'bookcase'];
/** Fuller rooms than the ones the app offers to start from. */
export const sets = {
  'six pieces': ['bed', 'desk', ...storage],
  'eight pieces': ['bed', 'desk', ...storage, 'armchair', 'chest-of-drawers'],
};

/** A room quite unlike the example: wide, door on the left, window at the top. */
export const wideRoom = {
  name: 'Wide test room',
  size: { width: 420, length: 300, height: 260 },
  door: { wall: 'left', from: 200, to: 285, hinge: 'to' },
  windows: [{ wall: 'top', from: 120, to: 300, sill: 80, head: 200, curtains: true }],
  socket: { wall: 'right', at: 60 },
  fan: { model: 'generic-48', x: 210, z: 150, bladeHeight: 228 },
};

export function setup(raw = example) {
  const room = prepareRoom(raw, fans);
  const furniture = createFurniture(catalogFor(room, catalog));
  const rules = createRules(room, furniture);
  return { furniture, room, rules, ...createSearch(room, furniture, rules) };
}

/** Repeatable random numbers (mulberry32). */
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
