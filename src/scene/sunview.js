// The sun, for the room in daylight. It comes in through the windows and casts real shadows.
// The walls in shell.js can only be seen from inside and stop no light, so this adds unseen ones that do.
import * as THREE from 'three';
import { WALLS, stripAt } from '../room.js';
import { litUpTo, openParts } from '../sun.js';
import { wallGeometry } from './shell.js';

const BACK = 2; // cm between the two. In one plane, the shadow of the wall would put stripes on furniture against it.
const clamp = v => Math.max(0, Math.min(1, v));

export function createSunView(room) {
  const group = new THREE.Group();
  group.visible = false;
  const middle = new THREE.Vector3(room.w, room.h, room.d).divideScalar(200);
  const reach = middle.length() + 0.2; // to just past the corners
  const sun = new THREE.DirectionalLight();
  sun.target.position.copy(middle);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.008;
  const view = { left: -reach, right: reach, top: reach, bottom: -reach, near: 0, far: 2 * reach };
  Object.assign(sun.shadow.camera, view);
  group.add(sun, sun.target);

  const unseen = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const block = geometry => {
    const mesh = new THREE.Mesh(geometry, unseen);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  const slab = (x0, x1, y0, y1, z0, z1) => {
    const size = [x1 - x0, y1 - y0, z1 - z0].map(v => Math.abs(v) / 100);
    const mesh = block(new THREE.BoxGeometry(...size));
    mesh.position.set((x0 + x1) / 200, (y0 + y1) / 200, (z0 + z1) / 200);
    return mesh;
  };
  /** A slab behind a part of a wall, `depth` cm thick. */
  const behind = (wall, from, to, y0, y1, depth = BACK) => {
    const [x0, x1, z0, z1] = stripAt(room.size, wall, from, to, -depth);
    return slab(x0, x1, y0, y1, z0, z1);
  };

  const windows = openParts({ windows: room.windows.map(w => ({ ...w, curtains: false })) });
  for (const wall of WALLS) {
    const holes = windows.filter(o => o.wall === wall);
    block(wallGeometry(room, wall, holes, { past: 5, back: BACK })); // past the corners, so no light slips in
  }
  slab(-5, room.w + 5, room.h + BACK, room.h + BACK, -5, room.d + 5);
  for (const { wall, from, to, sill, head } of windows) {
    behind(wall, from, from, sill, head);
    behind(wall, to, to, sill, head);
    behind(wall, from, to, sill, sill);
    behind(wall, from, to, head, head);
  }
  // a roof outside shades a window from the top down, like a blind
  const blinds = windows
    .filter(o => o.roof)
    .map(o => ({ ...o, blind: behind(o.wall, o.from, o.to, o.sill, o.head) }));

  return {
    group,
    /**
     * @param {number[]} direction towards the sun, from src/sun.js
     * @returns {{ level: number, sky: THREE.Color }} how bright the room is, and the colour outside
     */
    set(direction) {
      const altitude = (Math.asin(direction[1]) * 180) / Math.PI;
      const day = clamp((altitude + 5) / 17);
      const high = clamp(altitude / 25);
      sun.position
        .set(...direction)
        .multiplyScalar(reach)
        .add(middle);
      sun.intensity = altitude > -1 ? 16 * Math.min(1, Math.max(0, altitude) / 9 + 0.15) : 0;
      sun.color.setRGB(1, 0.6 + 0.3 * high, 0.3 + 0.46 * high);
      for (const { blind, sill, head, ...opening } of blinds) {
        const shade = head - Math.max(sill, litUpTo({ head, ...opening }, direction));
        blind.scale.y = shade / (head - sill);
        blind.position.y = (head - shade / 2) / 100;
      }
      const sky = new THREE.Color(
        0.1 + 0.72 * day,
        0.12 + 0.68 * day * (0.86 + 0.14 * high),
        0.17 + 0.62 * day * (0.7 + 0.3 * high),
      );
      return { level: 0.02 + day, sky };
    },
  };
}
