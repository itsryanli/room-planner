// What to ask for in a photo, one thing at a time, and what to say about the marks so far. No DOM in here, so it can
// be tested.
//
// A photo is { width, height, corner, marks, unseen }: the corner it was taken from, such as 'top-left', the marks as
// findCameras() takes them, and the ids of what the person could not find in it.
import { WALLS } from '../room.js';
import { CORNERS, cameraInCorner, findCameras, guessCamera, shapeIn } from './camera.js';
import { landmarksOf } from './landmarks.js';

/**
 * What to ask for in each photo, if it is there. With this much, a wrong mark was named in 98% of made-up photos. With
 * five spots and no edges it was 91%.
 */
const SPOTS = 6;
const EDGES = 2;
export const GOAL = SPOTS + EDGES;
/** How far a photo is, such as "3 of 8". */
export const progressOf = ({ marks }) => `${Math.min(marks.length, GOAL)} of ${GOAL}`;
/** A camera that may be off by more than this, in cm, needs more marks. */
const ROUGH = 15;
/** Up to this, it is good enough to draw the room over the photo. */
export const CLOSE = 50;
/** Beyond this, it means nothing. */
const LOST = 200;

/** How good something is to mark. Furniture usually hides the floor, and the fan has no sharp middle. */
function worth(id) {
  if (id.startsWith('floor')) return 0.15;
  if (id.startsWith('ceiling')) return 1;
  return id === 'fan' ? 0.5 : id.includes('lower') ? 0.8 : 0.9;
}

/** Where a photo was taken from, as far as can be told by now. Good enough to guess what else is in it. */
export function roughCamera(room, photo, found) {
  if (found?.within < CLOSE) return found;
  const start = cameraInCorner(room.size, photo.corner);
  return found || !photo.marks.length ? start : guessCamera(room, photo, start);
}

/** Where a landmark is in a photo, in px: one place for a spot, several along an edge, none if it isn't in there. */
export function placesIn(photo, camera, { at, line }) {
  const BEYOND = 0.52; // the camera is not exactly known, so look a little outside the photo too
  const along = i => line[0].map((v, k) => v + ((line[1][k] - v) * i) / 20);
  const points = at ? [at] : Array.from({ length: 21 }, (_, i) => along(i));
  const places = points
    .flatMap(point => shapeIn(photo, camera, [point]))
    .filter(
      ([x, y]) => Math.abs(x / photo.width - 0.5) < BEYOND && Math.abs(y / photo.height - 0.5) < BEYOND,
    );
  return at || places.length > 4 ? places : []; // too little of an edge to see which one it is
}

/**
 * The next thing to ask for, as an id from landmarksOf(), or null if there is nothing left. It should be in the photo
 * and far from the marks that are there: spread out, they tell the most.
 */
export function nextToMark(room, photo, camera) {
  const { width, height, marks, unseen } = photo;
  const landmarks = landmarksOf(room);
  const isSpot = id => !!landmarks[id]?.at;
  const away = ([x, y]) =>
    marks.length
      ? Math.min(...marks.map(m => Math.hypot(m.x - x, m.y - y)))
      : width + height - Math.hypot(width / 2 - x, height / 2 - y); // start near the middle
  const open = Object.entries(landmarks)
    .filter(([id]) => !unseen.includes(id) && !marks.some(m => m.id === id))
    .map(([id, landmark]) => ({
      id,
      value: worth(id) * Math.max(0, ...placesIn(photo, camera, landmark).map(away)),
    }))
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value);
  const spotsFirst = marks.filter(m => isSpot(m.id)).length < SPOTS;
  return (open.find(({ id }) => isSpot(id) === spotsFirst) ?? open[0])?.id ?? null;
}

/**
 * The marks once another corner was picked. What was on the far left still is, but now that is another wall. A door or
 * a window is the same one from anywhere.
 */
export function turnMarks(marks, from, to) {
  const clockwise = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  const turns = clockwise.indexOf(to) - clockwise.indexOf(from) + 4;
  const isLevel = wall => wall === 'top' || wall === 'bottom';
  return marks.map(mark => {
    const [kind, ...walls] = mark.id.split('-');
    if (!['ceiling', 'floor', 'edge'].includes(kind)) return mark;
    const turned = walls.map(wall => WALLS[(WALLS.indexOf(wall) + turns) % 4]);
    return { ...mark, id: [kind, ...turned.sort((a, b) => isLevel(b) - isLevel(a))].join('-') };
  });
}

const hasWrong = found => found.marks.some(m => m.wrong);

/** The corner whose drawing the marks would fit, or undefined. */
function betterCorner(room, photo) {
  return Object.keys(CORNERS).find(corner => {
    if (corner === photo.corner) return false;
    const marks = turnMarks(photo.marks, photo.corner, corner);
    const [found] = findCameras(room, [{ ...photo, marks }]);
    return found?.within < CLOSE && !hasWrong(found);
  });
}

/**
 * As findCameras(). If a photo is off because the wrong drawing was picked, its camera also has the corner of the right
 * one, as `better`. Without this, marks that are right get the blame.
 */
export function judge(room, photos) {
  const ENOUGH = 6; // with fewer marks, another drawing may fit by chance
  return findCameras(room, photos).map((found, j) => {
    const isOff = found && (found.within > LOST || hasWrong(found));
    if (!isOff || photos[j].marks.length < ENOUGH) return found;
    return { ...found, better: betterCorner(room, photos[j]) };
  });
}

/**
 * How far a photo is: 'few' marks, a 'misfit' as a whole, some of them 'wrong', 'rough' if the camera is not known
 * well yet, or 'fits'.
 * @param {object | null} [found] its camera, from judge(). Nothing if that is not known yet.
 */
export function stateOf(room, photo, found) {
  if (found?.within === Infinity) return 'misfit';
  if (found && hasWrong(found)) return 'wrong';
  const more = photo.marks.length < GOAL && nextToMark(room, photo, roughCamera(room, photo, found));
  if (!found || more) return 'few';
  if (found.within > LOST) return 'misfit';
  return found.within > ROUGH ? 'rough' : 'fits';
}

const isOpening = id => /^(door|window)/.test(id);

/** What to say about photo number `j`, in plain words. */
export function adviceOn(room, photos, cameras, j) {
  const found = cameras[j];
  const count = photos[j].marks.length;
  if (found?.better) return 'Your marks fit another drawing better.';
  switch (stateOf(room, photos[j], found)) {
    case 'misfit':
      return 'These marks don’t fit together. If another drawing looks more like the photo, pick that one. Otherwise check that each mark is on the right thing.';
    case 'wrong': {
      const wrongIn = camera => camera?.marks.filter(m => m.wrong) ?? [];
      const often = wrongIn(found).find(
        m => cameras.filter(c => wrongIn(c).some(o => o.id === m.id)).length > 1,
      );
      if (often) return `“${often.name}” looks wrong in more than one photo. Measure it again and correct it under “Set up your room”.`; // prettier-ignore
      const names = wrongIn(found).map(m => `“${m.name}”`);
      return names.length > 1
        ? `${names.join(' and ')} look wrong. Move them, or remove what you can’t see well.`
        : `${names[0]} looks wrong. Move it, or remove it if you can’t see it well.`;
    }
    case 'few':
      if (!count) return '';
      if (found === null && count >= GOAL) return 'That is not enough to go by. Mark something else.';
      return `${progressOf(photos[j])} marks.${found ? ' They fit so far.' : ''}`;
    case 'rough':
      return `It roughly fits, give or take ${Math.round(found.within)} cm. Mark more, far from the others.`;
    default: {
      // without one of these a room looks the same the other way round, and only the picked drawing tells
      const inView = Object.entries(landmarksOf(room)).some(
        ([id, landmark]) => isOpening(id) && placesIn(photos[j], found, landmark).length,
      );
      if (inView && !photos[j].marks.some(m => isOpening(m.id)))
        return 'It fits, but you marked no door or window. If the lines don’t follow them, pick another drawing.';
      const { width, length } = room.size;
      const [x, y, z] = found.position.map(Math.round);
      const from = (v, size, [near, far]) => {
        const [cm, wall] = v < size / 2 ? [v, near] : [Math.round(size - v), far];
        return cm < 0 ? `${-cm} cm outside the ${wall} wall` : `${cm} cm from the ${wall} wall`;
      };
      return `It fits. You stood ${from(x, width, ['left', 'right'])} and ${from(z, length, ['top', 'bottom'])}, and held the phone ${y} cm up, give or take ${Math.ceil(found.within)} cm.`;
    }
  }
}
