import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { findCameras } from '../src/photo/camera.js';
import { landmarksOf } from '../src/photo/landmarks.js';
import { example, seeded, wideRoom } from './helpers.js';

const RAD = Math.PI / 180;
const [LONG, SHORT] = [2016, 1512]; // px

/**
 * A made-up photo from corner 0 to 3, clockwise from the top left, held the way a person would. The camera is one of
 * three.js, so that the solver is not checked against its own idea of a camera.
 */
function shoot(room, corner, { lens = 13.4, random = seeded(corner), upright = false } = {}) {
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

/** Taps on everything that can be seen, `noise` px off: once on each spot, and twice on each edge between walls. */
function tap(room, { see }, { noise = 1, random = seeded(1) } = {}) {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const mark = (id, [x, y]) => ({ id, x: x + noise * gauss(), y: y + noise * gauss() });
  return Object.entries(landmarksOf(room)).flatMap(([id, { at, line }]) => {
    if (at) return see(at) ? [mark(id, see(at))] : [];
    if (!/^(ceiling|floor|edge)-/.test(id)) return [];
    const along = Array.from({ length: 41 }, (_, i) =>
      see(line[0].map((v, k) => v + ((line[1][k] - v) * i) / 40)),
    ).filter(Boolean);
    return along.length < 12 ? [] : [0.2, 0.8].map(part => mark(id, along[Math.floor(part * along.length)]));
  });
}

/** How far a found camera is from the real one, in cm and in degrees. */
function errorOf({ camera }, { position, yaw, pitch, roll }) {
  const turned = new THREE.Euler(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ');
  return {
    cm: camera.position.distanceTo(new THREE.Vector3(...position)),
    degrees: camera.quaternion.angleTo(new THREE.Quaternion().setFromEuler(turned)) / RAD,
  };
}

/** Four photos, one from each corner, and what was tapped in them. */
function photoSet(room, seed, { only = () => true, ...options } = {}) {
  const random = seeded(seed);
  const lens = options.lens ?? 12.5 + 3.5 * random();
  const shots = [0, 1, 2, 3].map(corner => shoot(room, corner, { ...options, lens, random }));
  const photos = shots.map(shot => ({
    ...shot,
    marks: tap(room, shot, { random, ...options }).filter(only),
  }));
  return { lens, photos, random };
}
const pick = (list, random) => list[Math.floor(list.length * random())];
const wrongOnes = cameras =>
  cameras.flatMap((c, j) => c.marks.filter(m => m.wrong).map(m => `${j} ${m.name}`));

describe('what can be marked', () => {
  const at = (room, id) => landmarksOf(room)[id]?.at;
  it('is where the room file says', () => {
    expect(at(example, 'ceiling-top-right')).toEqual([340, 285, 0]);
    expect(at(example, 'floor-bottom-left')).toEqual([0, 0, 350]);
    expect(at(example, 'window-1-upper-right')).toEqual([340, 210, 170]);
    expect(at(example, 'lamp-2')).toEqual([255, 285, 80]);
    expect(at(example, 'fan')).toEqual([170, 245, 180]);
    expect(landmarksOf(example)['edge-top-left'].line).toEqual([[0, 0, 0], [0, 285, 0]]); // prettier-ignore
  });

  it.each(['top', 'right', 'bottom', 'left'])('has left and right as seen from inside: %s wall', wall => {
    const room = { ...example, windows: [{ wall, from: 100, to: 200, sill: 90, head: 210 }] };
    const marks = landmarksOf(room);
    const camera = new THREE.PerspectiveCamera(90, 1, 1, 1e4);
    camera.position.set(170, 150, 175);
    const middle = { top: [170, 0], right: [340, 175], bottom: [170, 350], left: [0, 175] }[wall];
    camera.lookAt(middle[0], 150, middle[1]);
    camera.updateMatrixWorld();
    const across = id => new THREE.Vector3(...marks[id].at).project(camera).x;
    expect(across('window-1-lower-left')).toBeLessThan(across('window-1-lower-right'));
    expect(marks['window-1-left'].line[0]).toEqual([marks['window-1-lower-left'].at[0], 0, marks['window-1-lower-left'].at[2]]); // prettier-ignore
  });

  it('leaves out what nobody measured', () => {
    const { lamps, ...room } = example;
    const bare = { ...room, windows: [{ wall: 'right', from: 20, to: 170 }] };
    const ids = Object.keys(landmarksOf(bare)).filter(id => /lamp|door|window/.test(id));
    expect(ids).toEqual(
      ['door-left', 'door-lower-left', 'door-right', 'door-lower-right', 'window-1-left', 'window-1-right'], // prettier-ignore
    );
    expect(at({ ...room, door: { ...room.door, head: 203 } }, 'door-upper-left')).toEqual([90, 203, 350]);
  });
});

describe('where a photo was taken from', () => {
  it.each([
    ['the example room', example],
    ['a wide room', wideRoom],
  ])('comes back within 2 cm and 0.5 degrees with taps 1 px off: %s', (_, room) => {
    for (let seed = 1; seed <= 15; seed++) {
      const { photos, lens } = photoSet(room, seed);
      const cameras = findCameras(room, photos);
      expect(wrongOnes(cameras)).toEqual([]);
      expect(Math.abs(cameras[0].focal / lens - 1)).toBeLessThan(0.01);
      cameras.forEach((found, j) => {
        const { cm, degrees } = errorOf(photos[j], found);
        expect(cm, `seed ${seed}, photo ${j}`).toBeLessThan(2);
        expect(degrees, `seed ${seed}, photo ${j}`).toBeLessThan(0.5);
      });
    }
  });

  it('is exact when the taps are', () => {
    const { photos, lens } = photoSet(example, 3, { noise: 0 });
    const cameras = findCameras(example, photos);
    expect(cameras[0].focal).toBeCloseTo(lens, 3);
    cameras.forEach((found, j) => expect(errorOf(photos[j], found).cm).toBeLessThan(0.02));
  });

  it('works for any size of photo, held either way, with any phone lens', () => {
    for (const lens of [11, 16, 26]) {
      const { photos } = photoSet(wideRoom, 7, { lens });
      const upright = shoot(wideRoom, 2, { lens, upright: true });
      const marks = tap(wideRoom, upright).map(m => ({ ...m, x: m.x / 2, y: m.y / 2 }));
      const small = { ...upright, width: upright.width / 2, height: upright.height / 2, marks };
      const cameras = findCameras(wideRoom, [photos[0], small, photos[3]]);
      expect(Math.abs(cameras[0].focal / lens - 1)).toBeLessThan(0.02);
      [photos[0], small, photos[3]].forEach((photo, j) =>
        expect(errorOf(photo, cameras[j]).cm, `${lens} mm, photo ${j}`).toBeLessThan(6),
      );
    }
  });

  it('can be worked out from edges alone, for when furniture hides the corners', () => {
    const { photos } = photoSet(example, 5, { only: m => landmarksOf(example)[m.id].line });
    const cameras = findCameras(example, photos);
    cameras.forEach((found, j) => expect(errorOf(photos[j], found).cm).toBeLessThan(found.within));
  });

  it('comes with how far off it may be, which is less with more marks', () => {
    let right = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { photos, random } = photoSet(example, seed);
      const all = findCameras(example, photos);
      for (const photo of photos) {
        const left = [...photo.marks];
        photo.marks = Array.from({ length: 9 }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
      }
      findCameras(example, photos).forEach((found, j) => {
        right += errorOf(photos[j], found).cm < found.within;
        expect(found.within, `seed ${seed}, photo ${j}`).toBeGreaterThan(all[j].within);
      });
    }
    expect(right / 80).toBeGreaterThan(0.95);
  });

  it('is left open with too few marks, and the other photos are still found', () => {
    const { photos } = photoSet(example, 4);
    photos[1].marks = photos[1].marks.slice(0, 2);
    photos[2].marks = [];
    const cameras = findCameras(example, photos);
    expect(cameras.map(Boolean)).toEqual([true, false, false, true]);
    expect(errorOf(photos[3], cameras[3]).cm).toBeLessThan(2.5);
    expect(findCameras(example, [])).toEqual([]);
  });

  it('is not claimed to be known when the marks say nothing', () => {
    const { photos } = photoSet(example, 4);
    const same = { ...photos[0], marks: Array(5).fill(photos[0].marks[0]) };
    expect(findCameras(example, [same])[0].within).toBeGreaterThan(1000);
    const broken = { ...photos[0], marks: [...photos[0].marks, { id: 'fan', x: NaN, y: 5 }] };
    expect(findCameras(example, [broken])[0].within).toBe(Infinity);
  });

  it('does without marks on a window that is no longer in the room', () => {
    const { photos } = photoSet(example, 6);
    const cameras = findCameras({ ...example, windows: [] }, photos);
    expect(cameras.flatMap(c => c.marks).filter(m => m.id.startsWith('window'))).toEqual([]);
    cameras.forEach((found, j) => expect(errorOf(photos[j], found).cm).toBeLessThan(4));
  });
});

describe('a wrong tap', () => {
  /** Moves a tap to another landmark in the same photo, or to some other place at least 60 px away. */
  function spoil(photo, random) {
    const mark = pick(photo.marks.filter(m => landmarksOf(example)[m.id].at && m.id !== 'fan'), random); // prettier-ignore
    const other = pick(photo.marks.filter(m => Math.hypot(m.x - mark.x, m.y - mark.y) > 60), random); // prettier-ignore
    Object.assign(mark, { x: other.x, y: other.y });
    return landmarksOf(example)[mark.id].name;
  }

  it('is pointed out by name, and does not spoil the rest', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { photos, random } = photoSet(example, seed);
      const j = seed % 4;
      const name = spoil(photos[j], random);
      const cameras = findCameras(example, photos);
      expect(wrongOnes(cameras), `seed ${seed}`).toEqual([`${j} ${name}`]);
      expect(cameras[j].marks.find(m => m.wrong).off).toBeGreaterThan(40);
      cameras.forEach((found, k) =>
        expect(errorOf(photos[k], found).cm, `seed ${seed}, photo ${k}`).toBeLessThan(4),
      );
    }
  });

  it('is found in a photo by itself too', () => {
    let named = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const { photos, random } = photoSet(example, seed);
      const photo = photos[seed % 4];
      const name = spoil(photo, random);
      named += wrongOnes(findCameras(example, [photo])).join() === `0 ${name}`;
    }
    expect(named).toBeGreaterThanOrEqual(23);
  });

  it('is found when two are swapped', () => {
    const { photos } = photoSet(example, 9);
    const [a, b] = ['window-1-upper-left', 'window-1-upper-right'].map(id => photos[0].marks.find(m => m.id === id)); // prettier-ignore
    [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y];
    const cameras = findCameras(example, photos);
    expect(wrongOnes(cameras)).toEqual(['0 Window 1, upper left corner', '0 Window 1, upper right corner']);
  });

  it('is not blamed on a right one when the room was measured a bit off', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { photos, random } = photoSet(example, seed, { noise: 2 });
      const room = structuredClone(example);
      const off = () => 3 * (random() - 0.5); // up to 1.5 cm
      for (const [part, keys] of [
        [room.size, ['width', 'length', 'height']],
        [room.door, ['from', 'to']],
        [room.windows[0], ['from', 'to', 'sill', 'head']],
        [room.fan, ['x', 'z', 'bladeHeight']],
      ])
        // prettier-ignore
        for (const key of keys) part[key] += off();
      room.lamps = room.lamps.map(lamp => lamp.map(v => v + off()));
      expect(wrongOnes(findCameras(room, photos)), `seed ${seed}`).toEqual([]);
    }
  });
});

describe('a photo with something wrong as a whole', () => {
  it('is doubtful if it was marked with the plan turned round, and the others are still found', () => {
    const across = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
    for (let seed = 1; seed <= 4; seed++) {
      const photos = photoSet(example, seed).photos.slice(0, seed % 2 ? 2 : 4);
      for (const mark of photos[1].marks)
        if (/^(ceiling|floor|edge)-/.test(mark.id)) mark.id = mark.id.replace(/top|bottom|left|right/g, w => across[w]); // prettier-ignore
      findCameras(example, photos).forEach((found, j) => {
        if (j === 1) return expect(found.within, `seed ${seed}`).toBe(Infinity);
        expect(errorOf(photos[j], found).cm, `seed ${seed}, photo ${j}`).toBeLessThan(5);
        expect(found.within, `seed ${seed}, photo ${j}`).toBeLessThan(20);
      });
    }
  });

  it('is found by itself if it was taken with another lens, without blaming its marks', () => {
    const { photos } = photoSet(example, 5, { lens: 13 });
    const other = shoot(example, 2, { lens: 24 });
    photos[2] = { ...other, marks: tap(example, other) };
    const cameras = findCameras(example, photos);
    expect(wrongOnes(cameras)).toEqual([]);
    expect(Math.abs(cameras[2].focal / 24 - 1)).toBeLessThan(0.05);
    cameras.forEach((found, j) => expect(errorOf(photos[j], found).cm, `photo ${j}`).toBeLessThan(10));
  });
});
