import { describe, expect, it } from 'vitest';
import { nextToFinger, startAim } from '../src/photo/aim.js';
import { cameraInCorner, findCameras, shapeIn } from '../src/photo/camera.js';
import {
  GOAL,
  adviceOn,
  judge,
  nextToMark,
  placesIn,
  roughCamera,
  stateOf,
  turnMarks,
} from '../src/photo/guide.js';
import { landmarksOf } from '../src/photo/landmarks.js';
import { example, seeded, shoot, wideRoom } from './helpers.js';

const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left']; // as shoot() counts them

/** Someone who marks what is asked for, 2 px off, and says so if it isn't in the photo or furniture hides it. */
function answer(room, photo, others = [], random = seeded(1)) {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const landmarks = landmarksOf(room);
  const asked = [];
  for (;;) {
    const [found] = findCameras(room, [photo, ...others]);
    const id = nextToMark(room, photo, roughCamera(room, photo, found));
    if (!id || (found && photo.marks.length >= GOAL)) return { asked, found };
    asked.push(id);
    const { at, line } = landmarks[id];
    const along = i => line[0].map((v, k) => v + ((line[1][k] - v) * i) / 40);
    const seen = (at ? [at] : Array.from({ length: 41 }, (_, i) => along(i))).map(photo.see).filter(Boolean);
    const place = seen[Math.floor(seen.length / 2)];
    if (!place || id.startsWith('floor')) photo.unseen.push(id);
    else photo.marks.push({ id, x: place[0] + 2 * gauss(), y: place[1] + 2 * gauss() });
  }
}
const photoFrom = (room, corner, options) => ({
  ...shoot(room, corner, options),
  corner: CORNERS[corner],
  marks: [],
  unseen: [],
});
const offBy = ({ camera }, { position }) =>
  Math.hypot(...position.map((v, i) => v - camera.position.getComponent(i)));

describe('the room drawn as a photo shows it', () => {
  it('has everything where three.js puts it', () => {
    for (const upright of [false, true]) {
      const photo = photoFrom(example, 3, { upright });
      const everything = Object.entries(landmarksOf(example)).filter(([, { at }]) => at && photo.see(at));
      photo.marks = everything.map(([id, { at }]) => ({ id, x: photo.see(at)[0], y: photo.see(at)[1] }));
      const [camera] = findCameras(example, [photo]);
      for (const [id, { at }] of everything) {
        const [[x, y]] = shapeIn(photo, camera, [at]);
        expect(Math.hypot(x - photo.see(at)[0], y - photo.see(at)[1]), id).toBeLessThan(0.2);
      }
    }
  });

  it('leaves out what is behind the camera, and cuts off what passes it', () => {
    const photo = { width: 2000, height: 1500 };
    const camera = { position: [200, 140, 200], yaw: 0, pitch: 0, roll: 0, focal: 14 }; // looks at the top wall
    expect(shapeIn(photo, camera, [[200, 140, 300]])).toEqual([]);
    expect(shapeIn(photo, camera, [[200, 140, 0]])).toEqual([[1000, 750]]);
    const [near, far] = shapeIn(photo, camera, [[300, 0, 400], [300, 0, 0]]); // prettier-ignore
    expect(far[0]).toBeGreaterThan(1000);
    expect(far[1]).toBeGreaterThan(750); // the floor is below the middle
    expect(near[0]).toBeGreaterThan(2000); // and the near end is out of the picture at the same side
    expect(near[1]).toBeGreaterThan(1500);
  });
});

describe('what to ask for in a photo', () => {
  it.each([0, 1, 2, 3])('starts with the ceiling corner across the room from corner %i', corner => {
    for (const upright of [false, true]) {
      const photo = photoFrom(wideRoom, corner, { upright });
      const camera = cameraInCorner(wideRoom.size, photo.corner);
      expect(nextToMark(wideRoom, photo, camera)).toBe(`ceiling-${CORNERS[(corner + 2) % 4]}`);
    }
  });

  it.each([
    ['the example room', example],
    ['a wide room', wideRoom],
  ])('is enough to find the camera, or to know that it is not, with few in vain: %s', (_, room) => {
    let vain = 0;
    let fits = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const random = seeded(seed);
      const photos = [0, 1, 2, 3].map(corner => photoFrom(room, corner, { random }));
      photos.forEach((photo, j) => {
        const { asked, found } = answer(room, photo, photos.slice(0, j), random);
        expect(new Set(asked).size).toBe(asked.length);
        expect(offBy(photo, found), `seed ${seed}, photo ${j}`).toBeLessThan(found.within);
        fits += stateOf(room, photo, found) === 'fits';
        vain += photo.unseen.length;
      });
    }
    expect(fits).toBeGreaterThanOrEqual(18); // of 20: two blank walls with furniture all along them say little
    expect(vain / 20).toBeLessThan(3);
  });

  it('is spread out, and mostly spots', () => {
    const photo = photoFrom(example, 3);
    answer(example, photo);
    const spots = photo.marks.filter(m => landmarksOf(example)[m.id].at);
    expect(spots.length).toBeGreaterThanOrEqual(5);
    expect(photo.marks.length).toBe(GOAL);
    for (const side of ['x', 'y']) {
      const places = photo.marks.map(m => m[side]);
      const size = side === 'x' ? photo.width : photo.height;
      expect(Math.max(...places) - Math.min(...places)).toBeGreaterThan(0.4 * size);
    }
  });

  it('ends when nothing is left', () => {
    const photo = photoFrom(example, 0);
    photo.unseen = Object.keys(landmarksOf(example));
    expect(nextToMark(example, photo, cameraInCorner(example.size, 'top-left'))).toBe(null);
  });

  it('can be shown in the photo: an edge over its length, and nothing for what is out of sight', () => {
    const photo = photoFrom(example, 3);
    const camera = cameraInCorner(example.size, photo.corner);
    const places = id => placesIn(photo, camera, landmarksOf(example)[id]);
    expect(places('ceiling-top-right')).toHaveLength(1);
    expect(places('edge-top-right').length).toBeGreaterThan(10);
    expect(places('edge-bottom-left')).toEqual([]); // the corner the camera is in
  });

  it('is no edge of which only the end is in the photo', () => {
    const photo = { width: 2000, height: 1500 };
    const from = z => ({ position: [200, 140, z], yaw: 0, pitch: 0, roll: 0, focal: 14 }); // looks at the top wall
    const places = z => placesIn(photo, from(z), landmarksOf(example)['ceiling-right']);
    expect(places(300).length).toBeGreaterThan(4);
    expect(places(200)).toEqual([]);
  });
});

describe('another drawing', () => {
  it('takes the marks along', () => {
    const marks = ['ceiling-top-right', 'edge-top-left', 'floor-bottom-right', 'ceiling-top', 'door-left', 'fan'].map(id => ({ id, x: 1, y: 2 })); // prettier-ignore
    const ids = (from, to) => turnMarks(marks, from, to).map(m => m.id);
    expect(ids('bottom-left', 'top-left')).toEqual(['ceiling-bottom-right', 'edge-top-right', 'floor-bottom-left', 'ceiling-right', 'door-left', 'fan']); // prettier-ignore
    expect(ids('bottom-left', 'top-right')).toEqual(['ceiling-bottom-left', 'edge-bottom-right', 'floor-top-left', 'ceiling-bottom', 'door-left', 'fan']); // prettier-ignore
    for (const from of CORNERS)
      for (const to of CORNERS) {
        expect(turnMarks(turnMarks(marks, from, to), to, from)).toEqual(marks);
        for (const { id } of turnMarks(marks, from, to)) expect(landmarksOf(example)[id], id).toBeTruthy();
      }
  });

  it.each(['top-left', 'bottom-right', 'bottom-left'])(
    'is offered if the one from the %s was wrong',
    corner => {
      const photo = photoFrom(example, 1);
      answer(example, photo);
      const mixedUp = { ...photo, corner, marks: turnMarks(photo.marks, photo.corner, corner) };
      const [found] = judge(example, [mixedUp]);
      expect(['misfit', 'wrong']).toContain(stateOf(example, mixedUp, found));
      expect(found.better).toBe(photo.corner);
      expect(adviceOn(example, [mixedUp], [found], 0)).toBe('Your marks fit another drawing better.');
      const again = { ...photo, marks: turnMarks(mixedUp.marks, corner, found.better) };
      expect(offBy(photo, judge(example, [again])[0])).toBeLessThan(15);
    },
  );

  it('is not offered because of a wrong mark', () => {
    for (const corner of [0, 1, 2, 3]) {
      const photo = photoFrom(example, corner);
      answer(example, photo);
      photo.marks[2].x += photo.marks[2].x < 1000 ? 200 : -200;
      const [found] = judge(example, [photo]);
      expect(found.better, photo.corner).toBe(undefined);
    }
  });
});

describe('what it says about a photo', () => {
  const say = (photos, j = 0) => {
    const cameras = findCameras(example, photos);
    return [stateOf(example, photos[j], cameras[j]), adviceOn(example, photos, cameras, j)];
  };
  const marked = (corner, seed = corner) => {
    const photo = photoFrom(example, corner, { random: seeded(seed) });
    answer(example, photo, [], seeded(seed));
    return photo;
  };

  it('counts the marks until there are enough', () => {
    const photo = marked(3);
    const some = { ...photo, marks: photo.marks.slice(0, 3) };
    expect(say([{ ...photo, marks: [] }])).toEqual(['few', '']);
    expect(say([some])).toEqual(['few', '3 of 8 marks.']);
    expect(say([{ ...photo, marks: photo.marks.slice(0, 6) }])).toEqual(['few', '6 of 8 marks. They fit so far.']); // prettier-ignore
  });

  it('says where the camera was, from the nearest walls', () => {
    const photo = marked(3);
    const [state, text] = say([photo]);
    expect(state).toBe('fits');
    const [, left, bottom, up] = text.match(/(\d+) cm from the left wall and (\d+) cm from the bottom wall, and held the phone (\d+) cm up/).map(Number); // prettier-ignore
    const { x, y, z } = photo.camera.position;
    expect(Math.abs(left - x)).toBeLessThan(15);
    expect(Math.abs(bottom - (350 - z))).toBeLessThan(15);
    expect(Math.abs(up - y)).toBeLessThan(15);
  });

  it('says so when it was outside, in the doorway', () => {
    const photo = marked(3);
    const [found] = findCameras(example, [photo]);
    const text = adviceOn(example, [photo], [{ ...found, position: [60, 140, 391] }], 0);
    expect(text).toContain('You stood 60 cm from the left wall and 41 cm outside the bottom wall');
  });

  it('asks for a look at the lines if no door or window was marked', () => {
    const photo = marked(3);
    const isOpening = ({ id }) => /^(door|window)/.test(id);
    photo.marks = photo.marks.filter(m => !isOpening(m));
    photo.unseen = Object.keys(landmarksOf(example)).filter(id => isOpening({ id }));
    answer(example, photo);
    expect(photo.marks.some(isOpening)).toBe(false);
    expect(say([photo])).toEqual(['fits', 'It fits, but you marked no door or window. If the lines don’t follow them, pick another drawing.']); // prettier-ignore
  });

  it('waits with what it says until the camera is known', () => {
    const photo = marked(3);
    expect(adviceOn(example, [photo], [undefined], 0)).toBe('8 of 8 marks.');
    expect(adviceOn(example, [photo], [null], 0)).toBe('That is not enough to go by. Mark something else.');
  });

  it('names a wrong mark', () => {
    const photo = marked(3);
    const mark = photo.marks.find(m => m.id.startsWith('window'));
    mark.x += 150;
    const { name } = landmarksOf(example)[mark.id];
    expect(say([photo])).toEqual(['wrong', `“${name}” looks wrong. Move it, or remove it if you can’t see it well.`]); // prettier-ignore
  });

  it('asks to measure again what is wrong in several photos', () => {
    const room = structuredClone(example);
    room.windows[0].head = 240; // it is 210
    const photos = [0, 2, 3].map(corner => marked(corner, corner + 5));
    for (const photo of photos)
      for (const id of ['window-1-upper-left', 'window-1-upper-right', 'window-1-lower-left']) {
        const place = photo.see(landmarksOf(example)[id].at);
        photo.marks = photo.marks.filter(m => m.id !== id);
        if (place) photo.marks.push({ id, x: place[0], y: place[1] });
      }
    const cameras = findCameras(room, photos);
    const said = photos.map((_, j) => adviceOn(room, photos, cameras, j));
    expect(said.filter(text => /window 1, upper .* looks wrong in more than one photo\. Measure/i.test(text)).length).toBeGreaterThan(1); // prettier-ignore
  });

  it('does not call it a fit if the camera could be anywhere', () => {
    const photo = marked(3);
    const [camera] = findCameras(example, [photo]);
    expect(stateOf(example, photo, { ...camera, within: 40 })).toBe('rough');
    expect(stateOf(example, photo, { ...camera, within: 5436 })).toBe('misfit');
  });

  it('doubts the whole photo if most of it is off', () => {
    const photo = marked(2);
    const random = seeded(3);
    for (const mark of photo.marks) [mark.x, mark.y] = [2016 * random(), 1512 * random()];
    const [state, text] = say([photo]);
    expect(state).toBe('misfit');
    expect(text).toMatch(/don’t fit together/);
  });
});

describe('a finger on the photo', () => {
  const size = [360, 270];
  /** Moves from a to b in a straight line, at a speed in px per ms. Returns when it is there. */
  const drag = (aim, a, b, speed, start) => {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / speed / 10);
    for (let i = 1; i <= steps; i++)
      aim.move(
        a.map((v, k) => v + ((b[k] - v) * i) / steps),
        start + 10 * i,
      );
    return start + 10 * steps;
  };
  const near = ([x, y], [u, v], limit) => expect(Math.hypot(x - u, y - v)).toBeLessThan(limit);

  it('puts the mark where it taps, also close to where the mark was', () => {
    expect(startAim([100, 80], 0, { size }).end(90)).toEqual([100, 80]);
    const aim = startAim([100, 80], 0, { size, mark: [110, 90] });
    aim.move([101, 81], 50);
    expect(aim.end(100)).toEqual([100, 80]);
  });

  it('moves it a fifth as far while it is slow, and all the way when it is quick', () => {
    const slow = startAim([100, 100], 0, { size });
    drag(slow, [100, 100], [150, 100], 0.05, 0);
    near(slow.spot, [110, 100], 0.5);
    const quick = startAim([100, 100], 0, { size });
    drag(quick, [100, 100], [250, 180], 1.2, 0);
    near(quick.spot, [250, 180], 25);
  });

  it('pushes a mark that is close without jumping to it, unless it is a mouse', () => {
    const aim = startAim([120, 100], 0, { size, mark: [100, 100] });
    expect(aim.spot).toEqual([100, 100]);
    const end = drag(aim, [120, 100], [130, 100], 0.05, 300);
    near(aim.end(end + 200), [102, 100], 0.3);
    expect(startAim([200, 100], 0, { size, mark: [100, 100] }).spot).toEqual([200, 100]);
    expect(startAim([120, 100], 0, { size, mark: [100, 100], exact: true }).spot).toEqual([120, 100]);
  });

  it('does not take the mark along when it is lifted', () => {
    const aim = startAim([100, 100], 0, { size });
    const still = drag(aim, [100, 100], [120, 100], 0.05, 0);
    const aimed = aim.spot;
    const end = drag(aim, [120, 100], [124, 103], 0.1, still + 300);
    expect(aim.spot).not.toEqual(aimed);
    expect(aim.end(end)).toEqual(aimed);
  });

  it('keeps the mark on the photo', () => {
    const aim = startAim([5, 5], 0, { size });
    drag(aim, [5, 5], [-200, -50], 1, 0);
    expect(aim.spot).toEqual([0, 0]);
  });

  it('never hides the magnifier, which is always on the screen', () => {
    const screens = [[390, 664], [844, 390], [360, 560], [1280, 800]]; // prettier-ignore
    for (const screen of screens)
      for (let x = 0; x <= screen[0]; x += 10)
        for (let y = 0; y <= screen[1]; y += 10) {
          const [u, v] = nextToFinger([x, y], 75, screen);
          expect(Math.hypot(u - x, v - y), `${x}, ${y} of ${screen}`).toBeGreaterThan(75 + 14);
          expect(u - 75 >= 0 && v - 75 >= 0 && u + 75 <= screen[0] && v + 75 <= screen[1], `${x}, ${y} of ${screen}`).toBe(true); // prettier-ignore
        }
  });
});
