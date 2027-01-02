// Where each photo of a room was taken from, worked out from marks on it: taps on spots and edges whose place in the
// room is known. No DOM in here, so it can be tested.
//
// A camera is six numbers: x, y, z in cm, then yaw, pitch and roll in degrees, applied in that order. With all three
// at 0 it looks at the top wall. Yaw turns it to the left, pitch tips it up and roll leans it to the left.
//
// Inside this module, places in a photo and distances between them are in parts of its diagonal. Focal lengths are
// compared by the diagonal too, so photos of any size and both ways up can share one.
import { landmarksOf } from './landmarks.js';

const RAD = Math.PI / 180;
/** Diagonal of 35 mm film, which the focal lengths in mm refer to. */
const FILM = Math.hypot(36, 24);
/** How far off a tap usually is: 2 px in a photo 2016 px wide. */
const TAP = 2 / Math.hypot(2016, 1512);
/** How far off a mark usually is if the spot is 3 m away, until it is known how far away it really is. */
const AT_FIRST = 1.6 * TAP;
/** Errors this many times the usual one start to count for less, so one bad tap doesn't ruin the rest. */
const SOFT = 2;
/** A mark is wrong if it is off by this many times the usual error. Right ones almost never are by chance. */
const WRONG = 7;
/** Shortest focal length to try, in mm. Below 0 the picture turns over, and a camera held upside down fits as well. */
const SHORTEST = 4;
/** If most marks of a photo are off by this many times the usual error, its camera is lost. */
const LOST = 4;
/** How far outside the room a camera can be, in cm: someone in the doorway. */
const DOORWAY = 100;
/** Each spot gives two numbers and each tap on an edge one. A camera needs at least this many. */
const ENOUGH = 8;

const sum = list => list.reduce((a, b) => a + b, 0);
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const best = fits => fits.reduce((a, b) => (sum(b.costs) < sum(a.costs) ? b : a));
const sizeOf = miss => Math.hypot(...miss);
const square = miss => sum(miss.map(v => v * v));
const isLost = misses => median(misses.map(sizeOf)) > LOST;
const numbersIn = marks => sum(marks.map(m => (m.at ? 2 : 1)));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** What an error costs, squared and in usual errors, and how much it weighs compared with a small one. */
const costOf = e2 => 2 * SOFT ** 2 * (Math.sqrt(1 + e2 / SOFT ** 2) - 1);
const weightOf = e2 => 1 / Math.sqrt(1 + e2 / SOFT ** 2);

/** Takes points in the room to where the camera sees them: [right, up, back] in cm. */
function viewFrom([x, y, z, ...angles]) {
  const [cy, sy, cp, sp, cr, sr] = angles.flatMap(a => [Math.cos(a * RAD), Math.sin(a * RAD)]);
  return ([px, py, pz]) => {
    const [dx, dy, dz] = [px - x, py - y, pz - z];
    const across = dx * cy - dz * sy;
    const back = dx * sy + dz * cy;
    const up = dy * cp + back * sp;
    return [across * cr + up * sr, up * cr - across * sr, back * cp - dy * sp];
  };
}

/** From a mark to where the camera sees its landmark: [right, up], or [distance] for an edge, tapped anywhere along it. */
function missOf({ u, v, at, line }, view, focal) {
  const zoom = focal / FILM;
  if (at) {
    const [right, up, back] = view(at);
    const ahead = Math.max(1, -back); // behind the camera is far off, not mirrored
    return [(zoom * right) / ahead - u, (zoom * up) / ahead - v];
  }
  const [x, y, z] = cross(...line.map(view)); // square to the plane through the edge and the camera
  return [(x * u + y * v - z * zoom) / Math.hypot(x, y)];
}

/** How far off a mark usually is: by the tap, and by the tape measure, which shows more from close by. */
function usualError({ at, line, slack }, view, focal) {
  const place = view(at ?? line[0].map((v, i) => (v + line[1][i]) / 2));
  return Math.hypot(TAP, ((focal / FILM) * slack) / Math.max(50, Math.hypot(...place)));
}

/** Solves a set of linear equations. Fine without swapping rows, because these tables are symmetric and positive. */
function solve(table, right) {
  const rows = table.map((row, i) => [...row, right[i]]);
  rows.forEach((pivot, c) => {
    for (const row of rows) {
      if (row === pivot) continue;
      const k = row[c] / pivot[c];
      for (let i = c; i < row.length; i++) row[i] -= k * pivot[i];
    }
  });
  return rows.map((row, i) => row.at(-1) / row[i]);
}

/**
 * Levenberg-Marquardt: changes the cameras and the focal length they share until the marks fit as well as they can.
 * @param {object[][]} shots the marks of each photo, each with its `usual` error
 * @param {number[][]} cameras where to start
 * @param {boolean} [focalToo] whether the focal length may change
 */
function settle(shots, focal, cameras, focalToo = true) {
  const NUDGE = 1e-5;
  const cameraIn = (numbers, j) => numbers.slice(1 + 6 * j, 7 + 6 * j);
  const missesIn = (j, camera, focal) => {
    const view = viewFrom(camera);
    return shots[j].map(m => missOf(m, view, focal).map(v => v / m.usual));
  };
  const look = numbers => {
    const misses = shots.map((_, j) => missesIn(j, cameraIn(numbers, j), numbers[0]));
    return { numbers, misses, costs: misses.map(shot => sum(shot.map(e => costOf(square(e))))) };
  };
  let now = look([focal, ...cameras.flat()]);
  let damping = 1e-3;
  let table;
  for (let round = 0; round < 60; round++) {
    const { numbers, misses, costs } = now;
    table = numbers.map(() => numbers.map(() => 0));
    const right = numbers.map(() => 0);
    shots.forEach((_, j) => {
      const own = [0, 1, 2, 3, 4, 5, 6].map(i => (i ? i + 6 * j : 0)).slice(focalToo ? 0 : 1);
      const nudged = own.map(i => {
        const moved = [...numbers];
        moved[i] += NUDGE;
        return missesIn(j, cameraIn(moved, j), moved[0]);
      });
      misses[j].forEach((miss, m) => {
        const weight = weightOf(square(miss));
        miss.forEach((v, k) => {
          const slopes = nudged.map(all => (all[m][k] - v) / NUDGE);
          own.forEach((a, i) => {
            right[a] -= weight * slopes[i] * v;
            own.forEach((b, l) => (table[a][b] += weight * slopes[i] * slopes[l]));
          });
        });
      });
    });
    let gain = 0;
    while (!gain && damping < 1e9) {
      const damped = table.map((row, i) => row.map((v, k) => (i === k ? v * (1 + damping) + 1e-9 : v)));
      const step = solve(damped, right);
      const next = look(numbers.map((v, i) => v + step[i]));
      if (next.numbers[0] > SHORTEST) gain = Math.max(0, sum(costs) - sum(next.costs)) || 0;
      if (gain) now = next;
      damping *= gain ? 0.1 : 10;
    }
    if (!(gain > 1e-3 * (1 + sum(now.costs)))) break; // marks that don't fit together can creep on for ages
  }
  return { ...now, table, focal: now.numbers[0], cameras: shots.map((_, j) => cameraIn(now.numbers, j)) };
}

/** The corners of a room, named as in landmarksOf(), and whether each is at the right and at the bottom. */
export const CORNERS = { 'top-left': [0, 0], 'bottom-left': [0, 1], 'top-right': [1, 0], 'bottom-right': [1, 1] }; // prettier-ignore

/** A camera as people hold it in a corner: 40 cm from its walls, 140 cm up, facing the corner across the room. */
export function cameraInCorner({ width, length }, corner, focal = 14) {
  const [right, bottom] = CORNERS[corner];
  const [x, z] = [right ? width - 40 : 40, bottom ? length - 40 : 40];
  const yaw = Math.atan2(x - (right ? 0 : width), z - (bottom ? 0 : length)) / RAD;
  return { position: [x, 140, z], yaw, pitch: 0, roll: 0, focal };
}
const numbersOf = ({ position, yaw, pitch, roll }) => [...position, yaw, pitch, roll];
/** Where to start looking. */
const corners = size => Object.keys(CORNERS).map(corner => numbersOf(cameraInCorner(size, corner)));

/** Sets the usual error of every mark, now that it is known roughly how far away everything is. */
function weigh(shots, fit) {
  shots.forEach((shot, j) => {
    const view = viewFrom(fit.cameras[j]);
    for (const mark of shot) mark.usual = usualError(mark, view, fit.focal);
  });
}

/**
 * The mark that spoils its photo most, or null. Each one is left out in turn, because a wrong tap pulls the camera
 * along with it, and then the marks around it look just as bad.
 */
function findWrong(shots, fit, size) {
  const inRoom = ({ cameras: [[x, y, z]] }) =>
    y > 0 && y < size.height && Math.max(-x, x - size.width, -z, z - size.length) < DOORWAY;
  let worst = null;
  let most = costOf(WRONG ** 2);
  shots.forEach((shot, j) => {
    // it fits, or leaving one out leaves too little to tell by
    if (fit.costs[j] < most || numbersIn(shot) < ENOUGH + 2) return;
    const starts = [fit.cameras[j], ...(isLost(fit.misses[j]) ? corners(size) : [])];
    // other photos tell the focal length, but a photo by itself has to find its own
    const fits = marks =>
      starts.map(start => settle([marks], fit.focal, [start], shots.length === 1)).filter(inRoom);
    const now = { misses: [fit.misses[j]], costs: [fit.costs[j]] };
    const whole = best([now, ...fits(shot)]).misses[0];
    const elsewhere = fit.misses.filter((_, i) => i !== j).flat();
    for (const mark of shot) {
      const without = fits(shot.filter(m => m !== mark));
      if (!without.length) continue;
      const { misses: [rest], cameras: [camera], focal } = best(without); // prettier-ignore
      // In a room that was measured badly all marks are off by more, so judge this one by how well the others fit.
      // They are off by more than it looks, because the cameras were fitted to them.
      const loose = Math.max(1, 1.5 * median([...elsewhere, ...rest].map(sizeOf)));
      const cost = misses => sum(misses.map(miss => costOf(square(miss) / loose ** 2)));
      const gain = cost(whole) - cost(rest);
      if (gain > most) [most, worst] = [gain, { mark, j, camera, focal }];
    }
  });
  return worst;
}

/** The marks of a photo with what they stand for. Leaves out things that are not in the room: it may have changed. */
function read(room, { width, height, marks }) {
  const landmarks = landmarksOf(room);
  const diagonal = Math.hypot(width, height);
  return marks
    .filter(m => landmarks[m.id])
    .map(tap => {
      const [u, v] = [(tap.x - width / 2) / diagonal, (height / 2 - tap.y) / diagonal];
      return { ...landmarks[tap.id], tap, u, v, diagonal, usual: AT_FIRST, wrong: false };
    });
}

/** As findCameras(), for photos that are known to share one focal length. */
function findTogether(room, photos, focal) {
  const all = photos.map(photo => read(room, photo));
  const shots = all.filter(shot => numbersIn(shot) >= ENOUGH);
  if (!shots.length) return photos.map(() => null);

  // Every photo by itself first, from all corners. A wrong tap can spoil the focal length of one, so try them all.
  const alone = shots.map(shot => best(corners(room.size).map(start => settle([shot], focal, [start]))));
  const cameras = alone.flatMap(fit => fit.cameras);
  let fit = best(alone.map(own => settle(shots, own.focal, cameras)));
  let good = shots;
  for (;;) {
    weigh(good, fit);
    fit = settle(good, fit.focal, fit.cameras);
    const found = findWrong(good, fit, room.size);
    if (!found) break;
    found.mark.wrong = true;
    good = good.map(shot => shot.filter(m => !m.wrong));
    fit.cameras[found.j] = found.camera;
    fit = settle(good, found.focal, fit.cameras);
  }

  // The marks show how large the errors are. While there are few of them, lean towards the usual size.
  const spare = Math.max(0, sum(good.map(numbersIn)) - fit.numbers.length);
  const noise = (sum(fit.misses.flat().map(square)) + 4) / (spare + 4);
  const variance = i => solve(fit.table, fit.numbers.map((_, k) => Number(k === i)))[i]; // prettier-ignore
  return all.map(shot => {
    const j = shots.indexOf(shot);
    if (j < 0) return null;
    const [x, y, z, yaw, pitch, roll] = fit.cameras[j];
    const view = viewFrom(fit.cameras[j]);
    const marks = shot.map(m => ({
      ...m.tap,
      name: m.name,
      off: sizeOf(missOf(m, view, fit.focal)) * m.diagonal,
      wrong: m.wrong,
    }));
    const spread = 2 * Math.sqrt(noise * sum([1, 2, 3].map(i => variance(i + 6 * j)))); // NaN if the marks say nothing
    // three wrong marks are rarely three slips: more likely something is wrong with the photo as a whole
    const misfit = isLost(fit.misses[j]) || marks.filter(m => m.wrong).length > Math.min(2, marks.length / 4);
    const within = misfit || !(spread > 0) ? Infinity : spread;
    return { position: [x, y, z], yaw, pitch, roll, focal: fit.focal, within, marks };
  });
}

/**
 * Finds where photos were taken from. Without cropping, and with the same lens if possible: that makes it surer.
 * @param {object} room a room file, see docs/ROOM_FORMAT.md
 * @param {{ width: number, height: number, marks: { id: string, x: number, y: number }[] }[]} photos
 *   Marks are in px from the top left. An id comes from landmarksOf(), and an edge takes a mark for each tap on it.
 * @param {number} [focal] a first guess at the 35 mm focal length. It can be far off.
 * @returns {(object | null)[]} For each photo null if it has too few marks, or
 *   - position [x, y, z] in cm, yaw, pitch and roll in degrees, and the 35 mm focal length `focal`
 *   - within: how many cm the position may be off. In tests that held for more than 9 in 10 cameras. More marks,
 *     further apart, make it smaller. It is huge if the marks can't tell, and Infinity if they don't fit together,
 *     because the camera is then a guess.
 *   - marks: each with the name of its landmark, how many px it is off, and whether it is wrong and was left out
 */
export function findCameras(room, photos, focal = 14) {
  const isMisfit = camera => camera?.within === Infinity;
  const together = findTogether(room, photos, focal);
  if (photos.length < 2 || !together.some(isMisfit)) return together;

  // A photo with something wrong as a whole spoils the focal length for the others too. If it was marked with the plan
  // turned round, it doesn't fit by itself either, and the others are better off without it.
  const alone = photos.flatMap(photo => findTogether(room, [photo], focal));
  const kept = photos.map((photo, j) => (isMisfit(alone[j]) ? { ...photo, marks: [] } : photo));
  const rest = findTogether(room, kept, focal);
  // If it was taken with another lens, all of its marks do fit by themselves.
  const odd = alone.filter((_, j) => isMisfit(rest[j]));
  if (odd.length && odd.every(camera => camera.marks.every(m => !m.wrong))) return alone;
  return rest.map((camera, j) => camera ?? (isMisfit(together[j]) ? together[j] : alone[j]));
}

/** How many px something as wide as it is far away takes in a photo. */
const zoomOf = ({ width, height }, focal) => (focal / FILM) * Math.hypot(width, height);

/** How much of the room a photo shows from top to bottom, in degrees. */
export const fieldOfView = (photo, focal) => (2 * Math.atan(photo.height / 2 / zoomOf(photo, focal))) / RAD;

/** Turns a camera until it fits the marks, however few. Only good for guessing what else is in the photo. */
export function guessCamera(room, photo, start) {
  const [numbers] = settle([read(room, photo)], start.focal, [numbersOf(start)], false).cameras;
  const [x, y, z, yaw, pitch, roll] = numbers;
  return { position: [x, y, z], yaw, pitch, roll, focal: start.focal };
}

/**
 * Where something flat in the room is in a photo: its corners in px from the top left, without what is behind the
 * camera. Give one corner for a spot, two for an edge.
 * @param {{ width: number, height: number }} photo
 * @param {object} camera from findCameras() or cameraInCorner()
 */
export function shapeIn(photo, camera, points) {
  const AHEAD = 5; // cm
  const { width, height } = photo;
  const zoom = zoomOf(photo, camera.focal);
  const seen = points.map(viewFrom(numbersOf(camera)));
  return seen
    .flatMap((a, i) => {
      const b = seen[(i + 1) % seen.length];
      const [aheadA, aheadB] = [-a[2] - AHEAD, -b[2] - AHEAD];
      const cut = a.map((v, k) => v + ((b[k] - v) * aheadA) / (aheadA - aheadB));
      return [...(aheadA >= 0 ? [a] : []), ...(aheadA >= 0 !== aheadB >= 0 ? [cut] : [])];
    })
    .map(([right, up, back]) => [width / 2 - (zoom * right) / back, height / 2 + (zoom * up) / back]);
}
