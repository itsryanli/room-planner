// The 3D room as a photo sees it.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { findCameras } from '../src/photo/camera.js';
import { landmarksOf } from '../src/photo/landmarks.js';
import { prepareRoom } from '../src/room.js';
import { matchPhoto } from '../src/scene/photoview.js';
import { buildShell } from '../src/scene/shell.js';
import { example, fans, setup, shoot, wideRoom } from './helpers.js';

describe('the room seen through a photo', () => {
  it.each([
    ['held sideways', example, false],
    ['held upright', wideRoom, true],
  ])('has everything where the photo has it, %s', (_, room, upright) => {
    const photos = [0, 1, 2, 3].map(corner => {
      const shot = shoot(room, corner, { upright });
      const spots = Object.entries(landmarksOf(room)).filter(([, { at }]) => at && shot.see(at));
      const seen = spots.map(([id, { at }]) => ({ id, at, place: shot.see(at) }));
      return { ...shot, seen, marks: seen.map(({ id, place: [x, y] }) => ({ id, x, y })) };
    });
    findCameras(room, photos).forEach((found, j) => {
      const { width, height, seen } = photos[j];
      const camera = new THREE.PerspectiveCamera();
      matchPhoto(camera, { ...found, width, height });
      camera.updateMatrixWorld();
      expect(seen.length).toBeGreaterThan(3);
      for (const { at, place } of seen) {
        const { x, y, z } = new THREE.Vector3(...at).divideScalar(100).project(camera);
        expect(Math.abs(z)).toBeLessThan(1); // in front of it
        expect(((x + 1) / 2) * width).toBeCloseTo(place[0], 0);
        expect(((1 - y) / 2) * height).toBeCloseTo(place[1], 0);
      }
    });
  });

  it('has a closed door, and none at all from the doorway', () => {
    const room = prepareRoom(wideRoom, fans); // its door is on the left
    const shell = buildShell(room, { tile: new THREE.Texture(), linen: new THREE.Texture() });
    /** How far someone at `from` sees on the way to `to`, in cm. */
    const clear = (from, to) => {
      shell.setEye(from);
      shell.group.updateMatrixWorld(true);
      const [a, b] = [from, to].map(p => new THREE.Vector3(...p).divideScalar(100));
      const ray = new THREE.Raycaster(a, b.sub(a).normalize());
      const [hit] = ray.intersectObjects(shell.group.children.filter(o => o.visible));
      return hit.distance * 100;
    };
    const door = (room.door.from + room.door.to) / 2;
    expect(clear([100, 120, door], [0, 120, door])).toBeCloseTo(99.5, 1);
    expect(clear([-60, 120, door], [room.w, 120, door])).toBeCloseTo(room.w + 60, 1);
    // right behind the hinge, where the open door would be in the way
    expect(clear([20, 120, 295], [room.w, 120, 20])).toBeGreaterThan(300);
  });
});

describe('furniture where a photo was taken', () => {
  const { furniture } = setup();
  const hiding = (...layout) => furniture.hiding(layout, [45, 140, 45]).map(p => p.id);

  it('hides the room if it is right in front of the camera', () => {
    expect(hiding({ id: 'wardrobe', x: 23, z: 46, rot: 0 })).toEqual(['wardrobe']); // around it
    expect(hiding({ id: 'bookcase', x: 85, z: 45, rot: 0 })).toEqual(['bookcase']); // 26 cm away
  });

  it('does not if it is lower or further away', () => {
    expect(hiding({ id: 'plain-bed', x: 52, z: 104, rot: 0 })).toEqual([]);
    expect(hiding({ id: 'chest-of-drawers', x: 42, z: 24, rot: 0 })).toEqual([]);
    expect(hiding({ id: 'wardrobe', x: 130, z: 46, rot: 0 })).toEqual([]);
  });
});
