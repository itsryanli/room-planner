import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { prepareRoom } from '../src/room.js';
import { createSunView } from '../src/scene/sunview.js';
import { openParts, sunDirection, sunlitBy } from '../src/sun.js';
import { example, fans } from './helpers.js';

const window = (wall, more) => ({ wall, from: 90, to: 240, sill: 90, head: 210, ...more });
const roomWith = windows => prepareRoom({ ...example, windows }, fans);
/** The sun 5 to 70 degrees high, at most 60 degrees to the side of a wall. */
const suns = facing =>
  [5, 20, 35, 50, 70].flatMap(altitude =>
    [-60, -30, 0, 30, 60].map(aside => sunDirection({ altitude, bearing: facing + aside }, 0)),
  );

describe('the light in the picture', () => {
  // the unseen walls stand a bit behind the ones on screen, so the edge of the light can be a few cm off
  const grown = (o, cm) => ({
    ...o, from: o.from - cm, to: o.to + cm, sill: o.sill - cm, head: o.head + cm, roofHeight: o.roofHeight + cm,
  }); // prettier-ignore
  const SLACK = 8;

  it.each([
    ['top', 0, {}],
    ['right', 90, {}],
    ['bottom', 180, {}],
    ['left', 270, {}],
    ['right', 90, { sill: 0 }],
    ['right', 90, { roof: 120, roofHeight: 230 }],
  ])('falls where the hours say: %s wall, %i degrees, %o', (wall, facing, more) => {
    const room = roomWith([window(wall, more)]);
    const openings = openParts(room);
    const view = createSunView(room);
    const ray = new THREE.Raycaster();
    let sunny = 0;
    for (const direction of suns(facing)) {
      view.set(direction);
      view.group.updateMatrixWorld(true);
      for (let x = 13; x < room.w; x += 40)
        for (let z = 13; z < room.d; z += 40)
          for (const y of [1, 60, 140]) {
            const lit = cm => sunlitBy([x, y, z], direction, openings.map(o => grown(o, cm)), room.size) >= 0; // prettier-ignore
            if (lit(-SLACK) !== lit(SLACK)) continue; // too close to an edge to say
            ray.set(new THREE.Vector3(x, y, z).divideScalar(100), new THREE.Vector3(...direction));
            expect(!ray.intersectObjects(view.group.children).length, `${[x, y, z, direction]}`).toBe(lit(0));
            sunny += lit(0);
          }
    }
    expect(sunny).toBeGreaterThan(40);
  });
});
