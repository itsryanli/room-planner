import { readFileSync } from 'node:fs';
import * as THREE from 'three';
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

const RAD = Math.PI / 180;
const [LONG, SHORT] = [2016, 1512]; // px

/**
 * A made-up photo from corner 0 to 3, clockwise from the top left, held the way a person would. The camera is one of
 * three.js, so that the solver is not checked against its own idea of a camera.
 */
export function shoot(room, corner, { lens = 13.4, random = seeded(corner), upright = false } = {}) {
  const { width: w, length: l } = room.size;
  const between = (a, b) => a + (b - a) * random();
  const [atLeft, atTop] = [corner === 0 || corner === 3, corner < 2];
  const [width, height] = upright ? [SHORT, LONG] : [LONG, SHORT];
  const focal = (lens / Math.hypot(36, 24)) * Math.hypot(width, height);
  const fov = (2 * Math.atan(height / 2 / focal)) / RAD;
  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 1e4);
  const [fromX, fromZ] = [between(25, 70), between(25, 70)];
  camera.position.set(atLeft ? fromX : w - fromX, between(105, 165), atTop ? fromZ : l - fromZ);
  camera.lookAt(atLeft ? w : 0, between(80, 170), atTop ? l : 0);
  camera.rotateY(between(-12, 12) * RAD);
  camera.rotateZ(between(-4, 4) * RAD);
  camera.updateMatrixWorld();
  /** Where a place in the room is in the photo, in px, or null if it isn't in it. */
  const see = place => {
    const point = new THREE.Vector3(...place);
    if (point.clone().applyMatrix4(camera.matrixWorldInverse).z > -10) return null;
    point.project(camera);
    const [x, y] = [((point.x + 1) / 2) * width, ((1 - point.y) / 2) * height];
    return x > 10 && x < width - 10 && y > 10 && y < height - 10 ? [x, y] : null;
  };
  return { camera, width, height, see };
}
